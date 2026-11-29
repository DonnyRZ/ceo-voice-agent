import { ApiError } from '../../../shared/api';
import type { VoiceCloseReason, VoiceStage } from './voice-protocol';
import { closeVoiceSession, holdAudio, stopStream } from './voice-transport';

export interface VoiceTurn { id: string; generation: number; startedAt: number; cancelled: boolean; resolved: boolean }
export interface VoiceSpeech { id: string; startedAt: number; measured: boolean }
export interface VoiceAttempt {
  signal: AbortController; stage: VoiceStage; id: string | null;
  peer: RTCPeerConnection | null; audio: HTMLAudioElement | null; source: EventSource | null;
  stream: MediaStream | null; remoteStream: MediaStream | null;
  timer: number | null; controlTimer: number | null; mediaTimer: number | null;
  sampleTimer: number | null; playbackTimer: number | null; micMuted: boolean; turn: VoiceTurn | null; speech: VoiceSpeech | null;
  lastEnergy?: number; playPromise: Promise<'playing' | 'blocked' | 'disabled' | 'failed' | undefined> | null;
  playGeneration: number;
  playbackEnabled?: () => boolean;
}

export function newAttempt(audio: HTMLAudioElement | null, playbackEnabled = () => true): VoiceAttempt {
  return { signal: new AbortController(), stage: 'connecting', id: null, peer: null, audio,
    source: null, stream: null, remoteStream: null, timer: null, controlTimer: null, mediaTimer: null,
    sampleTimer: null, playbackTimer: null, micMuted: false, turn: null, speech: null, playPromise: null, playGeneration: 0, playbackEnabled };
}

export function voiceReady(attempt: VoiceAttempt) {
  return attempt.peer?.connectionState === 'connected' && (attempt.stage === 'active' || attempt.stage === 'standby');
}

export function applyMicGate(attempt: VoiceAttempt) {
  for (const track of attempt.stream?.getAudioTracks() ?? []) track.enabled = !attempt.micMuted && voiceReady(attempt);
}

export function clearHandshakeTimer(attempt: VoiceAttempt) {
  if (attempt.timer !== null) window.clearTimeout(attempt.timer);
  attempt.timer = null;
}

export function endAttempt(attempt: VoiceAttempt) {
  attempt.signal.abort();
  attempt.playGeneration += 1;
  clearHandshakeTimer(attempt);
  for (const timer of [attempt.controlTimer, attempt.mediaTimer, attempt.sampleTimer, attempt.playbackTimer]) if (timer !== null) window.clearTimeout(timer);
  holdAudio(attempt.audio);
  if (attempt.audio) attempt.audio.srcObject = null;
  attempt.source?.close();
  attempt.peer?.close();
  if (attempt.id) closeVoiceSession(attempt.id);
  stopStream(attempt.stream);
  stopStream(attempt.remoteStream);
}

export function closeReasonMessage(reason?: VoiceCloseReason) {
  if (reason === 'revoked') return 'Akses Voice Agent CEO dicabut.';
  if (reason === 'timeout') return 'Sesi suara sudah kedaluwarsa.';
  if (reason === 'unavailable') return 'Voice Agent belum tersedia.';
}

export function voiceFailure(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 401 || error.status === 403) return 'Akses Voice Agent CEO tidak tersedia.';
    if (error.status === 503) return 'Voice Agent belum tersedia.';
  }
  return 'Sesi suara tidak dapat terhubung. Coba mulai lagi.';
}

export function microphoneFailure(error: unknown) {
  if (error instanceof Error) {
    if (error.name === 'NotAllowedError' || error.name === 'SecurityError') return 'Izin mikrofon ditolak.';
    if (error.name === 'NotFoundError') return 'Mikrofon tidak ditemukan.';
  }
  return 'Mikrofon tidak dapat digunakan.';
}
