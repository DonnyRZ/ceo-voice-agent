import { endOfJakartaDay } from './calendar.js';
import { divisionsIn } from './division-scope.js';
import type { CeoInterpretation } from './interpretation.js';
import { literalSpans, titleText, withoutSubject, workTitleMarker } from './label-evidence.js';
import type { CeoRequest, CeoRetrievalContext, DivisionRef } from './request-types.js';
import type { VoiceTranscriptMessage } from '../voice/transcript.js';

/** Recognize an echo without rewriting the stored title or its original database evidence. */
export function clarificationSubjectEcho(subject: string, draft: CeoRetrievalContext['clarification']) {
  if (!draft?.subject) return false;
  const label = (text: string) => workTitleMarker(text)?.subject ?? text;
  const echo = titleText(subject);
  if (label(echo) === label(draft.subject)) return true;
  return !!draft.subjectUtterance && literalSpans(titleText(draft.subjectUtterance), echo).length > 0
    && label(echo.replace(/[.!?]+$/u, '')) === label(draft.subject.replace(/[.!?]+$/u, ''));
}

/** Keep user-grounded partial task state without treating it as a confirmed database entity. */
export function clarificationContext(value: CeoInterpretation, input: {
  transcript: string; divisions: DivisionRef[]; today: string; context?: CeoRetrievalContext;
  history?: readonly VoiceTranscriptMessage[];
}) {
  const pending = input.context?.pendingRequest;
  const prior: (Partial<CeoRequest> & { subjectUtterance?: string; periodExcerpt?: string }) | undefined = input.context?.clarification ?? pending;
  const { entity: _entity, entityDivisionId: _entityDivisionId, ...draft } = { ...prior };
  if (!input.context?.clarification && pending && value.target === 'named_work' && !value.subject) delete draft.subject;
  const userTexts = [input.transcript, ...(input.history ?? []).filter(({ role }) => role === 'user').map(({ text }) => text).reverse()];
  const subject = value.subject && titleText(value.subject);
  const subjectUtterance = subject && userTexts.find((text) => literalSpans(titleText(text), subject).length);
  if (subject && (subjectUtterance || subject === prior?.subject)) {
    draft.subject = subject;
    if (draft.latest) draft.latest = false;
    if (subjectUtterance) draft.subjectUtterance = subjectUtterance.slice(0, 2400);
    draft.entityKind = value.workKind ?? prior?.entityKind;
  }
  if (value.target === 'latest_work') draft.latest = true;
  if (value.periodExcerpt && (userTexts.some((text) => literalSpans(titleText(text), titleText(value.periodExcerpt!)).length)
    || value.periodExcerpt === prior?.periodExcerpt)) draft.periodExcerpt = value.periodExcerpt;
  const mentioned = userTexts.map((text) => divisionsIn(withoutSubject(text, value.subject), input.divisions))
    .find((rows) => rows.length) ?? [];
  const division = input.divisions.find(({ id }) => id === value.divisionId);
  if (division && (mentioned.length === 1 && mentioned[0].id === division.id
    || !mentioned.length && prior?.division?.id === division.id)) draft.division = division;
  if (value.operation) {
    draft.intent = value.operation === 'updated_at' ? 'status' : value.operation;
    draft.focusUpdatedAt = value.operation === 'updated_at' || undefined;
  }
  if (value.workKind) draft.entityKind = value.workKind;
  if ((!value.from || !value.to || value.from <= value.to) && (value.from || value.to)) {
    draft.period = { from: value.from ?? undefined, to: value.to ?? undefined };
  }
  if (value.asOf && value.asOf <= input.today) draft.asOf = endOfJakartaDay(value.asOf);
  if (value.statuses.length && draft.intent === 'summary') draft.statuses = [...new Set(value.statuses)];
  if (value.summaryDetail && draft.intent === 'summary') draft.summaryDetail = value.summaryDetail;
  if ((value.from || value.to || value.asOf) && value.clarify !== 'period') delete draft.periodExcerpt;
  for (const field of value.clear ?? []) delete draft[field];
  if (value.clear?.some((field) => field === 'period' || field === 'asOf')) delete draft.periodExcerpt;
  return Object.keys(draft).length ? draft : undefined;
}

/** A known field cannot be the missing detail, even if a model emits a contradictory clarification code. */
export function clarificationNeed(requested: NonNullable<CeoInterpretation['clarify']>, draft: CeoRetrievalContext['clarification'], temporalEvidence = false) {
  if (requested === 'period' && temporalEvidence) return requested;
  const known = { operation: !!draft?.intent, division: !!draft?.division, project_or_task: !!draft?.subject || !!draft?.latest };
  if (requested !== 'period' && !known[requested]) return requested;
  for (const field of ['operation', 'project_or_task', 'division'] as const) if (!known[field]) return field;
}
