import { describe, expect, it, vi } from 'vitest';
import type { LiveSideband, VoiceAdapter } from '../modules/ai/voice/types.js';
import { deliverLiveResponse } from './voice-media-fixture.js';
import { answer, harness, owner, type Options } from './voice-service-fixture.js';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((complete) => { resolve = complete; });
  return { promise, resolve };
}

function ask(mock: ReturnType<typeof harness>, id: string, text: string, startMs: number, offsetMs: number) {
  mock.userSpeech(`input-${id}`, text, startMs, offsetMs);
  mock.receive({ type: 'delegation', id, offsetMs });
}

describe('CEO voice cancellation', () => {
  it('holds the per-user slot until a timed-out provider creation is cleaned up', async () => {
    const opening = deferred<Awaited<ReturnType<VoiceAdapter['createSession']>>>();
    const mock = harness({ startupTimeoutMs: 20 });
    mock.adapter.createSession.mockImplementationOnce(() => opening.promise);
    try {
      const failed = expect(mock.service.start({ ...owner, sdp: 'offer' })).rejects.toMatchObject({
        code: 'provider_unavailable',
      });
      await vi.waitFor(() => expect(mock.adapter.createSession).toHaveBeenCalledOnce());
      await failed;
      await expect(mock.service.start({ ...owner, sdp: 'retry' })).rejects.toMatchObject({ code: 'session_limit' });
      expect(mock.adapter.attach).not.toHaveBeenCalled();
      expect(mock.adapter.closeSession).not.toHaveBeenCalled();

      opening.resolve({ id: 'late-create', sdp: 'discarded-answer' });
      await vi.waitFor(() => expect(mock.adapter.closeSession).toHaveBeenCalledExactlyOnceWith(
        'late-create', undefined, expect.any(Function),
      ));
      await mock.open();
      expect(mock.adapter.attach).toHaveBeenCalledOnce();
    } finally {
      opening.resolve({ id: 'late-create', sdp: 'discarded-answer' });
      await mock.service.closeAll();
    }
  });

  it('waits for a late sideband attachment before shutting down its provider session', async () => {
    const opening = deferred<LiveSideband>();
    const sideband = { sendCommentary: vi.fn(), finish: async () => true };
    const mock = harness();
    mock.adapter.attach.mockImplementationOnce(() => opening.promise);
    try {
      const started = mock.service.start({ ...owner, sdp: 'offer' });
      const failed = expect(started).rejects.toMatchObject({ code: 'provider_unavailable' });
      await vi.waitFor(() => expect(mock.adapter.attach).toHaveBeenCalledOnce());
      let closed = false;
      const shuttingDown = mock.service.closeAll().then(() => { closed = true; });
      await failed;
      expect(closed).toBe(false);
      expect(mock.adapter.closeSession).not.toHaveBeenCalled();

      opening.resolve(sideband);
      await shuttingDown;
      expect(mock.adapter.closeSession).toHaveBeenCalledExactlyOnceWith('live_provider', sideband, expect.any(Function));
      expect(sideband.sendCommentary).not.toHaveBeenCalled();
      await expect(mock.service.start({ ...owner, sdp: 'retry' })).rejects.toMatchObject({
        code: 'provider_unavailable',
      });
    } finally {
      opening.resolve(sideband);
      await mock.service.closeAll();
    }
  });

  it('lets a short provider pause finish the same delegated request', async () => {
    const result = deferred<typeof answer>();
    const retrieve = vi.fn<Options['retrieve']>().mockReturnValue(result.promise);
    const mock = harness({ retrieve });
    try {
      const { events } = await mock.open();
      ask(mock, 'lookup', 'Status Atlas?', 100, 1000);
      await vi.waitFor(() => expect(retrieve).toHaveBeenCalledOnce());
      mock.receive({ type: 'standby' });
      expect(retrieve.mock.calls[0][0].signal.aborted).toBe(false);
      result.resolve(answer);
      await vi.waitFor(() => expect(mock.sendCommentary).toHaveBeenCalledOnce());
      mock.receive({ type: 'active' });
      deliverLiveResponse(mock.receive, mock.sendCommentary.mock.calls[0][0], answer.text);
      await vi.waitFor(() => expect(events).toContainEqual(expect.objectContaining({ type: 'result', turnId: 'lookup' })));
      expect(mock.adapter.createSession).toHaveBeenCalledOnce();
    } finally { result.resolve(answer); await mock.service.closeAll(); }
  });

  it('aborts old retrieval on correction and ignores its late response', async () => {
    const result = deferred<typeof answer>();
    const retrieve = vi.fn<Options['retrieve']>().mockReturnValueOnce(result.promise).mockResolvedValue(answer);
    const mock = harness({ retrieve });
    try {
      const { events } = await mock.open();
      ask(mock, 'old', 'Status Atlas?', 100, 1000);
      await vi.waitFor(() => expect(retrieve).toHaveBeenCalledOnce());
      ask(mock, 'fresh', 'Maksud saya Gerbang.', 2200, 3000);
      result.resolve(answer);
      await vi.waitFor(() => expect(mock.sendCommentary).toHaveBeenCalledOnce());
      expect(retrieve.mock.calls[0][0].signal.aborted).toBe(true);
      expect(mock.sendCommentary.mock.calls[0][1]).toBe('fresh');
      deliverLiveResponse(mock.receive, mock.sendCommentary.mock.calls[0][0], answer.text, 3600);
      await vi.waitFor(() => expect(events).toContainEqual(expect.objectContaining({ type: 'result', turnId: 'fresh' })));
      expect(events).not.toContainEqual(expect.objectContaining({ type: 'result', turnId: 'old' }));
    } finally { result.resolve(answer); await mock.service.closeAll(); }
  });

  it('does not apply an old commentary ACK to the new turn', async () => {
    const mock = harness();
    try {
      const { events } = await mock.open();
      ask(mock, 'old', 'Status Atlas?', 100, 1000);
      await vi.waitFor(() => expect(mock.sendCommentary).toHaveBeenCalledOnce());
      const oldId = mock.sendCommentary.mock.calls[0][0];
      ask(mock, 'fresh', 'Status Gerbang?', 2200, 3000);
      await vi.waitFor(() => expect(mock.sendCommentary).toHaveBeenCalledTimes(2));
      mock.receive({ type: 'commentary_accepted', eventId: oldId, endMs: 1600 });
      deliverLiveResponse(mock.receive, mock.sendCommentary.mock.calls[1][0], answer.text, 3600);
      await vi.waitFor(() => expect(events).toContainEqual(expect.objectContaining({ type: 'result', turnId: 'fresh' })));
      expect(events).not.toContainEqual(expect.objectContaining({ type: 'result', turnId: 'old' }));
    } finally { await mock.service.closeAll(); }
  });

  it('does not start a cancelled lookup after its delayed access check completes', async () => {
    const access = deferred<boolean>();
    const authorize = vi.fn<NonNullable<Options['authorize']>>().mockResolvedValue(true);
    const mock = harness({ authorize });
    try {
      await mock.open();
      authorize.mockClear();
      authorize.mockImplementationOnce(() => access.promise);
      ask(mock, 'old', 'Status Atlas?', 100, 1000);
      await vi.waitFor(() => expect(authorize).toHaveBeenCalledOnce());
      ask(mock, 'fresh', 'Maksud saya Gerbang.', 2200, 3000);
      access.resolve(true);
      await vi.waitFor(() => expect(mock.sendCommentary).toHaveBeenCalledOnce());
      expect(mock.retrieve).toHaveBeenCalledOnce();
      expect(mock.retrieve.mock.calls[0][0].turnId).toBe('fresh');
      expect(mock.sendCommentary.mock.calls[0][1]).toBe('fresh');
    } finally { access.resolve(true); await mock.service.closeAll(); }
  });

  it('aborts pending retrieval when the CEO ends the session and discards late facts', async () => {
    const result = deferred<typeof answer>();
    const retrieve = vi.fn<Options['retrieve']>().mockReturnValue(result.promise);
    const mock = harness({ retrieve });
    try {
      const { events, input } = await mock.open();
      ask(mock, 'pending', 'Status Atlas?', 100, 1000);
      await vi.waitFor(() => expect(retrieve).toHaveBeenCalledOnce());
      await mock.service.stop(input);
      expect(retrieve.mock.calls[0][0].signal.aborted).toBe(true);
      result.resolve(answer);
      await Promise.resolve();
      expect(mock.sendCommentary).not.toHaveBeenCalled();
      expect(events.at(-1)).toMatchObject({ type: 'state', state: 'closed', reason: 'ended' });
      expect(events).not.toContainEqual(expect.objectContaining({ type: 'result' }));
    } finally { result.resolve(answer); await mock.service.closeAll(); }
  });

  it('survives a short control-stream disconnect without opening another session', async () => {
    vi.useFakeTimers();
    const mock = harness();
    try {
      const { input } = await mock.open();
      const remove = mock.service.subscribe(input, vi.fn());
      // Remove both listeners to simulate one browser losing its control connection.
      const isolated = harness();
      try {
        const session = await isolated.service.start({ ...owner, sdp: 'offer' });
        const key = { ...owner, id: session.id };
        const unsubscribe = isolated.service.subscribe(key, vi.fn());
        unsubscribe();
        await vi.advanceTimersByTimeAsync(3000);
        isolated.service.subscribe(key, vi.fn());
        await vi.advanceTimersByTimeAsync(2000);
        expect(isolated.adapter.closeSession).not.toHaveBeenCalled();
        expect(isolated.adapter.createSession).toHaveBeenCalledOnce();
      } finally { await isolated.service.closeAll(); }
      remove();
    } finally { await mock.service.closeAll(); vi.useRealTimers(); }
  });

  it('releases an orphaned session if the browser never opens its control stream', async () => {
    vi.useFakeTimers();
    const mock = harness();
    try {
      await mock.service.start({ ...owner, sdp: 'offer' });
      await vi.advanceTimersByTimeAsync(10001);
      expect(mock.adapter.closeSession).toHaveBeenCalledOnce();
    } finally { await mock.service.closeAll(); vi.useRealTimers(); }
  });
});
