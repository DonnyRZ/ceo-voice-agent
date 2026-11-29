import {
  applyMicGate, microphoneFailure, voiceFailure, type VoiceAttempt,
} from './voice-attempt';
import type { VoiceStage } from './voice-protocol';
import { closeVoiceSession, gatherOffer, openVoiceEvents, reportVoiceTelemetry, startVoiceSession, stopStream } from './voice-transport';

interface ConnectionHandlers {
  current(): boolean;
  close(stage: VoiceStage, error?: string): void;
  sync(): void;
  event(data: unknown): void;
}

/** Owns browser media setup; the caller remains the authority for the active attempt. */
export async function connectVoiceAttempt(attempt: VoiceAttempt, handlers: ConnectionHandlers) {
  const { current, close } = handlers;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true }, video: false });
    if (!current()) {
      stopStream(stream);
      return;
    }
    attempt.stream = stream;
    applyMicGate(attempt);
    const tracks = stream.getAudioTracks();
    if (tracks.length === 0) {
      close('unavailable', 'Mikrofon tidak ditemukan.');
      return;
    }
    for (const track of tracks) track.addEventListener('ended', () => {
      if (current()) close('unavailable', 'Mikrofon terputus.');
    }, { once: true });
    if (!current()) return;
  } catch (error) {
    if (current()) close('unavailable', microphoneFailure(error));
    return;
  }

  attempt.timer = window.setTimeout(() => {
    if (current()) close('unavailable', 'Waktu sambungan suara habis. Coba mulai lagi.');
  }, 25_000);

  try {
    const peer = new RTCPeerConnection();
    attempt.peer = peer;
    peer.ontrack = ({ track, streams }) => {
      if (!current() || track.kind !== 'audio' || !attempt.audio) return;
      attempt.remoteStream = streams?.[0] ?? new MediaStream([track]);
      attempt.playGeneration += 1;
      attempt.playPromise = null;
      attempt.audio.setAttribute('playsinline', '');
      attempt.audio.autoplay = true;
      attempt.audio.muted = attempt.playbackEnabled?.() === false;
      attempt.audio.srcObject = attempt.remoteStream;
      track.addEventListener('ended', () => {
        if (current()) close('unavailable', 'Audio Voice Agent terputus. Coba mulai lagi.');
      }, { once: true });
      handlers.sync();
    };
    peer.onconnectionstatechange = () => {
      if (!current()) return;
      if (attempt.id) reportVoiceTelemetry(attempt.id, { kind: 'webrtc_state', detail: peer.connectionState });
      if (attempt.mediaTimer !== null) window.clearTimeout(attempt.mediaTimer);
      if (['closed', 'failed'].includes(peer.connectionState)) {
        close('unavailable', 'Sesi suara terputus. Coba mulai lagi.');
      }
      if (peer.connectionState === 'disconnected') {
        attempt.mediaTimer = window.setTimeout(() => {
          if (current() && peer.connectionState === 'disconnected') close('unavailable', 'Sesi suara terputus. Coba mulai lagi.');
        }, 4000);
      }
      if (peer.connectionState === 'connected') handlers.sync();
    };
    peer.createDataChannel('oai-events');
    const stream = attempt.stream;
    if (stream) for (const track of stream.getAudioTracks()) peer.addTrack(track, stream);

    const sdp = await gatherOffer(peer, attempt.signal.signal);
    if (!current()) return;
    const session = await startVoiceSession(sdp, attempt.signal.signal);
    if (!current()) {
      if (session?.id) closeVoiceSession(session.id);
      return;
    }
    attempt.id = typeof session?.id === 'string' ? session.id : null;
    if (!attempt.id || typeof session?.sdp !== 'string' || !session.sdp) throw new Error('Invalid SDP answer');
    const source = openVoiceEvents(attempt.id);
    attempt.source = source;
    source.onmessage = ({ data }) => handlers.event(data);
    source.onopen = () => {
      if (!current()) return;
      if (attempt.controlTimer !== null) window.clearTimeout(attempt.controlTimer);
      attempt.controlTimer = null;
      reportVoiceTelemetry(attempt.id!, { kind: 'events_resumed' });
      handlers.sync();
    };
    source.onerror = () => {
      if (!current() || attempt.controlTimer !== null) return;
      reportVoiceTelemetry(attempt.id!, { kind: 'events_disconnected' });
      attempt.controlTimer = window.setTimeout(() => {
        if (current()) close('unavailable', 'Sambungan status suara terputus. Coba mulai lagi.');
      }, 3500);
    };
    await peer.setRemoteDescription({ type: 'answer', sdp: session.sdp });
  } catch (error) {
    if (current()) close('unavailable', voiceFailure(error));
  }
}
