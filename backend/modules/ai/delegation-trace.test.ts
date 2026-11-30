import { describe, expect, it, vi } from 'vitest';
import { traceCeoDelegation } from './delegation-trace.js';
import type { CeoRetrievalOutcome } from './retrieval/index.js';

describe('delegation diagnostic correlation', () => {
  it('records the question and resolved scope without storing credential fields or note bodies', async () => {
    const log = { info: vi.fn(), warn: vi.fn() };
    const result: CeoRetrievalOutcome = { kind: 'clarify', text: 'Proyek yang mana?', context: {
      pendingRequest: { intent: 'summary', subject: 'podcast', latest: false },
    } };
    const input = { sessionId: 'session-1', turnId: 'turn-2', text: 'Podcast bagaimana?',
      signal: new AbortController().signal, sessionKey: 'private-session-secret' };
    expect(await traceCeoDelegation(log, input, async () => result)).toBe(result);
    expect(log.info).toHaveBeenCalledWith(expect.objectContaining({
      sessionId: 'session-1', turnId: 'turn-2', question: input.text, outcome: 'clarify',
      request: expect.objectContaining({ intent: 'summary', subject: 'podcast' }),
    }), expect.any(String));
    expect(JSON.stringify(log.info.mock.calls)).not.toContain('private-session-secret');
  });

  it('marks a late aborted result discarded and never records it as a successful answer', async () => {
    const log = { info: vi.fn(), warn: vi.fn() };
    const controller = new AbortController();
    const run = () => traceCeoDelegation(log, { turnId: 'old', text: 'old question', signal: controller.signal }, async () => {
      controller.abort();
      return { kind: 'unavailable', text: 'late result', context: {} };
    });
    await expect(run()).rejects.toThrow();
    expect(log.info).not.toHaveBeenCalled();
    expect(log.warn).toHaveBeenCalledWith(expect.objectContaining({ turnId: 'old', outcome: 'discarded' }), expect.any(String));
  });

  it('does not copy exception messages containing private connection information', async () => {
    const log = { info: vi.fn(), warn: vi.fn() };
    const failure = Object.assign(new Error('postgres://private-password@host'), { code: '42501' });
    await expect(traceCeoDelegation(log, { text: 'query', signal: new AbortController().signal }, async () => {
      throw failure;
    })).rejects.toBe(failure);
    expect(log.warn).toHaveBeenCalledWith(expect.objectContaining({ outcome: 'error', errorCode: '42501' }), expect.any(String));
    expect(JSON.stringify(log.warn.mock.calls)).not.toContain('private-password');
  });
});
