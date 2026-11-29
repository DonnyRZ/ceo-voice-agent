export const voiceTelemetryKinds = [
  'media_ready', 'playback_started', 'playback_blocked', 'playback_failed',
  'playback_disabled', 'webrtc_state', 'events_disconnected', 'events_resumed',
] as const;

export const voiceTelemetryDetails = [
  'new', 'connecting', 'connected', 'disconnected', 'failed', 'closed',
  'NotAllowedError', 'AbortError', 'NotSupportedError', 'NetworkError', 'Other',
] as const;

export interface VoiceBrowserTelemetry {
  kind: typeof voiceTelemetryKinds[number];
  speechId?: string;
  elapsedMs?: number;
  detail?: typeof voiceTelemetryDetails[number];
  receivedAudio?: boolean;
}
