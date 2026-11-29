import { expect, it, vi } from 'vitest';
import { retrieveCeoAnswer, type CeoFacts, type CeoRetrievalContext } from '../modules/ai/retrieval/index.js';
import { database, interpreter, itDivision, lookup, mobile, noLookup, now } from '../modules/ai/retrieval/retrieval-test-fixture.js';
import { createVoiceService } from '../modules/ai/voice/service.js';
import type { LiveHandlers, VoiceEvent } from '../modules/ai/voice/types.js';
import { deliverLiveResponse } from './voice-media-fixture.js';

it('completes partial details in one voice session across native replies and standby', async () => {
  vi.useFakeTimers();
  let live!: LiveHandlers;
  const decisions = interpreter({ ...noLookup, kind: 'clarify', operation: 'status', workKind: 'project', clarify: 'project_or_task' });
  decisions.mockResolvedValueOnce({ ...noLookup, kind: 'clarify', operation: 'status', workKind: 'project', clarify: 'project_or_task' })
    .mockResolvedValueOnce({ ...noLookup, kind: 'clarify', operation: 'status', divisionId: itDivision.id, workKind: 'project', clarify: 'project_or_task' })
    .mockResolvedValue(lookup({ divisionId: itDivision.id }));
  const db = database().db;
  const retrieve = vi.fn(async (input: { text: string; history: Parameters<typeof retrieveCeoAnswer>[0]['history']; context?: CeoRetrievalContext }) =>
    retrieveCeoAnswer({ db, now, transcript: input.text, history: input.history, context: input.context, interpret: decisions }));
  const service = createVoiceService<CeoRetrievalContext, CeoFacts>({
    settleMs: 2, retrieve,
    adapter: {
      createSession: async () => ({ id: 'provider', sdp: 'answer' }),
      attach: async (_id, handlers) => {
        live = handlers;
        return { finish: async () => true, sendCommentary: (id, _turn, text) => deliverLiveResponse(live.onEvent, id, text,
          1600 + (retrieve.mock.calls.length - 1) * 4000) };
      }, closeSession: async () => {},
    },
  });
  try {
    const owner = { userId: 'ceo', sessionKey: 'test-login' };
    const session = await service.start({ ...owner, sdp: 'offer' });
    const events: VoiceEvent<CeoFacts>[] = [];
    service.subscribe({ ...owner, id: session.id }, (event) => events.push(event));
    for (const [index, text] of ['Saya ingin tahu progres proyek.', 'Divisi IT.', `Proyek ${mobile.name}.`].entries()) {
      const offset = index * 4000;
      live.onEvent({ type: 'transcript', fragment: { eventId: `input-${index}`, role: 'user', text, startMs: offset + 100, endMs: offset + 800 } });
      live.onEvent({ type: 'delegation', id: `turn-${index}`, offsetMs: offset + 1000 });
      await vi.advanceTimersByTimeAsync(600);
      live.onEvent({ type: 'standby' });
    }
    expect(retrieve).toHaveBeenCalledTimes(3);
    expect(retrieve.mock.calls[2][0].context?.clarification).toMatchObject({ intent: 'status', division: itDivision });
    expect(events).toContainEqual(expect.objectContaining({ type: 'result', turnId: 'turn-2', result: expect.objectContaining({
      kind: 'facts', facts: expect.objectContaining({ entity: expect.objectContaining({ id: mobile.id }) }),
    }) }));
  } finally { await service.closeAll(); vi.useRealTimers(); }
});
