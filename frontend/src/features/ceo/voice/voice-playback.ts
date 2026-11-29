import type { VoiceAttempt } from './voice-attempt';
import { reportVoiceTelemetry } from './voice-transport';

export const audioUnavailableMessage = 'Audio jawaban belum dapat diputar.';

export async function playVoiceAudio(attempt: VoiceAttempt) {
  const audio = attempt.audio;
  if (!audio || !attempt.remoteStream || attempt.signal.signal.aborted) return;
  if (attempt.playbackEnabled?.() === false) {
    audio.muted = true;
    if (attempt.id) reportVoiceTelemetry(attempt.id, { kind: 'playback_disabled' });
    return 'disabled' as const;
  }
  audio.muted = false;
  if (attempt.playPromise) return attempt.playPromise;
  const generation = ++attempt.playGeneration;
  const pending = (async () => {
    try {
      await audio.play();
      if (generation !== attempt.playGeneration) return;
      if (attempt.signal.signal.aborted || attempt.playbackEnabled?.() === false) {
        audio.muted = true;
        return;
      }
      if (attempt.id) reportVoiceTelemetry(attempt.id, { kind: 'media_ready' });
      return 'playing' as const;
    } catch (error) {
      if (attempt.signal.signal.aborted || generation !== attempt.playGeneration || attempt.playbackEnabled?.() === false) return;
      const blocked = error instanceof DOMException && error.name === 'NotAllowedError';
      if (attempt.id) reportVoiceTelemetry(attempt.id, {
        kind: blocked ? 'playback_blocked' : 'playback_failed',
        detail: blocked ? 'NotAllowedError' : 'Other',
      });
      return blocked ? 'blocked' as const : 'failed' as const;
    }
  })();
  attempt.playPromise = pending;
  try { return await pending; } finally { if (attempt.playPromise === pending) attempt.playPromise = null; }
}

/** Measures received audio packets, separately from media-element readiness and physical audibility. */
export function measureVoicePlayback(attempt: VoiceAttempt) {
  const speech = attempt.speech;
  if (!speech || !attempt.id || !attempt.peer?.getStats || attempt.playbackEnabled?.() === false) return;
  if (attempt.sampleTimer !== null) window.clearTimeout(attempt.sampleTimer);
  const sample = async () => {
    if (attempt.signal.signal.aborted || attempt.speech !== speech || speech.measured) return;
    try {
      const stats = await attempt.peer!.getStats();
      if (attempt.signal.signal.aborted || attempt.speech !== speech) return;
      let energy: number | undefined;
      let audible = false;
      stats.forEach((row) => {
        if (row.type !== 'inbound-rtp' || (row.kind !== 'audio' && row.mediaType !== 'audio')) return;
        if (typeof row.totalAudioEnergy === 'number') energy = (energy ?? 0) + row.totalAudioEnergy;
        if (typeof row.audioLevel === 'number' && row.audioLevel > 0.001) audible = true;
      });
      audible ||= energy !== undefined && attempt.lastEnergy !== undefined && energy > attempt.lastEnergy;
      if (energy !== undefined) attempt.lastEnergy = energy;
      const audio = attempt.audio;
      if (audible && audio && !audio.paused && !audio.muted && attempt.playbackEnabled?.() !== false) {
        speech.measured = true;
        reportVoiceTelemetry(attempt.id!, { kind: 'playback_started', speechId: speech.id,
          elapsedMs: Math.min(30000, Math.round(performance.now() - speech.startedAt)), receivedAudio: true });
        return;
      }
    } catch { /* Unsupported stats are not evidence of a playback failure. */ }
    if (performance.now() - speech.startedAt < 5000) attempt.sampleTimer = window.setTimeout(() => void sample(), 250);
  };
  void sample();
}
