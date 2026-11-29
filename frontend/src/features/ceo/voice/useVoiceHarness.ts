import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { sessionQuery, useCurrentSessionUser } from '../../../shared/session';
import { getVoicePlaybackPreference, useCeoPreferences } from '../settings/preferences';
import { applyMicGate, clearHandshakeTimer, closeReasonMessage, endAttempt, newAttempt, voiceReady, type VoiceAttempt } from './voice-attempt';
import { connectVoiceAttempt } from './voice-connect';
import { audioUnavailableMessage, measureVoicePlayback, playVoiceAudio } from './voice-playback';
import { readVoiceEvent, type VoiceStage } from './voice-protocol';
import { reportVoiceTelemetry } from './voice-transport';
import { closedVoiceView, freshVoiceView, type VoiceView } from './voice-view';

export function useVoiceHarness() {
  const audioRef = useRef<HTMLAudioElement>(null);
  const running = useRef<VoiceAttempt>(null);
  const [view, setView] = useState<VoiceView>(() => freshVoiceView('idle'));
  const cache = useQueryClient();
  const { id: userId } = useCurrentSessionUser();
  const { playVoiceAnswers } = useCeoPreferences();

  const close = useCallback((stage: VoiceStage, error?: string, update = true) => {
    const attempt = running.current;
    running.current = null;
    if (attempt) endAttempt(attempt);
    if (update) setView((previous) => closedVoiceView(previous, stage, error));
  }, []);

  useEffect(() => {
    const attempt = running.current;
    if (!attempt) return;
    if (attempt.audio) attempt.audio.muted = !playVoiceAnswers;
    if (playVoiceAnswers) void playAllowed();
    else {
      if (attempt.id) reportVoiceTelemetry(attempt.id, { kind: 'playback_disabled' });
      setView((previous) => ({ ...previous, phase: 'listening', playbackBlocked: false }));
    }
  }, [playVoiceAnswers]);

  useEffect(() => {
    function pageHide() { close('closed'); }
    window.addEventListener('pagehide', pageHide);
    return () => { window.removeEventListener('pagehide', pageHide); close('closed', undefined, false); };
  }, [close]);

  async function playAllowed(manual = false, attempt = running.current) {
    if (!attempt) return;
    if (manual && attempt.audio) { attempt.audio.pause(); attempt.playPromise = null; }
    const outcome = await playVoiceAudio(attempt);
    if (!outcome || running.current !== attempt) return;
    setView((previous) => ({ ...previous,
      playbackBlocked: outcome === 'blocked' || outcome === 'failed',
      error: outcome === 'failed' ? audioUnavailableMessage
        : outcome === 'playing' && previous.error === audioUnavailableMessage ? undefined : previous.error,
    }));
    if (outcome === 'playing') measureVoicePlayback(attempt);
  }

  function syncConnection(attempt: VoiceAttempt) {
    const ready = voiceReady(attempt);
    applyMicGate(attempt);
    if (ready) clearHandshakeTimer(attempt);
    setView((previous) => ({ ...previous, stage: ready ? attempt.stage : 'connecting' }));
    if (ready) void playAllowed(false, attempt);
  }

  function readEvent(attempt: VoiceAttempt, data: unknown) {
    if (running.current !== attempt) return;
    const event = readVoiceEvent(data);
    if (!event) { close('unavailable', 'Status sesi suara tidak dapat diverifikasi.'); return; }
    switch (event.type) {
      case 'state':
        if (event.state === 'closed' || event.state === 'unavailable') {
          close(event.state, closeReasonMessage(event.reason)
            ?? (event.state === 'unavailable' ? 'Voice Agent belum tersedia.' : undefined));
          if (event.reason === 'revoked') void cache.invalidateQueries({ queryKey: sessionQuery.queryKey });
          return;
        }
        attempt.stage = event.state;
        syncConnection(attempt);
        if (event.state === 'standby') setView((previous) => ({ ...previous, phase: 'listening' }));
        return;
      case 'turn':
        if (attempt.turn && event.generation <= attempt.turn.generation) return;
        attempt.turn = { id: event.turnId, generation: event.generation, startedAt: performance.now(), cancelled: false, resolved: false };
        setView((previous) => ({ ...previous, phase: 'searching', error: undefined, result: undefined, timingMs: undefined }));
        return;
      case 'turn_cancelled':
        if (attempt.turn?.id !== event.turnId || attempt.turn.generation !== event.generation) return;
        attempt.turn.cancelled = true;
        setView((previous) => ({ ...previous, phase: 'listening' }));
        return;
      case 'result':
        if (attempt.turn?.id !== event.turnId || attempt.turn.generation !== event.generation || attempt.turn.cancelled) return;
        attempt.turn.resolved = true;
        setView((previous) => ({ ...previous, result: event.result,
          phase: attempt.speech && getVoicePlaybackPreference(userId) ? 'answering' : 'listening' }));
        return;
      case 'speech':
        if (event.phase === 'ended') {
          if (attempt.speech?.id !== event.speechId) return;
          attempt.speech = null;
          setView((previous) => ({ ...previous, phase: attempt.turn && !attempt.turn.cancelled && !attempt.turn.resolved
            ? 'searching' : 'listening' }));
          return;
        }
        if (attempt.speech?.id === event.speechId) return;
        attempt.speech = { id: event.speechId, startedAt: performance.now(), measured: false };
        if (attempt.playbackTimer !== null) window.clearTimeout(attempt.playbackTimer);
        attempt.playbackTimer = window.setTimeout(() => {
          if (running.current !== attempt || !attempt.audio?.paused || !getVoicePlaybackPreference(userId)) return;
          if (attempt.id) reportVoiceTelemetry(attempt.id, { kind: 'playback_failed', speechId: event.speechId, detail: 'Other' });
          setView((previous) => ({ ...previous, playbackBlocked: true, error: audioUnavailableMessage }));
        }, 4000);
        setView((previous) => ({ ...previous, phase: getVoicePlaybackPreference(userId) ? 'answering' : 'listening',
          timingMs: attempt.turn ? Math.round(performance.now() - attempt.turn.startedAt) : undefined }));
        void playAllowed(false, attempt);
        measureVoicePlayback(attempt);
    }
  }

  async function start() {
    if (running.current) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection !== 'function' || typeof EventSource !== 'function') {
      setView(freshVoiceView('unavailable', 'Browser ini tidak menyediakan akses mikrofon dan WebRTC.'));
      return;
    }
    const attempt = newAttempt(audioRef.current, () => getVoicePlaybackPreference(userId));
    running.current = attempt;
    setView(freshVoiceView('connecting'));
    await connectVoiceAttempt(attempt, { current: () => running.current === attempt, close,
      sync: () => syncConnection(attempt), event: (data) => readEvent(attempt, data) });
  }

  function toggleMic() {
    const attempt = running.current;
    if (!attempt?.stream) return;
    attempt.micMuted = !attempt.micMuted;
    applyMicGate(attempt);
    setView((previous) => ({ ...previous, micMuted: attempt.micMuted }));
  }

  function markPlaying() {
    const attempt = running.current;
    if (!attempt || attempt.signal.signal.aborted) return;
    if (attempt.playbackTimer !== null) window.clearTimeout(attempt.playbackTimer);
    if (getVoicePlaybackPreference(userId)) setView((previous) => ({ ...previous, playbackBlocked: false,
      error: previous.error === audioUnavailableMessage ? undefined : previous.error }));
    if (attempt.id) reportVoiceTelemetry(attempt.id, { kind: 'media_ready' });
    measureVoicePlayback(attempt);
  }

  function markEnded() {
    const attempt = running.current;
    if (attempt?.remoteStream && !attempt.remoteStream.active) close('unavailable', 'Audio Voice Agent terputus. Coba mulai lagi.');
  }

  return { audioRef, view, start, end: () => close('closed'), toggleMic,
    playAllowed: () => playAllowed(true), markPlaying, markEnded };
}
