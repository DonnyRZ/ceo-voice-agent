import { randomUUID } from 'node:crypto';
import type { VoiceHistoryEntry } from './history/entry.js';
import { createVoiceInput } from './input.js';
import { untilAborted, VoiceServiceError, voiceTerminalState } from './lifecycle.js';
import { VoiceTurns } from './turn.js';
import { createSessionEvents } from './session-events.js';
import { createVoiceMediaTrace } from './media-trace.js';
import type { LiveEvent, LiveSideband, VoiceBrowserTelemetry, VoiceCloseReason, VoiceEvent, VoiceMetric, VoiceOwner, VoiceServiceOptions, VoiceState } from './types.js';

type Listener<Facts> = (event: VoiceEvent<Facts>) => void;

export class VoiceSession<Context, Facts, Prepared> {
  readonly id = randomUUID();
  private readonly startedAt = performance.now();
  private readonly input: ReturnType<typeof createVoiceInput<Context, Facts, Prepared>>;
  private readonly lifetime = new AbortController();
  private readonly listeners = new Set<Listener<Facts>>();
  private readonly turns: VoiceTurns<Context, Facts, Prepared>;
  private state: VoiceState = 'connecting';
  private reason?: VoiceCloseReason;
  private providerId?: string;
  private providerClosed = false;
  private opening?: Promise<unknown>;
  private providerClosing?: Promise<void>;
  private sideband?: LiveSideband;
  private duration?: ReturnType<typeof setTimeout>;
  private access?: ReturnType<typeof setTimeout>;
  private historySequence = 0;
  private readonly media;
  private controlDeadline?: ReturnType<typeof setTimeout>;
  private snapshot: VoiceEvent<Facts>[] = [];
  private diagnosticWarnings = new Set<string>();
  private readonly onLiveEvent: (event: LiveEvent) => void;

  constructor(
    readonly owner: VoiceOwner,
    private readonly options: VoiceServiceOptions<Context, Facts, Prepared>,
    private readonly onEnd: (session: VoiceSession<Context, Facts, Prepared>, cleanup: Promise<void>) => void,
  ) {
    const record = options.onHistory && ((entry: VoiceHistoryEntry<Facts>) => this.record(entry));
    const metric = (event: VoiceMetric, turnId: string) => this.metric(event, turnId);
    this.turns = new VoiceTurns(owner, options, {
      sessionId: this.id,
      authorize: () => this.authorize(),
      sideband: () => this.sideband,
      emit: (event) => this.emit(event),
      close: (reason = 'unavailable') => { void this.end(reason); },
      metric, record,
    });
    this.input = createVoiceInput(this.turns, {
      settleMs: options.settleMs, prepareCandidates: !!options.prepare, metric, record,
    });
    this.media = createVoiceMediaTrace<Facts>({ key: () => this.turns.key(), emit: (event) => this.emit(event),
      record: (entry) => this.record(entry), response: (endMs) => this.turns.observeResponse(endMs),
      responseEnded: (endMs) => this.turns.completeSpeech(endMs) });
    this.onLiveEvent = createSessionEvents(this.turns, this.input, {
      closed: () => !!this.reason, state: () => this.state,
      record: (entry) => this.record(entry), changeState: (state) => this.changeState(state),
      usage: (seconds, final) => this.options.onUsage?.({
        id: this.id, providerId: this.providerId, userId: this.owner.userId, seconds, final,
      }),
      providerClosed: (reason) => { this.providerClosed = true; void this.end(reason); },
      fail: () => { void this.end('unavailable'); },
      outputAudio: (frame) => this.media.append(frame), paused: () => this.media.finish('standby'),
    });
  }

  async start(sdp: string) {
    this.record({ type: 'session_attempt', userId: this.owner.userId, playback: 'webrtc' });
    this.duration = setTimeout(() => { void this.end('timeout'); }, this.options.maxDurationMs ?? 120_000).unref();
    const timeout = AbortSignal.timeout(this.options.startupTimeoutMs ?? 10_000);
    const signal = AbortSignal.any([timeout, this.lifetime.signal]);
    try {
      const canCreate = await this.authorize(signal);
      signal.throwIfAborted();
      if (!canCreate) throw new VoiceServiceError('unauthorized');
      // Track the adapter work separately from the caller's abortable wait.
      const creation = Promise.resolve().then(async () => {
        const vocabulary = await this.options.loadVocabulary?.(this.owner, signal);
        signal.throwIfAborted();
        return vocabulary ? this.options.adapter.createSession(sdp, signal, vocabulary) : this.options.adapter.createSession(sdp, signal);
      }).then((connection) => {
        this.providerId = connection.id;
        this.record({ type: 'session_opened', providerId: connection.id });
        return connection;
      });
      this.opening = creation;
      const connection = await untilAborted(creation, signal);
      signal.throwIfAborted();
      const attaching = Promise.resolve().then(() => {
        signal.throwIfAborted();
        return this.options.adapter.attach(connection.id, {
          onEvent: (event) => this.onLiveEvent(event),
          onDisconnect: () => {
            this.record({ type: 'control_error', code: 'sideband_disconnected' });
            void this.end('unavailable');
          },
        }, signal);
      }).then((sideband) => {
        this.sideband = sideband;
      });
      this.opening = attaching;
      await untilAborted(attaching, signal);
      signal.throwIfAborted();
      const canAttach = await this.authorize(signal);
      signal.throwIfAborted();
      if (!canAttach) throw new VoiceServiceError('unauthorized');
      if (this.state === 'connecting') this.changeState('standby');
      this.scheduleAccessCheck();
      this.metric({ type: 'session', action: 'started', durationMs: performance.now() - this.startedAt });
      this.controlDeadline = setTimeout(() => { void this.end('unavailable'); }, 10000).unref();
      return { id: this.id, sdp: connection.sdp };
    } catch (error) {
      if (!this.reason) void this.end(timeout.aborted ? 'timeout' : 'unavailable');
      this.metric({ type: 'session', action: 'failed', reason: this.reason, durationMs: performance.now() - this.startedAt });
      if (error instanceof VoiceServiceError) throw error;
      throw new VoiceServiceError(this.reason === 'revoked' ? 'unauthorized' : 'provider_unavailable');
    }
  }

  subscribe(listener: Listener<Facts>) {
    clearTimeout(this.controlDeadline);
    listener({ type: 'state', state: this.state, reason: this.reason });
    if (!this.reason) {
      for (const event of this.snapshot) listener(event);
      this.listeners.add(listener);
    }
    return () => {
      this.listeners.delete(listener);
      if (!this.reason && !this.listeners.size) {
        this.controlDeadline = setTimeout(() => { void this.end('unavailable'); }, 4000).unref();
      }
    };
  }

  recordBrowserTelemetry(event: VoiceBrowserTelemetry) { return !this.reason && this.media.recordBrowser(event); }

  end(reason: VoiceCloseReason) {
    if (this.reason) return this.providerClosing ?? Promise.resolve();
    this.reason = reason;
    this.lifetime.abort();
    this.input.close();
    clearTimeout(this.duration);
    clearTimeout(this.access);
    clearTimeout(this.controlDeadline);
    this.media.finish('closed');
    this.turns.invalidate(reason);
    this.turns.cancelPreparation();
    this.emit({ type: 'state', state: voiceTerminalState(reason), reason });
    this.listeners.clear();
    const cleanup = this.providerClosing ??= this.finishProvider();
    this.onEnd(this, cleanup);
    this.metric({ type: 'session', action: 'closed', reason, durationMs: performance.now() - this.startedAt });
    return cleanup;
  }

  private async finishProvider() {
    // Late create/attach cleanup holds the per-user session limit until the adapter settles.
    await this.opening?.catch(() => undefined);
    if (!this.providerId || this.providerClosed) return;
    try {
      await this.options.adapter.closeSession(this.providerId, this.sideband, (event) => this.onLiveEvent(event));
    } catch {
      // A provider whose connection is already gone may reject close.
    }
  }

  private async authorize(deadline = this.lifetime.signal) {
    if (this.reason) return false;
    if (!this.options.authorize) return true;
    const timeout = AbortSignal.timeout(this.options.accessTimeoutMs ?? 2_000);
    const signal = AbortSignal.any([deadline, timeout]);
    const permitted = await untilAborted(Promise.resolve().then(() => this.options.authorize!(this.owner)), signal)
      .catch(() => false);
    if (this.reason || deadline.aborted) return false;
    if (!permitted) void this.end('revoked');
    return permitted;
  }

  private scheduleAccessCheck() {
    this.access = setTimeout(() => {
      void this.authorize().then((allowed) => { if (allowed) this.scheduleAccessCheck(); });
    }, this.options.accessCheckMs ?? 5_000).unref();
  }

  private changeState(state: 'active' | 'standby') {
    if (this.state === state) return;
    this.state = state;
    this.emit({ type: 'state', state });
    this.metric({ type: 'state', state });
  }

  private metric(metric: VoiceMetric, turnId?: string) {
    try { this.options.onMetric?.(metric, turnId, this.id); } catch { this.diagnosticError('metric'); }
    this.record({ type: 'metric', turnId, metric });
  }

  private record(entry: VoiceHistoryEntry<Facts>) {
    try { this.options.onHistory?.(this.id, ++this.historySequence, entry); } catch { this.diagnosticError('history'); }
  }

  private diagnosticError(stage: 'history' | 'metric') {
    if (this.diagnosticWarnings.has(stage)) return;
    this.diagnosticWarnings.add(stage);
    try { this.options.onDiagnosticError?.(this.id, stage); } catch { /* Observability must not interrupt a voice session. */ }
  }

  private emit(event: VoiceEvent<Facts>) {
    if (event.type === 'turn') this.snapshot = [event];
    if (event.type === 'result') this.snapshot = [...this.snapshot.filter((v) => v.type !== 'result'), event];
    if (event.type === 'turn_cancelled') this.snapshot = [...this.snapshot.filter((v) => v.type !== 'turn_cancelled'), event];
    if (event.type === 'speech') {
      this.snapshot = this.snapshot.filter((v) => v.type !== 'speech');
      if (event.phase === 'started') this.snapshot.push(event);
    }
    if (event.type === 'speech' || event.type === 'turn_cancelled') this.record(event);
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        this.listeners.delete(listener);
      }
    }
  }
}
