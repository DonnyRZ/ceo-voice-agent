import { randomUUID } from 'node:crypto';
import { voicePcmBytesPerMs } from '../../../../shared/voice-pcm.js';

export interface VoiceOutputFrame { pcm: Buffer; startMs: number; endMs: number }

export function decodeReflectedPcm(data: unknown, startMs: number, endMs: number) {
  if (typeof data !== 'string' || !Number.isSafeInteger(startMs) || !Number.isSafeInteger(endMs)
    || startMs < 0 || endMs <= startMs || endMs - startMs > 1000) return;
  const bytes = (endMs - startMs) * voicePcmBytesPerMs;
  if (data.length !== 4 * Math.ceil(bytes / 3)) return;
  const pcm = Buffer.from(data, 'base64');
  if (pcm.length !== bytes || pcm.toString('base64') !== data) return;
  return pcm;
}

export interface VoiceAudioObservation {
  speechId: string; startMs: number; endMs: number; frames: number; peak: number; gaps: number;
}

/** Observes reflected audio for diagnostics. Never gates or buffers browser playback. */
export function observeVoiceAudio(handlers: {
  start(observation: VoiceAudioObservation): void;
  end(observation: VoiceAudioObservation, reason: 'silence' | 'frame_idle' | 'standby' | 'closed'): void;
}) {
  let current: VoiceAudioObservation | undefined;
  let lastFrameEndMs: number | undefined;
  let idle: ReturnType<typeof setTimeout> | undefined;
  function finish(reason: Parameters<typeof handlers.end>[1]) {
    clearTimeout(idle);
    const completed = current;
    current = undefined;
    if (completed) handlers.end({ ...completed }, reason);
  }
  return {
    append({ pcm, startMs, endMs }: VoiceOutputFrame) {
      let peak = 0;
      for (let offset = 0; offset + 1 < pcm.length; offset += 2) peak = Math.max(peak, Math.abs(pcm.readInt16LE(offset)));
      const voiced = peak >= 128;
      if (voiced && !current) {
        current = { speechId: randomUUID(), startMs, endMs, frames: 0, peak, gaps: 0 };
        handlers.start({ ...current });
      }
      if (current) {
        current.frames += 1;
        current.peak = Math.max(current.peak, peak);
        if (lastFrameEndMs !== undefined && startMs > lastFrameEndMs) current.gaps += 1;
        if (voiced) current.endMs = endMs;
        if (!voiced && endMs - current.endMs >= 400) finish('silence');
        else {
          clearTimeout(idle);
          idle = setTimeout(() => finish('frame_idle'), 1000);
          idle.unref?.();
        }
      }
      lastFrameEndMs = endMs;
      return voiced;
    },
    finish,
  };
}
