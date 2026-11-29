import { describe, expect, it, vi } from 'vitest';
import { deliverLiveResponse, emitVoiceSegment } from './voice-media-fixture.js';
import { answer, harness, owner, type Options } from './voice-service-fixture.js';

describe('CEO native voice service', () => {
  it('accepts conversational speech without delegation, lookup or a WAV download', async () => {
    const history = vi.fn();
    const mock = harness({ onHistory: history });
    try {
      const { events, input } = await mock.open();
      mock.userSpeech('hello', 'Halo, halo', 100, 500);
      emitVoiceSegment(mock.receive, 'hello-answer', 'Halo, ada yang bisa saya bantu?');
      expect(mock.retrieve).not.toHaveBeenCalled();
      expect(mock.sendCommentary).not.toHaveBeenCalled();
      expect(events).toContainEqual(expect.objectContaining({ type: 'speech', phase: 'started' }));
      expect(history.mock.calls.map(([, , entry]) => entry)).toContainEqual(expect.objectContaining({ type: 'audio_observed', peak: 1000 }));
      expect('takeAudio' in mock.service).toBe(false);
      await mock.service.stop(input);
    } finally { await mock.service.closeAll(); }
  });

  it('delivers facts and natural paraphrasing without waiting for exact text or a completed clip', async () => {
    const onMetric = vi.fn();
    const mock = harness({ onMetric });
    try {
      const { events } = await mock.open();
      mock.userSpeech('question', 'Berapa tugas Atlas?', 100, 800);
      mock.receive({ type: 'delegation', id: 'lookup', offsetMs: 1000 });
      await vi.waitFor(() => expect(mock.sendCommentary).toHaveBeenCalledOnce());
      deliverLiveResponse(mock.receive, mock.sendCommentary.mock.calls[0][0], 'Baik, dua tugasnya sudah selesai.');
      await vi.waitFor(() => expect(events).toContainEqual({ type: 'result', turnId: 'lookup', generation: 1, result: answer }));
      expect(events).toContainEqual(expect.objectContaining({ type: 'speech', phase: 'started', turnId: 'lookup' }));
      expect(onMetric.mock.calls.map(([metric]) => metric)).toContainEqual(expect.objectContaining({ stage: 'delegation_to_speech' }));
    } finally { await mock.service.closeAll(); }
  });

  it('does not re-run the same delegated turn after provider replay', async () => {
    const mock = harness();
    try {
      await mock.open();
      mock.userSpeech('question', 'Status Atlas?', 100, 800);
      for (let i = 0; i < 3; i++) mock.receive({ type: 'delegation', id: 'same', offsetMs: 1000 });
      await vi.waitFor(() => expect(mock.sendCommentary).toHaveBeenCalledOnce());
      deliverLiveResponse(mock.receive, mock.sendCommentary.mock.calls[0][0], answer.text);
      expect(mock.retrieve).toHaveBeenCalledOnce();
    } finally { await mock.service.closeAll(); }
  });

  it('keeps user and assistant history for the next delegated question', async () => {
    const mock = harness();
    try {
      await mock.open();
      mock.userSpeech('social', 'Halo', 100, 500);
      emitVoiceSegment(mock.receive, 'social-response', 'Halo, ada yang bisa saya bantu?', 700);
      mock.userSpeech('question', 'Status proyek Atlas?', 3000, 3800);
      mock.receive({ type: 'delegation', id: 'lookup', offsetMs: 4000 });
      await vi.waitFor(() => expect(mock.retrieve).toHaveBeenCalledOnce());
      expect(mock.retrieve.mock.calls[0][0].history).toEqual([
        { role: 'user', text: 'Halo' }, { role: 'assistant', text: 'Halo, ada yang bisa saya bantu?' },
      ]);
      deliverLiveResponse(mock.receive, mock.sendCommentary.mock.calls[0][0], answer.text, 4500);
    } finally { await mock.service.closeAll(); }
  });

  it('returns a spoken unavailable result on bounded retrieval timeout', async () => {
    const retrieve = vi.fn<Options['retrieve']>().mockImplementation(() => new Promise(() => {}));
    const mock = harness({ retrieve, retrievalTimeoutMs: 15 });
    try {
      const { events } = await mock.open();
      mock.userSpeech('question', 'Status Atlas?', 100, 800);
      mock.receive({ type: 'delegation', id: 'lookup', offsetMs: 1000 });
      await vi.waitFor(() => expect(mock.sendCommentary).toHaveBeenCalledOnce());
      expect(retrieve.mock.calls[0][0].signal.aborted).toBe(true);
      deliverLiveResponse(mock.receive, mock.sendCommentary.mock.calls[0][0], 'Saya belum bisa memeriksa catatannya.');
      await vi.waitFor(() => expect(events).toContainEqual(expect.objectContaining({
        type: 'result', result: expect.objectContaining({ kind: 'unavailable' }),
      })));
      expect(events).not.toContainEqual(expect.objectContaining({ type: 'state', state: 'unavailable' }));
    } finally { await mock.service.closeAll(); }
  });

  it('closes explicitly if the commentary ACK is missing instead of leaving a loading turn', async () => {
    const history = vi.fn();
    const mock = harness({ onHistory: history, commentaryTimeoutMs: 15 });
    try {
      const { events } = await mock.open();
      mock.userSpeech('question', 'Status Atlas?', 100, 800);
      mock.receive({ type: 'delegation', id: 'lookup', offsetMs: 1000 });
      await vi.waitFor(() => expect(events.at(-1)).toMatchObject({ type: 'state', state: 'unavailable' }));
      expect(history.mock.calls.map(([, , entry]) => entry)).toContainEqual({ type: 'control_error', code: 'commentary_timeout', turnId: 'lookup' });
      expect(mock.sendCommentary).toHaveBeenCalledOnce();
    } finally { await mock.service.closeAll(); }
  });

  it('never leaves an acknowledged answer silent beyond the total turn deadline', async () => {
    vi.useFakeTimers();
    const mock = harness({ turnTimeoutMs: 2000 });
    try {
      const { events } = await mock.open();
      mock.userSpeech('question', 'Status Atlas?', 100, 800);
      mock.receive({ type: 'delegation', id: 'lookup', offsetMs: 1000 });
      await vi.advanceTimersByTimeAsync(600);
      mock.receive({ type: 'commentary_accepted', eventId: mock.sendCommentary.mock.calls[0][0], endMs: 1300 });
      await vi.advanceTimersByTimeAsync(2100);
      expect(events.at(-1)).toMatchObject({ type: 'state', state: 'unavailable' });
    } finally { await mock.service.closeAll(); vi.useRealTimers(); }
  });

  it('rechecks authority after retrieval before returning facts', async () => {
    const authorize = vi.fn<NonNullable<Options['authorize']>>().mockResolvedValue(true);
    const retrieve = vi.fn<Options['retrieve']>().mockImplementation(async () => { authorize.mockResolvedValue(false); return answer; });
    const mock = harness({ authorize, retrieve });
    try {
      const { events } = await mock.open();
      mock.userSpeech('question', 'Status Atlas?', 100, 800);
      mock.receive({ type: 'delegation', id: 'lookup', offsetMs: 1000 });
      await vi.waitFor(() => expect(events.at(-1)).toMatchObject({ type: 'state', reason: 'revoked' }));
      expect(mock.sendCommentary).not.toHaveBeenCalled();
    } finally { await mock.service.closeAll(); }
  });

  it('binds controls and telemetry to the original login and enforces one session per user', async () => {
    const mock = harness();
    try {
      const { input } = await mock.open();
      const wrong = { ...input, sessionKey: 'other' };
      await expect(mock.service.start({ ...owner, sessionKey: 'other', sdp: 'offer' })).rejects.toMatchObject({ code: 'session_limit' });
      expect(() => mock.service.subscribe(wrong, vi.fn())).toThrowError('session_not_found');
      expect(() => mock.service.stop(wrong)).toThrowError('session_not_found');
      expect(() => mock.service.recordBrowserTelemetry(wrong, { kind: 'media_ready' })).toThrowError('session_not_found');
    } finally { await mock.service.closeAll(); }
  });

  it('keeps conversation running when logging callbacks fail and never forwards their error text', async () => {
    const onDiagnosticError = vi.fn();
    const mock = harness({ onHistory: () => { throw Error('private-log-detail'); }, onMetric: () => { throw Error('private-metric'); }, onDiagnosticError });
    try {
      const { events, input } = await mock.open();
      mock.userSpeech('hello', 'Halo', 100, 500);
      emitVoiceSegment(mock.receive, 'response', 'Halo.');
      expect(events).toContainEqual(expect.objectContaining({ type: 'speech', phase: 'started' }));
      expect(onDiagnosticError.mock.calls.map(([, stage]) => stage).sort()).toEqual(['history', 'metric']);
      expect(JSON.stringify(onDiagnosticError.mock.calls)).not.toContain('private');
      await mock.service.stop(input);
    } finally { await mock.service.closeAll(); }
  });
});
