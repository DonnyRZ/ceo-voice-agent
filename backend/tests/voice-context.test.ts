import { describe, expect, it, vi } from 'vitest';
import type { CeoRetrievalContext } from '../modules/ai/retrieval/index.js';
import { deliverLiveResponse } from './voice-media-fixture.js';
import { answer, harnessWithContext, type Options } from './voice-service-fixture.js';

describe('CEO conversation context', () => {
  it('retains validated lookup and pending choices without a WAV-dependent context gate', async () => {
    const request = { intent: 'status', subject: 'atlas', latest: false } as const;
    const pendingRequest = { intent: 'status', subject: 'gerbang', latest: false } as const;
    const choices = [{ id: 'gerbang-a', kind: 'project' as const, name: 'Gerbang A', divisionId: 'it' }];
    const unresolved: CeoRetrievalContext = { request, pendingRequest, choices };
    const retrieve = vi.fn<Options<CeoRetrievalContext>['retrieve']>()
      .mockResolvedValueOnce({ ...answer, context: { request } })
      .mockResolvedValueOnce({ kind: 'clarify', text: 'Proyek Gerbang yang mana?', context: unresolved })
      .mockResolvedValue(answer);
    const mock = harnessWithContext({ retrieve });
    try {
      await mock.open();
      for (const [index, text] of ['Status Atlas?', 'Status Gerbang?', 'Pilihan pertama.'].entries()) {
        const start = index * 4000;
        mock.userSpeech('speech-' + index, text, start + 100, start + 800);
        mock.receive({ type: 'delegation', id: 'turn-' + index, offsetMs: start + 1000 });
        await vi.waitFor(() => expect(mock.sendCommentary).toHaveBeenCalledTimes(index + 1));
        const [id, , result] = mock.sendCommentary.mock.calls[index];
        deliverLiveResponse(mock.receive, id, result, start + 1600);
        await new Promise((resolve) => setTimeout(resolve, 1));
      }
      expect(retrieve.mock.calls[1][0].context).toEqual({ request });
      expect(retrieve.mock.calls[2][0].context).toEqual(unresolved);
    } finally { await mock.service.closeAll(); }
  });

  it('does not replace active context with an unacknowledged result cancelled by a correction', async () => {
    const retrieve = vi.fn<Options['retrieve']>()
      .mockResolvedValueOnce({ ...answer, context: 'podcast' })
      .mockResolvedValueOnce({ ...answer, context: 'media-mantap' })
      .mockResolvedValue({ ...answer, context: 'podcast-editing' });
    const mock = harnessWithContext({ retrieve });
    try {
      const { events } = await mock.open();
      mock.userSpeech('initial', 'Bagaimana podcast?', 100, 800);
      mock.receive({ type: 'delegation', id: 'initial', offsetMs: 1000 });
      await vi.waitFor(() => expect(mock.sendCommentary).toHaveBeenCalledOnce());
      deliverLiveResponse(mock.receive, mock.sendCommentary.mock.calls[0][0], answer.text, 1600);
      await vi.waitFor(() => expect(events).toContainEqual(expect.objectContaining({ type: 'result', turnId: 'initial' })));

      mock.userSpeech('switch', 'Bagaimana Media Mantap?', 4000, 4800);
      mock.receive({ type: 'delegation', id: 'switch', offsetMs: 5000 });
      await vi.waitFor(() => expect(mock.sendCommentary).toHaveBeenCalledTimes(2));
      const abandonedAck = mock.sendCommentary.mock.calls[1][0];

      mock.userSpeech('correction', 'Bukan, podcast tadi. Siapa PIC editing?', 6000, 6800);
      mock.receive({ type: 'delegation', id: 'correction', offsetMs: 7000 });
      mock.receive({ type: 'commentary_accepted', eventId: abandonedAck, endMs: 5500 });
      await vi.waitFor(() => expect(retrieve).toHaveBeenCalledTimes(3));
      expect(retrieve.mock.calls[2][0].context).toBe('podcast');
      expect(events).not.toContainEqual(expect.objectContaining({ type: 'result', turnId: 'switch' }));
    } finally { await mock.service.closeAll(); }
  });

  it('does not carry retrieval context or transcript into a later session for the same CEO', async () => {
    const retrieve = vi.fn<Options['retrieve']>().mockResolvedValue({ ...answer, context: 'podcast' });
    const mock = harnessWithContext({ retrieve });
    try {
      const first = await mock.open();
      mock.userSpeech('first-question', 'Bagaimana podcast?', 100, 800);
      mock.receive({ type: 'delegation', id: 'first', offsetMs: 1000 });
      await vi.waitFor(() => expect(mock.sendCommentary).toHaveBeenCalledOnce());
      deliverLiveResponse(mock.receive, mock.sendCommentary.mock.calls[0][0], answer.text, 1600);
      await vi.waitFor(() => expect(first.events).toContainEqual(expect.objectContaining({ type: 'result', turnId: 'first' })));
      await mock.service.stop(first.input);
      const second = await mock.open();
      mock.userSpeech('next-question', 'Siapa PIC-nya?', 100, 800);
      mock.receive({ type: 'delegation', id: 'next', offsetMs: 1000 });
      await vi.waitFor(() => expect(retrieve).toHaveBeenCalledTimes(2));
      expect(retrieve.mock.calls[1][0]).toMatchObject({ context: undefined, history: [], sessionId: second.input.id, turnId: 'next' });
      expect(retrieve.mock.calls[0][0].sessionId).toBe(first.input.id);
      expect(second.input.id).not.toBe(first.input.id);
    } finally { await mock.service.closeAll(); }
  });
});
