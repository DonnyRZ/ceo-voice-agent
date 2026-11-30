import { readHistory } from './history-sql.js';
import type { CeoRequest } from './request-types.js';
import { ceoFactSchema, type CeoEntity, type CeoFacts, type RetrievalDatabase } from './schema.js';
import { readSnapshot, readTasks, timestamp } from './task-sql.js';
import { readWorkUpdates } from './work-updates.js';
import { readProjectRollups } from './project-rollups.js';

async function latestProject(db: RetrievalDatabase, request: CeoRequest) {
  if (request.asOf) {
    const { rows: [project] } = await db.query<CeoEntity>(`
      SELECT 'project' AS kind, work.id::text, snapshot.title AS name, division.name AS "divisionName"
      FROM public.projects AS work
      JOIN LATERAL public.ceo_work_status_as_of('project', work.id, $2::timestamptz) AS snapshot ON true
      JOIN public.divisions AS division ON division.id = snapshot.division_id
      WHERE ($1::uuid IS NULL OR division.id = $1)
      ORDER BY snapshot.changed_at DESC, work.id LIMIT 1`, [request.division?.id ?? null, request.asOf]);
    return project;
  }
  const { rows: [project] } = await db.query<CeoEntity>(`
    SELECT 'project' AS kind, project.id::text, project.name, division.name AS "divisionName"
    FROM public.projects AS project
    JOIN public.divisions AS division ON division.id = project.division_id
    WHERE ($1::uuid IS NULL OR division.id = $1)
    ORDER BY project.updated_at DESC, project.id
    LIMIT 1`, [request.division?.id ?? null]);
  return project;
}

async function readFactsData(db: RetrievalDatabase, request: CeoRequest): Promise<CeoFacts | undefined> {
  const base = {
    intent: request.intent,
    entity: request.entity ?? (request.division && { kind: 'division' as const, id: request.division.id, name: request.division.name }),
    period: request.period,
    asOf: request.asOf,
    focusUpdatedAt: request.focusUpdatedAt,
    tasks: [],
    history: [],
  };
  if (request.intent === 'summary' && request.entity && request.entity.kind !== 'division') {
    const snapshot = await readSnapshot(db, { ...request, period: undefined });
    if (!snapshot) return;
    base.entity = { ...request.entity, name: snapshot.name, divisionName: snapshot.divisionName };
  }
  if (request.intent === 'updates' || request.intent === 'reason' || request.intent === 'schedule') {
    if (!request.entity || request.entity.kind === 'division') return;
    const snapshot = await readSnapshot(db, { ...request, period: undefined });
    if (!snapshot) return;
    const rows = await readTasks(db, request, 8);
    const activity = await readWorkUpdates(db, request);
    return ceoFactSchema.parse({ ...base, ...rows,
      entity: { ...request.entity, name: snapshot.name, divisionName: snapshot.divisionName },
      status: snapshot.status, updatedAt: timestamp(snapshot.updatedAt), picName: snapshot.picName,
      workUpdates: activity.updates,
      coverage: { tasksTotal: rows.counts.total, tasksReturned: rows.tasks.length, updatesTotal: activity.total,
        updatesReturned: activity.updates.length, complete: activity.total === activity.updates.length
          && rows.counts.total === rows.tasks.length, countsComplete: true },
      // Neither field exists in the work schema. Notes remain evidence, never an inferred cause or deadline.
      missingFields: request.intent === 'reason' ? ['completion_reason'] : request.intent === 'schedule' ? ['target_date'] : [],
    });
  }
  if (request.intent === 'summary') {
    const rows = await readTasks(db, request, 8);
    if (!request.entity || request.entity.kind === 'division') {
      const rollups = await readProjectRollups(db, request);
      return ceoFactSchema.parse({ ...base, ...rows, projects: rollups.projects, statusFilter: request.statuses,
        coverage: { tasksTotal: rows.counts.total, tasksReturned: rows.tasks.length,
          projectsTotal: rollups.total, projectsReturned: rollups.projects.length,
          complete: rows.counts.total === rows.tasks.length && rollups.total === rollups.projects.length, countsComplete: true },
      });
    }
    return ceoFactSchema.parse({ ...base, ...rows, statusFilter: request.statuses });
  }
  if (request.intent === 'history') {
    const history = await readHistory(db, request);
    return history.length ? ceoFactSchema.parse({ ...base, history }) : undefined;
  }
  if (!request.entity && request.latest && request.entityKind === 'task') {
    const { tasks } = await readTasks(db, request, 1);
    const [task] = tasks;
    if (!task) return;
    const entity = { kind: 'task' as const, id: task.id, name: task.title, divisionName: task.divisionName,
      projectId: task.projectId, projectName: task.projectName };
    return ceoFactSchema.parse({ ...base, entity, tasks, status: task.status, updatedAt: task.updatedAt, picName: task.picName });
  }
  if (!request.entity && request.latest && request.entityKind === 'project' && !request.period) {
    const project = await latestProject(db, request);
    if (project) return readFacts(db, { ...request, entity: project });
  }
  if (!request.entity || request.entity.kind === 'division') return;
  if (request.entity.kind === 'task' && !request.asOf) {
    const { tasks } = await readTasks(db, request, 1);
    const [task] = tasks;
    if (!task) return;
    const entity = { kind: 'task' as const, id: task.id, name: task.title, divisionName: task.divisionName,
      projectId: task.projectId, projectName: task.projectName };
    return ceoFactSchema.parse({ ...base, entity, tasks, status: task.status, updatedAt: task.updatedAt, picName: task.picName });
  }

  const snapshot = await readSnapshot(db, request);
  if (!snapshot) return;
  const entity = { ...request.entity, name: snapshot.name, divisionName: snapshot.divisionName };
  const status = { status: snapshot.status, updatedAt: timestamp(snapshot.updatedAt), evidenceId: snapshot.evidenceId ?? undefined };
  if (entity.kind === 'task') {
    const { tasks } = await readTasks(db, { ...request, entity }, 1);
    return ceoFactSchema.parse({ ...base, entity, ...status, picName: snapshot.picName, tasks });
  }
  if (request.intent === 'status' && (request.asOf || request.focusUpdatedAt)) {
    return ceoFactSchema.parse({ ...base, entity, ...status });
  }
  const { tasks, counts } = await readTasks(db, { ...request, entity }, request.intent === 'pic' ? 8 : 5);
  return ceoFactSchema.parse({ ...base, entity, ...status, tasks, counts });
}

export async function readFacts(db: RetrievalDatabase, request: CeoRequest): Promise<CeoFacts | undefined> {
  const facts = await readFactsData(db, request);
  if (!facts) return;
  const evidence: NonNullable<CeoFacts['evidence']> = [];
  if (facts.entity && facts.entity.kind !== 'division') evidence.push({ kind: facts.entity.kind, id: facts.entity.id });
  for (const task of facts.tasks) evidence.push({ kind: 'task', id: task.id, projectId: task.projectId, taskId: task.id });
  for (const project of facts.projects ?? []) evidence.push({ kind: 'project', id: project.id, projectId: project.id });
  for (const event of facts.history) evidence.push({ kind: 'status_event', id: event.id,
    ...(facts.entity?.kind === 'task' ? { taskId: facts.entity.id } : {}) });
  for (const update of facts.workUpdates ?? []) evidence.push({ kind: 'work_update', id: update.id,
    projectId: update.projectId, taskId: update.taskId, workDate: update.workDate });
  const tasksTotal = facts.counts?.total ?? facts.tasks.length;
  return ceoFactSchema.parse({ ...facts, observedAt: new Date().toISOString(), evidence,
    coverage: facts.coverage ?? { tasksTotal, tasksReturned: facts.tasks.length,
      complete: tasksTotal === facts.tasks.length && facts.intent !== 'history', countsComplete: true },
  });
}
