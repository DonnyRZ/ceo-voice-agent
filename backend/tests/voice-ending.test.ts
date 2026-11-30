import { describe, expect, it, vi } from 'vitest';
import { deliverLiveResponse, emitVoiceSegment } from './voice-media-fixture.js';
import { harness, type Options } from './voice-service-fixture.js';

describe('semantic end of the same voice conversation', () => {
  it('waits for the goodbye audio before closing and does not show a clarification card', async () => {
    vi.useFakeTimers();
    const retrieve = vi.fn<Options['retrieve']>().mockResolvedValue({ kind: 'clarify', text: 'Sampai jumpa.', endSession: true });
    const mock = harness({ retrieve });
    try {
      const { events } = await mock.open();
      mock.userSpeech('bye', 'Akhiri sesi sekarang.', 100, 500);
      mock.receive({ type: 'delegation', id: 'end', offsetMs: 700 });
      await vi.advanceTimersByTimeAsync(600);
      expect(mock.sendCommentary).toHaveBeenCalledOnce();
      deliverLiveResponse(mock.receive, mock.sendCommentary.mock.calls[0][0], 'Baik, sampai jumpa.');
      await vi.advanceTimersByTimeAsync(100);
      expect(mock.adapter.closeSession).not.toHaveBeenCalled();
      expect(events.some((event) => event.type === 'result')).toBe(false);
      await vi.advanceTimersByTimeAsync(600);
      expect(mock.adapter.closeSession).toHaveBeenCalledOnce();
      expect(events).toContainEqual({ type: 'state', state: 'closed', reason: 'ended' });
    } finally { await mock.service.closeAll(); vi.useRealTimers(); }
  });

  it('a user correction cancels a pending goodbye close instead of closing the next turn', async () => {
    vi.useFakeTimers();
    const retrieve = vi.fn<Options['retrieve']>().mockResolvedValue({ kind: 'clarify', text: 'Sampai jumpa.', endSession: true });
    const mock = harness({ retrieve });
    try {
      await mock.open();
      mock.userSpeech('bye', 'Tutup percakapan.', 100, 500);
      mock.receive({ type: 'delegation', id: 'end', offsetMs: 700 });
      await vi.advanceTimersByTimeAsync(600);
      deliverLiveResponse(mock.receive, mock.sendCommentary.mock.calls[0][0], 'Sampai jumpa.');
      await vi.advanceTimersByTimeAsync(10);
      mock.userSpeech('correction', 'Sebentar, jangan tutup dulu.', 4000, 4500);
      await vi.advanceTimersByTimeAsync(1000);
      expect(mock.adapter.closeSession).not.toHaveBeenCalled();
    } finally { await mock.service.closeAll(); vi.useRealTimers(); }
  });

  it('bounds closing when goodbye audio keeps streaming without completing', async () => {
    vi.useFakeTimers();
    const retrieve = vi.fn<Options['retrieve']>().mockResolvedValue({ kind: 'clarify', text: 'Sampai jumpa.', endSession: true });
    const history = vi.fn();
    const mock = harness({ retrieve, turnTimeoutMs: 2000, onHistory: history });
    try {
      const { events } = await mock.open();
      mock.userSpeech('bye', 'Tutup sesi.', 100, 500);
      mock.receive({ type: 'delegation', id: 'end', offsetMs: 700 });
      await vi.advanceTimersByTimeAsync(600);
      mock.receive({ type: 'commentary_accepted', eventId: mock.sendCommentary.mock.calls[0][0], endMs: 1600 });
      emitVoiceSegment(mock.receive, 'unfinished-goodbye', 'Sampai jumpa.', 1600, 0);
      await vi.advanceTimersByTimeAsync(100);
      expect(mock.adapter.closeSession).not.toHaveBeenCalled();
      for (const offset of [2000, 2500, 3000]) {
        emitVoiceSegment(mock.receive, `unfinished-${offset}`, 'Sampai jumpa.', offset, 0);
        await vi.advanceTimersByTimeAsync(500);
      }
      expect(mock.adapter.closeSession).toHaveBeenCalledOnce();
      expect(events.at(-1)).toMatchObject({ type: 'state', state: 'unavailable' });
      expect(history.mock.calls.map(([, , entry]) => entry)).toContainEqual({ type: 'control_error', code: 'turn_timeout', turnId: 'end' });
    } finally { await mock.service.closeAll(); vi.useRealTimers(); }
  });
});
