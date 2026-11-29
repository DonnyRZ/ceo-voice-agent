import { randomUUID } from 'node:crypto';
import type { VoiceHistoryEntry } from './history/entry.js';
import { untilAborted } from './lifecycle.js';
import type { LiveSideband, VoiceMetric, VoiceResult } from './types.js';

export class VoiceCommentary<Facts> {
  private pending?: { id: string; complete(ack: { accepted: boolean; endMs?: number }): void };
  constructor(private readonly options: {
    commentaryTimeoutMs?: number;
    metric(metric: VoiceMetric, turnId: string): void;
    record?(entry: VoiceHistoryEntry<Facts>): void;
  }) {}

  observe(id: string, accepted: boolean, endMs?: number) {
    if (this.pending?.id === id) this.pending.complete({ accepted, endMs });
  }

  async deliver(sideband: LiveSideband, turnId: string, result: VoiceResult<Facts>, signal: AbortSignal) {
    const started = performance.now();
    const timeout = AbortSignal.timeout(this.options.commentaryTimeoutMs ?? 2000);
    const id = randomUUID();
    const acknowledgment = new Promise<{ accepted: boolean; endMs?: number }>((complete) => {
      this.pending = { id, complete };
    });
    try {
      const text = [...result.text].length <= 900 ? result.text : 'Rincian hasil ada di layar.';
      sideband.sendCommentary(id, turnId, text);
      this.options.record?.({ type: 'commentary_sent', turnId, commandId: id, text, result });
      const ack = await untilAborted(acknowledgment, AbortSignal.any([timeout, signal]));
      this.options.record?.({ type: 'commentary_ack', turnId, commandId: id, ...ack });
      if (!ack.accepted) this.options.record?.({ type: 'control_error', code: 'commentary_rejected', turnId });
      this.options.metric({ type: 'latency', stage: 'commentary_ack', durationMs: performance.now() - started,
        outcome: ack.accepted ? 'accepted' : 'rejected' }, turnId);
      return ack.accepted ? { accepted: true as const, endMs: ack.endMs } : { accepted: false as const };
    } catch {
      if (!signal.aborted) {
        this.options.record?.({ type: 'control_error', code: timeout.aborted ? 'commentary_timeout' : 'commentary_rejected', turnId });
        this.options.metric({ type: 'latency', stage: 'commentary_ack', durationMs: performance.now() - started,
          outcome: timeout.aborted ? 'timeout' : 'rejected' }, turnId);
      }
      return { accepted: false as const };
    } finally {
      if (this.pending?.id === id) this.pending = undefined;
    }
  }
}
