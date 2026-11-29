import { describe, expect, it, vi } from 'vitest';
import { parseLiveEvent } from '../modules/ai/voice/live-events.js';
import { emitVoiceSegment } from './voice-media-fixture.js';
import { harness } from './voice-service-fixture.js';

describe('native voice trace and recovery', () => {
  it('records received media separately from successful browser playback', async () => {
    const history = vi.fn();
    const mock = harness({ onHistory: history });
    try {
      const { input, events } = await mock.open();
      mock.userSpeech('hello', 'Halo', 100, 500);
      emitVoiceSegment(mock.receive, 'social', 'Halo, ada yang bisa saya bantu?');
      const speech = events.find((event) => event.type === 'speech' && event.phase === 'started');
      expect(speech?.type).toBe('speech');
      if (speech?.type !== 'speech') throw Error('Missing native speech event');
      expect(history.mock.calls.map(([, , entry]) => entry.type)).not.toContain('browser_audio');
      expect(mock.service.recordBrowserTelemetry(input, {
        kind: 'playback_started', speechId: speech.speechId, receivedAudio: true, elapsedMs: 40,
      })).toBe(true);
      expect(mock.service.recordBrowserTelemetry(input, {
        kind: 'playback_started', speechId: speech.speechId, receivedAudio: true, elapsedMs: 45,
      })).toBe(false);
      expect(mock.service.recordBrowserTelemetry(input, {
        kind: 'playback_started', speechId: 'not-an-observed-speech',
      })).toBe(false);
      const serialized = JSON.stringify(history.mock.calls);
      expect(serialized).not.toMatch(/"pcm"|"sdp"|sessionKey/);
      expect(history.mock.calls.map(([, , entry]) => entry)).toContainEqual(expect.objectContaining({
        type: 'audio_observed', frames: expect.any(Number), peak: 1000,
      }));
    } finally { await mock.service.closeAll(); }
  });

  it('caps client telemetry while preserving session control', async () => {
    const mock = harness();
    try {
      const { input } = await mock.open();
      for (let index = 0; index < 240; index++) expect(mock.service.recordBrowserTelemetry(input, { kind: 'media_ready' })).toBe(true);
      expect(mock.service.recordBrowserTelemetry(input, { kind: 'media_ready' })).toBe(false);
      await mock.service.stop(input);
      expect(mock.adapter.closeSession).toHaveBeenCalledOnce();
    } finally { await mock.service.closeAll(); }
  });

  it('records provider errors and ends clearly instead of keeping an unresponsive session', async () => {
    const history = vi.fn();
    const mock = harness({ onHistory: history });
    try {
      const { events } = await mock.open();
      mock.receive({ type: 'provider_error', code: 'invalid_request' });
      expect(events.at(-1)).toMatchObject({ type: 'state', state: 'unavailable' });
      expect(history.mock.calls.map(([, , entry]) => entry)).toContainEqual({ type: 'provider_error', code: 'invalid_request' });
    } finally { await mock.service.closeAll(); }
  });

  it('logs sideband loss without leaking transport error messages', async () => {
    const history = vi.fn();
    const mock = harness({ onHistory: history });
    try {
      const { events } = await mock.open();
      mock.disconnect();
      expect(events.at(-1)).toMatchObject({ type: 'state', state: 'unavailable' });
      expect(history.mock.calls.map(([, , entry]) => entry)).toContainEqual({ type: 'control_error', code: 'sideband_disconnected' });
    } finally { await mock.service.closeAll(); }
  });

  it('validates reflected PCM without buffering playback or accepting malformed frames', () => {
    expect(parseLiveEvent(JSON.stringify({ type: 'session.output_audio.delta', delta: 'AAAA', start_ms: 0, end_ms: 100 }))).toBeUndefined();
    const pcm = Buffer.alloc(4800, 0);
    expect(parseLiveEvent(JSON.stringify({ type: 'session.output_audio.delta', delta: pcm.toString('base64'), start_ms: 0, end_ms: 100 })))
      .toMatchObject({ type: 'output_audio', frame: { startMs: 0, endMs: 100 } });
  });
});
