import type { VoiceCloseReason, VoiceEvent, VoiceMetric, VoiceResult, VoiceTurnKey } from '../types.js';
import type { VoiceTranscriptFragment } from '../transcript.js';
import type { VoiceAudioObservation } from '../audio-observation.js';
import type { VoiceBrowserTelemetry } from '../../../../../shared/voice-telemetry.js';

export type PlaybackStop = VoiceCloseReason | 'new_speech' | 'new_delegation' | 'standby' | 'missing_input';

export type VoiceHistoryEntry<Facts> =
  | { type: 'session_attempt'; userId: string; model?: string; playback?: 'webrtc' }
  | { type: 'session_opened'; providerId: string }
  | { type: 'metric'; turnId?: string; metric: VoiceMetric }
  | { type: 'transcript'; fragment: VoiceTranscriptFragment }
  | { type: 'delegation_received'; turnId: string; offsetMs: number }
  | { type: 'turn_input'; turnId: string; text: string; userEndMs: number; delegationOffsetMs: number }
  | { type: 'commentary_sent'; turnId: string; commandId?: string; text: string; result: VoiceResult<Facts> }
  | { type: 'commentary_ack'; turnId: string; commandId: string; accepted: boolean; endMs?: number }
  | Extract<VoiceEvent<Facts>, { type: 'speech' | 'turn_cancelled' }>
  | ({ type: 'audio_observed'; reason: 'silence' | 'frame_idle' | 'standby' | 'closed' } & VoiceAudioObservation & Partial<VoiceTurnKey>)
  | ({ type: 'browser_audio' } & VoiceBrowserTelemetry)
  | { type: 'control_error'; code: 'missing_transcript' | 'turn_timeout' | 'commentary_timeout' | 'commentary_rejected' | 'sideband_disconnected'; turnId?: string }
  // Historical data remains readable after retiring WAV playback.
  | (VoiceTurnKey & { type: 'playback'; allowed: boolean; reason?: 'unverified' })
  | (VoiceTurnKey & { type: 'playback_stopped'; reason: PlaybackStop })
  | (VoiceTurnKey & { type: 'browser_playback'; elapsedMs: number })
  | { type: 'usage'; seconds: number; final: boolean }
  | { type: 'provider_error'; code: string };
