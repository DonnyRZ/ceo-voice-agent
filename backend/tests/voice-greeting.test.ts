import { describe, expect, it, vi } from 'vitest';
import { retrieveCeoAnswer } from '../modules/ai/retrieval/index.js';
import { database, interpreter, noLookup, now } from '../modules/ai/retrieval/retrieval-test-fixture.js';
import { parseLiveEvent } from '../modules/ai/voice/live-events.js';
import { deliverVerifiedAudio, emitVoiceSegment } from './voice-output-fixture.js';
import { harness } from './voice-service-fixture.js';

describe('delegated greeting playback', () => {
  it('delivers a greeting through commentary, verification, WAV and browser telemetry', async () => {
    const history = vi.fn();
    const { db } = database();
    const interpret = interpreter({ ...noLookup, kind: 'clarify', clarify: 'greeting' });
    const mock = harness({ onHistory: history, retrieve: async ({ text, history, signal }) => {
      const result = await retrieveCeoAnswer({ db, interpret, now, transcript: text, history, signal });
      return { kind: result.kind, text: result.text };
    } });
    try {
      const { input, events } = await mock.open();
      for (const raw of [
        { type: 'session.input_transcript.delta', event_id: 'hello-1', delta: 'Halo', start_ms: 100, end_ms: 300 },
        { type: 'session.input_transcript.delta', event_id: 'hello-2', delta: ', halo', start_ms: 300, end_ms: 500 },
        { type: 'session.delegation.created', delegation: { id: 'greeting', target: 'client' }, offset_ms: 700 },
      ]) mock.receive(parseLiveEvent(JSON.stringify(raw))!);
      await vi.waitFor(() => expect(mock.sendCommentary).toHaveBeenCalledOnce());
      const [commandId, turnId, text] = mock.sendCommentary.mock.calls[0];
      expect(turnId).toBe('greeting');
      expect(text).toContain('Halo, suara Anda sudah diterima.');
      expect(events).not.toContainEqual(expect.objectContaining({ type: 'playback', allowed: true }));
      deliverVerifiedAudio(mock.receive, commandId, text);
      await vi.waitFor(() => expect(events).toContainEqual({ type: 'playback', turnId, generation: 1, allowed: true }));
      const wav = await mock.service.takeAudio(input, { turnId, generation: 1 });
      expect(wav?.subarray(0, 4).toString()).toBe('RIFF');
      expect(wav?.subarray(8, 12).toString()).toBe('WAVE');
      expect(wav!.length).toBeGreaterThan(44);
      mock.service.recordBrowserPlayback(input, 900, { turnId, generation: 1 });
      const kinds = history.mock.calls.map(([, , entry]) => entry.type);
      expect(kinds).toEqual(expect.arrayContaining([
        'transcript', 'delegation_received', 'turn_input', 'commentary_sent', 'commentary_ack', 'playback', 'browser_playback',
      ]));
      mock.receive({ type: 'standby' });
      expect(events.at(-1)).toMatchObject({ type: 'state', state: 'standby' });
      expect(mock.adapter.closeSession).not.toHaveBeenCalled();
      mock.userSpeech('barge-in', 'Tunggu sebentar', 5000, 5500);
      mock.receive({ type: 'standby' });
      expect(events.at(-1)).toMatchObject({ type: 'state', state: 'standby' });
      expect(mock.adapter.closeSession).not.toHaveBeenCalled();
    } finally {
      await mock.service.closeAll();
    }
  });

  it('continues withholding autonomous speech without a backend-approved turn', async () => {
    const mock = harness();
    try {
      const { input, events } = await mock.open();
      mock.userSpeech('hello', 'Halo, halo', 100, 500);
      emitVoiceSegment(mock.receive, 'autonomous', 'Ya.');
      expect(mock.retrieve).not.toHaveBeenCalled();
      expect(events).not.toContainEqual(expect.objectContaining({ type: 'playback', allowed: true }));
      await expect(mock.service.takeAudio(input, { turnId: 'unknown', generation: 1 })).resolves.toBeUndefined();
    } finally {
      await mock.service.closeAll();
    }
  });

  it('reports a missing handoff when the provider returns to standby after hearing a greeting', async () => {
    const history = vi.fn();
    const mock = harness({ onHistory: history });
    try {
      const { events } = await mock.open();
      mock.userSpeech('hello', 'Halo, halo', 100, 500);
      emitVoiceSegment(mock.receive, 'autonomous', 'Ya.');
      mock.receive({ type: 'standby' });
      expect(events.at(-1)).toMatchObject({ type: 'state', state: 'unavailable', reason: 'unavailable' });
      expect(history.mock.calls.map(([, , entry]) => entry)).toContainEqual({ type: 'provider_error', code: 'missing_delegation' });
      await vi.waitFor(() => expect(mock.adapter.closeSession).toHaveBeenCalledOnce());
      expect(mock.retrieve).not.toHaveBeenCalled();
    } finally {
      await mock.service.closeAll();
    }
  });

  it('keeps an idle session in standby when no utterance has been heard', async () => {
    const mock = harness();
    try {
      const { events } = await mock.open();
      mock.receive({ type: 'standby' });
      expect(events.at(-1)).toMatchObject({ type: 'state', state: 'standby' });
      expect(mock.adapter.closeSession).not.toHaveBeenCalled();
    } finally {
      await mock.service.closeAll();
    }
  });
});
