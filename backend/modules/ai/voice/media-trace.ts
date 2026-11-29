import { observeVoiceAudio, type VoiceOutputFrame } from './audio-observation.js';
import type { VoiceHistoryEntry } from './history/entry.js';
import type { VoiceBrowserTelemetry, VoiceEvent, VoiceTurnKey } from './types.js';

/** Bounded metadata and user-authorized test history; PCM is never retained. */
export function createVoiceMediaTrace<Facts>(handlers: {
  key(): VoiceTurnKey | undefined;
  emit(event: VoiceEvent<Facts>): void;
  record(entry: VoiceHistoryEntry<Facts>): void;
  response(endMs: number): void;
  responseEnded(endMs: number): void;
}) {
  const speeches = new Map<string, { played: boolean; key?: VoiceTurnKey }>();
  let telemetryCount = 0;
  const audio = observeVoiceAudio({
    start(event) {
      const key = handlers.key();
      speeches.set(event.speechId, { played: false, key });
      if (speeches.size > 32) speeches.delete(speeches.keys().next().value!);
      handlers.emit({ type: 'speech', speechId: event.speechId, phase: 'started', ...key });
    },
    end(event, reason) {
      handlers.record({ type: 'audio_observed', ...event, ...speeches.get(event.speechId)?.key, reason });
      handlers.responseEnded(event.endMs);
      handlers.emit({ type: 'speech', speechId: event.speechId, phase: 'ended', ...speeches.get(event.speechId)?.key });
    },
  });
  return {
    append(frame: VoiceOutputFrame) { if (audio.append(frame)) handlers.response(frame.endMs); },
    finish: audio.finish,
    recordBrowser(event: VoiceBrowserTelemetry) {
      if (telemetryCount >= 240) return false;
      const speech = event.speechId && speeches.get(event.speechId);
      if (event.speechId && !speech) return false;
      if (event.kind === 'playback_started') {
        if (!speech || speech.played) return false;
        speech.played = true;
      }
      telemetryCount += 1;
      handlers.record({ type: 'browser_audio', ...event });
      return true;
    },
  };
}
