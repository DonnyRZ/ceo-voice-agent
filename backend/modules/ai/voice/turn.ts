import { VoiceCommentary } from './commentary.js';
import type { PlaybackStop, VoiceHistoryEntry } from './history/entry.js';
import { untilAborted } from './lifecycle.js';
import { VoicePreparation } from './preparation.js';
import { voiceUnavailableMessage } from './prompt.js';
import type { VoiceTurn } from './transcript.js';
import type { LiveSideband, VoiceCloseReason, VoiceEvent, VoiceMetric, VoiceOwner, VoiceResult, VoiceServiceOptions, VoiceTurnKey } from './types.js';

interface TurnHandlers<Facts> {
  sessionId: string;
  authorize(): Promise<boolean>;
  sideband(): LiveSideband | undefined;
  emit(event: VoiceEvent<Facts>): void;
  close(reason?: VoiceCloseReason): void;
  metric(metric: VoiceMetric, turnId: string): void;
  record?(entry: VoiceHistoryEntry<Facts>): void;
}

export class VoiceTurns<Context, Facts, Prepared> {
  private turn?: VoiceTurnKey & {
    offsetMs: number; startedAt: number; controller: AbortController;
    commentaryEndMs?: number; delivered?: boolean; responded?: boolean; observedEndMs?: number; endSession?: boolean; speechEndedMs?: number;
  };
  private generation = 0;
  private deadline?: ReturnType<typeof setTimeout>;
  readonly commentary: VoiceCommentary<Facts>;
  private context?: Context;
  private readonly preparation: VoicePreparation<Context, Prepared>;

  constructor(private readonly owner: VoiceOwner, private readonly options: VoiceServiceOptions<Context, Facts, Prepared>,
    private readonly handlers: TurnHandlers<Facts>) {
    this.preparation = new VoicePreparation(owner, options.prepare, options.prepareDelayMs ?? 180);
    this.commentary = new VoiceCommentary({ commentaryTimeoutMs: options.commentaryTimeoutMs,
      metric: handlers.metric, record: handlers.record });
  }

  prepare(text: string) { this.preparation.queue(text, this.context); }
  cancelPreparation() { this.preparation.clear(); }

  begin(id: string, offsetMs: number) {
    if (this.turn && offsetMs <= this.turn.offsetMs) return false;
    this.invalidate('new_delegation');
    this.turn = { turnId: id, generation: ++this.generation, offsetMs, startedAt: performance.now(), controller: new AbortController() };
    this.handlers.emit({ type: 'turn', turnId: id, generation: this.generation });
    this.handlers.metric({ type: 'delegation', action: 'started' }, id);
    this.deadline = setTimeout(() => {
      this.handlers.record?.({ type: 'control_error', code: 'turn_timeout', turnId: id });
      this.handlers.close();
    }, this.options.turnTimeoutMs ?? 15000);
    this.deadline.unref?.();
    return true;
  }

  observeUserAudio(endMs: number) {
    if (this.turn && endMs > this.turn.offsetMs) this.invalidate('new_speech');
  }

  observeResponse(endMs: number) {
    const turn = this.turn;
    if (!turn || turn.controller.signal.aborted) return;
    turn.observedEndMs = Math.max(turn.observedEndMs ?? 0, endMs);
    if (!turn.delivered || turn.responded || endMs <= (turn.commentaryEndMs ?? turn.offsetMs)) return;
    turn.responded = true;
    // A goodbye is complete only when its audio ends. Keep the total deadline
    // alive if the provider starts speaking but never reports completion.
    if (!turn.endSession) clearTimeout(this.deadline);
    this.handlers.metric({ type: 'latency', stage: 'delegation_to_speech', outcome: 'observed',
      durationMs: performance.now() - turn.startedAt }, turn.turnId);
  }

  key(): VoiceTurnKey | undefined {
    const turn = this.turn;
    return turn && !turn.controller.signal.aborted ? { turnId: turn.turnId, generation: turn.generation } : undefined;
  }

  standby() {
    // A provider pause is not cancellation of application-owned database work.
    if (!this.turn || this.turn.responded && !this.turn.endSession) this.invalidate('standby');
  }

  completeSpeech(endMs: number) {
    const turn = this.turn;
    if (!turn || turn.controller.signal.aborted) return;
    turn.speechEndedMs = Math.max(turn.speechEndedMs ?? 0, endMs);
    if (!turn.endSession || !turn.responded
      || endMs <= (turn.commentaryEndMs ?? turn.offsetMs)) return;
    clearTimeout(this.deadline);
    this.deadline = setTimeout(() => this.handlers.close('ended'), 600).unref();
  }

  unverifiedInput(id: string) {
    if (this.turn?.turnId !== id || this.turn.controller.signal.aborted) return;
    this.handlers.record?.({ type: 'control_error', code: 'missing_transcript', turnId: id });
    void this.resolveResult({ kind: 'unavailable', text: 'Saya belum menangkap pertanyaan lengkapnya. Bisa diulangi?' });
  }

  invalidate(reason: PlaybackStop) {
    clearTimeout(this.deadline);
    if (!this.turn || this.turn.controller.signal.aborted) return;
    this.turn.controller.abort();
    const { turnId, generation } = this.turn;
    this.handlers.emit({ type: 'turn_cancelled', turnId, generation, reason });
  }

  async resolve(input: VoiceTurn) {
    const turn = this.turn;
    if (!turn || turn.turnId !== input.id || turn.controller.signal.aborted || !await this.handlers.authorize()) return;
    if (turn.controller.signal.aborted) return;
    const answer = await this.retrieve(input, turn.controller.signal);
    if (!answer || turn.controller.signal.aborted) return;
    await this.resolveResult(answer);
  }

  private async resolveResult(answer: VoiceResult<Facts> & { context?: Context }) {
    const turn = this.turn;
    if (!turn || turn.controller.signal.aborted || !await this.handlers.authorize() || turn.controller.signal.aborted) return;
    const sideband = this.handlers.sideband();
    if (!sideband) { this.handlers.close(); return; }
    const { turnId, generation, controller: { signal } } = turn;
    const { kind, text, facts, context } = answer;
    const result = { kind, text, facts, ...(answer.endSession ? { endSession: true } : {}) };
    turn.endSession = answer.endSession;
    const ack = await this.commentary.deliver(sideband, turnId, result, signal);
    if (signal.aborted) return;
    if (!ack.accepted) { this.handlers.close(); return; }
    if (!await this.handlers.authorize() || signal.aborted) return;
    if (context !== undefined) { this.context = context; this.preparation.clear(); }
    turn.delivered = true;
    turn.commentaryEndMs = ack.endMs;
    if (turn.observedEndMs !== undefined) this.observeResponse(turn.observedEndMs);
    if (turn.speechEndedMs !== undefined) this.completeSpeech(turn.speechEndedMs);
    if (!answer.endSession) this.handlers.emit({ type: 'result', turnId, generation, result });
  }

  private async retrieve(input: VoiceTurn, signal: AbortSignal): Promise<(VoiceResult<Facts> & { context?: Context }) | undefined> {
    const start = performance.now();
    const timeout = AbortSignal.timeout(this.options.retrievalTimeoutMs ?? 5000);
    const retrievalSignal = AbortSignal.any([timeout, signal]);
    try {
      const result = await untilAborted(this.options.retrieve({ ...this.owner, text: input.text, history: input.history,
        sessionId: this.handlers.sessionId, turnId: input.id,
        context: this.context, prepared: this.preparation.take(input.text, this.context), signal: retrievalSignal,
        observePhase: (metric) => this.handlers.metric(metric, input.id) }), retrievalSignal);
      this.handlers.metric({ type: 'retrieval', outcome: result.kind, durationMs: performance.now() - start }, input.id);
      return result;
    } catch (error) {
      const timedOut = timeout.aborted || (error instanceof Error && error.name === 'TimeoutError');
      this.handlers.metric({ type: 'retrieval', outcome: signal.aborted ? 'discarded' : timedOut ? 'timeout' : 'error',
        durationMs: performance.now() - start }, input.id);
      if (!signal.aborted) return { kind: 'unavailable', text: voiceUnavailableMessage };
    }
  }
}
