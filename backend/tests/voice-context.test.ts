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
});
