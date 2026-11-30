import { randomUUID } from 'node:crypto';
import { expect, vi } from 'vitest';
import { Pool } from 'pg';
import type { CeoInterpretation, IntentResponseMetadata } from '../modules/ai/retrieval/interpretation.js';
import { createOpenAiIntentInterpreter } from '../modules/ai/retrieval/openai-intent.js';
import { readVoiceConfig } from '../modules/ai/config.js';
import type { CeoFacts } from '../modules/ai/retrieval/schema.js';
import { readVoiceTest } from '../modules/ai/voice/history/report.js';
import type { LiveHandlers, VoiceAdapter, VoiceResult } from '../modules/ai/voice/types.js';
import { prepareAdminFixture } from './admin-fixture.js';
import { deliverLiveResponse } from './voice-media-fixture.js';
import { retrievalDatabase } from '../modules/ai/voice/runtime-database.js';
import { retrieveCeoAnswer } from '../modules/ai/retrieval/index.js';

export function hierarchyDecision(patch: Partial<CeoInterpretation>): CeoInterpretation {
  return { kind: 'lookup', operation: 'status', target: 'named_work', subject: null, workKind: null,
    divisionId: null, from: null, to: null, asOf: null, statuses: [], selectionId: null, clarify: null,
    clear: [], correction: null, divisionExcerpt: null, summaryDetail: null, ...patch };
}

// Only the provider's ASR/interpretation/audio boundary is synthetic. Authentication,
// runtime, cancellation, SQL, RLS and persisted evidence are production implementations.
export async function prepareHierarchyVoice() {
  let live: LiveHandlers;
  let offset = 0;
  let decision = hierarchyDecision({ kind: 'clarify', clarify: 'operation' });
  const liveConfig = process.env.VOICE_HIERARCHY_LIVE === 'true' ? readVoiceConfig() : undefined;
  const actualBudget = liveConfig ? await vi.importActual<typeof import('../modules/ai/budget.js')>('../modules/ai/budget.js') : undefined;
  const liveInterpreter = liveConfig && actualBudget ? createOpenAiIntentInterpreter({
    apiKey: liveConfig.apiKey, model: liveConfig.intentModel, timeoutMs: liveConfig.retrievalTimeoutMs,
    budget: actualBudget.openBudget(0.5, 'tmp/voice-hierarchy-live-budget.json'),
    inputMicrosPerToken: liveConfig.intentInputMicrosPerToken,
    outputMicrosPerToken: liveConfig.intentOutputMicrosPerToken,
  }) : undefined;
  const interpreterInputs: Array<{ transcript: string; context: unknown }> = [];
  const interpreterErrors: Array<{ name: string; code?: string; status?: number }> = [];
  const interpreterObservations: IntentResponseMetadata[] = [];
  const adapter: VoiceAdapter = {
    createSession: vi.fn(async () => ({ id: randomUUID(), sdp: 'hierarchy-test-answer' })),
    async attach(_id, handlers) {
      live = handlers;
      return {
        sendCommentary(eventId, _turnId, text) { deliverLiveResponse(live.onEvent, eventId, text, offset + 1_500); },
        finish: async () => true,
      };
    },
    closeSession: vi.fn(async () => live.onEvent({ type: 'closed', seconds: 20 })),
  };
  const fixture = await prepareAdminFixture({ voiceAudit: { adapter,
    interpret: async (input) => {
      interpreterInputs.push({ transcript: input.transcript, context: input.context });
      if (!liveInterpreter) return decision;
      try {
        return await liveInterpreter({ ...input, observe: (metadata) => {
          interpreterObservations.push(metadata); input.observe?.(metadata);
        } });
      } catch (error) {
        const details = error as { name?: string; code?: string; status?: number };
        interpreterErrors.push({ name: /^[\w-]{1,80}$/.test(details.name ?? '') ? details.name! : 'unknown',
          code: /^[\w-]{1,80}$/.test(details.code ?? '') ? details.code : undefined,
          status: typeof details.status === 'number' ? details.status : undefined });
        throw error;
      }
    },
  } });
  try {
    const ids = await seedHierarchy(fixture);
    const headers = await fixture.login('ceo@ruangkerja.test');
    const origin = await fixture.app.listen({ host: '127.0.0.1', port: 0 });
    const runtime = new Pool({ connectionString: fixture.config.DATABASE_URL });
    const { rows: [owner] } = await fixture.db.query<{ userId: string; sessionKey: string }>(`
      SELECT u.id AS "userId",s.id AS "sessionKey" FROM "user" u JOIN session s ON s."userId"=u.id
      WHERE u.email='ceo@ruangkerja.test' ORDER BY s."createdAt" DESC LIMIT 1`);
    let id = '';
    let index = 0;
    let events: AbortController | undefined;
    async function start() {
      index = 0;
      offset = 0;
      const response = await fixture.app.inject({ method: 'POST', url: '/api/ceo/voice/sessions', headers,
        payload: { sdp: 'v=0\r\ns=hierarchy-test-offer\r\nt=0 0\r\n', playback: 'webrtc' } });
      expect(response.statusCode, response.body).toBe(201);
      id = response.json<{ id: string }>().id;
      events = new AbortController();
      const controller = events;
      const startup = setTimeout(() => controller.abort(new Error('Test SSE connection timed out.')), 5_000);
      const stream = await fetch(`${origin}/api/ceo/voice/sessions/${id}/events`, { headers, signal: events.signal })
        .finally(() => clearTimeout(startup));
      expect(stream.status).toBe(200);
      const reader = stream.body!.getReader();
      void (async () => { try { while (!(await reader.read()).done) { /* Keep the real SSE control channel open. */ } }
        catch { /* Closing a test-owned session cancels its reader. */ } })();
      live.onEvent({ type: 'active' });
      return id;
    }
    async function turn(text: string, patch: Partial<CeoInterpretation>) {
      decision = hierarchyDecision(patch);
      index++;
      offset = index * 10_000;
      const turnId = `hierarchy-${index}`;
      live.onEvent({ type: 'transcript', fragment: {
        eventId: `user-${index}`, role: 'user', text, startMs: offset, endMs: offset + 500,
      } });
      live.onEvent({ type: 'delegation', id: turnId, offsetMs: offset + 1_400 });
      let result: VoiceResult<CeoFacts> | undefined;
      await vi.waitFor(async () => {
        const report = await readVoiceTest(fixture.db, id);
        for (const { entry } of report?.events ?? []) {
          if (entry.type === 'commentary_sent' && entry.turnId === turnId) result = entry.result;
        }
        expect(result, JSON.stringify(report?.events.slice(-3))).toBeDefined();
      }, liveInterpreter ? 10_000 : 5_000);
      return result!;
    }
    async function stop() {
      await fixture.app.inject({ method: 'DELETE', url: `/api/ceo/voice/sessions/${id}`, headers });
      events?.abort();
    }
    const probe = (transcript: string, value: CeoInterpretation) => retrieveCeoAnswer({
      db: retrievalDatabase(runtime, owner, new AbortController().signal), transcript, interpret: async () => value,
    });
    return { ...fixture, ...ids, headers, adapter, interpreterInputs, interpreterErrors, interpreterObservations, start, turn, stop, probe,
      async close() { events?.abort(); await runtime.end(); await fixture.close(); },
      sessionId: () => id, report: () => readVoiceTest(fixture.db, id) };
  } catch (error) { await fixture.close(); throw error; }
}

export async function seedHierarchy(fixture: Awaited<ReturnType<typeof prepareAdminFixture>>) {
  const divisionId = randomUUID(), podcastId = randomUUID(), mediaId = randomUUID();
  const rinaId = randomUUID(), authorId = randomUUID();
  const prepId = randomUUID(), recordingId = randomUUID(), editingId = randomUUID(), publicationId = randomUUID();
  const dashboardId = randomUUID();
  await fixture.db.query('INSERT INTO divisions(id,name) VALUES($1,$2)', [divisionId, 'Konten']);
  for (const [id, name] of [[rinaId, 'Rina'], [authorId, 'Budi']]) {
    await fixture.db.query('INSERT INTO "user"(id,name,email,"emailVerified") VALUES($1,$2,$3,true)',
      [id, name, `${id}@ruangkerja.test`]);
    await fixture.db.query('INSERT INTO members(id,division_id,name) VALUES($1,$2,$3)', [id, divisionId, name]);
    await fixture.db.query("INSERT INTO account_access(user_id,role,division_id) VALUES($1,'member',$2)", [id, divisionId]);
  }
  for (const [id, name] of [[podcastId, 'Podcast Direktur Buzzir'], [mediaId, 'Media Mantap']]) {
    await fixture.db.query('INSERT INTO projects(id,division_id,name) VALUES($1,$2,$3)', [id, divisionId, name]);
  }
  for (const [id, title, status] of [[prepId, 'Persiapan', 'done'], [recordingId, 'Rekaman', 'done'],
    [editingId, 'Editing', 'on_progress'], [publicationId, 'Publikasi', 'pending']]) {
    await fixture.db.query(`INSERT INTO tasks(id,division_id,project_id,pic_id,title,status,date)
      VALUES($1,$2,$3,$4,$5,$6,'2026-11-28')`, [id, divisionId, podcastId, rinaId, title, status]);
  }
  await fixture.db.query(`INSERT INTO tasks(id,division_id,project_id,pic_id,title,status,date)
    SELECT CASE WHEN n=63 THEN $4::uuid ELSE gen_random_uuid() END,$1,$2,$3,
      CASE WHEN n=63 THEN 'Dashboard utama' WHEN n=2 THEN 'Editing' ELSE 'Tugas Media '||n END,
      CASE WHEN n<=62 THEN 'done' WHEN n<=90 THEN 'on_progress' ELSE 'pending' END::work_status,
      '2026-11-28'::date FROM generate_series(1,100) n`, [divisionId, mediaId, rinaId, dashboardId]);
  for (const [date, description] of [['2026-11-26', 'Membuat potongan awal video'],
    ['2026-11-27', 'Review bersama tim'], ['2026-11-28', 'Memperbaiki audio dan menambahkan subtitle']]) {
    await fixture.db.query(`INSERT INTO task_updates(division_id,task_id,date,description,status,author_id,author_name,created_at)
      VALUES($1,$2,$3,$4,'on_progress',$5,'Budi',$3::date + time '15:00')`,
    [divisionId, editingId, date, description, authorId]);
  }
  await fixture.db.query(`INSERT INTO task_updates(division_id,task_id,date,description,status,author_id,author_name)
    VALUES($1,$2,'2026-11-28','Merapikan navigasi dan kartu ringkasan mobile','on_progress',$3,'Rina')`,
  [divisionId, dashboardId, rinaId]);
  return { divisionId, podcastId, mediaId, rinaId, authorId, prepId, recordingId, editingId, publicationId, dashboardId };
}
