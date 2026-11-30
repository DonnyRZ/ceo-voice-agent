import type { FastifyBaseLogger } from 'fastify';
import type { CeoRetrievalOutcome } from './retrieval/index.js';
import type { CeoRequest } from './retrieval/request-types.js';

function requestScope(request?: CeoRequest) {
  if (!request) return undefined;
  return {
    intent: request.intent, entity: request.entity, divisionId: request.division?.id,
    period: request.period, asOf: request.asOf, statuses: request.statuses,
    latest: request.latest, subject: request.subject,
    ...('parentProjectId' in request ? { parentProjectId: request.parentProjectId } : {}),
  };
}

/** Correlates the question, resolved read scope and returned evidence without session credentials. */
export async function traceCeoDelegation(
  log: Pick<FastifyBaseLogger, 'info' | 'warn'>,
  input: { sessionId?: string; turnId?: string; text: string; signal: AbortSignal },
  retrieve: () => Promise<CeoRetrievalOutcome>,
) {
  const started = performance.now();
  const correlation = { sessionId: input.sessionId, turnId: input.turnId };
  try {
    const result = await retrieve();
    input.signal.throwIfAborted();
    const facts = result.facts;
    log.info({
      ...correlation, question: input.text.slice(0, 2400), outcome: result.kind,
      request: requestScope(result.context.pendingRequest ?? result.context.request),
      ...(facts ? {
        sourceEntity: facts.entity, counts: facts.counts, status: facts.status,
        picName: facts.picName, updatedAt: facts.updatedAt, asOf: facts.asOf,
        ...Object.fromEntries(['evidence', 'coverage', 'observedAt', 'missingFields']
          .filter((key) => key in facts).map((key) => [key, facts[key as keyof typeof facts]])),
      } : {}),
      durationMs: performance.now() - started,
    }, 'Hasil delegasi timesheet CEO');
    return result;
  } catch (error) {
    const timeout = input.signal.reason instanceof Error && input.signal.reason.name === 'TimeoutError';
    log.warn({ ...correlation, question: input.text.slice(0, 2400),
      outcome: input.signal.aborted ? timeout ? 'timeout' : 'discarded' : 'error',
      durationMs: performance.now() - started,
      errorCode: error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
        && /^[A-Z0-9]{5}$/u.test(error.code) ? error.code : undefined,
    }, 'Delegasi timesheet CEO tidak selesai');
    throw error;
  }
}
