import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { listVoiceTests } from '../modules/ai/voice/history/report.js';
import { prepareHierarchyVoice } from './voice-hierarchy-fixture.js';
import { hierarchyDecision } from './voice-hierarchy-fixture.js';

vi.mock('../modules/ai/budget.js', async (original) => ({
  ...await original<typeof import('../modules/ai/budget.js')>(), openBudget: () => ({ reserve: () => () => {} }),
}));

describe('Hierarki Timesheet melalui API dan satu sesi VoiceRuntime dengan PostgreSQL nyata', () => {
  let f: Awaited<ReturnType<typeof prepareHierarchyVoice>>;
  const live = process.env.VOICE_HIERARCHY_LIVE === 'true';
  beforeAll(async () => {
    vi.stubEnv('AI_VOICE_ENABLED', 'true');
    vi.stubEnv('AI_VOICE_TEST_HISTORY_ENABLED', 'true');
    vi.stubEnv('AI_EMBEDDINGS_ENABLED', 'false');
    if (!live) {
      vi.stubEnv('OPENAI_API_KEY', 'unused-hierarchy-key');
      vi.stubEnv('OPENAI_VOICE_MODEL', 'synthetic-hierarchy-voice');
      vi.stubEnv('OPENAI_INTENT_MODEL', 'synthetic-hierarchy-intent');
    }
    f = await prepareHierarchyVoice();
  }, 30_000);
  afterAll(async () => { await f?.close(); vi.unstubAllEnvs(); }, 15_000);
  afterEach(async () => { await f?.stop(); });

  it('membaca proyek → tugas → catatan harian, berpindah dan kembali topik, lalu menutup sesi', async () => {
    const sessionId = await f.start();
    const initial = await f.turn('Halo, saya mau lihat perkembangan pekerjaan tim Konten.', {
      operation: 'summary', target: 'division_or_company', divisionId: f.divisionId, divisionExcerpt: 'Konten',
    });
    expect(initial.kind, JSON.stringify({ text: initial.text, errors: f.interpreterErrors,
      observations: f.interpreterObservations })).toBe('facts');
    expect(initial.facts?.projects).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: f.podcastId, counts: { total: 4, done: 2, on_progress: 1, pending: 1 } }),
      expect.objectContaining({ id: f.mediaId, counts: { total: 100, done: 62, on_progress: 28, pending: 10 } }),
    ]));
    const overview = await f.turn('Halo, bagaimana perkembangan proyek Podcast Direktur Buzzir?', {
      subject: 'Podcast Direktur Buzzir', workKind: 'project',
    });
    if (overview.kind === 'unavailable' && !live) await f.probe('Halo, bagaimana perkembangan proyek Podcast Direktur Buzzir?',
      hierarchyDecision({ subject: 'Podcast Direktur Buzzir', workKind: 'project' }));
    expect(overview.kind, JSON.stringify({ text: overview.text, errors: f.interpreterErrors,
      observations: f.interpreterObservations })).toBe('facts');
    expect(overview.facts).toMatchObject({ entity: { id: f.podcastId, kind: 'project' },
      counts: { total: 4, done: 2, on_progress: 1, pending: 1 } });

    const reason = await f.turn('Kenapa tugas Editing di proyek Podcast Direktur Buzzir belum selesai?', {
      subject: 'Editing', workKind: 'task', operation: 'reason', parentProjectId: f.podcastId,
    });
    expect(reason.facts).toMatchObject({ entity: { id: f.editingId, projectId: f.podcastId },
      status: 'on_progress', missingFields: ['completion_reason'] });
    expect(reason.facts?.workUpdates?.at(-1)).toMatchObject({ workDate: '2026-11-28', authorName: 'Budi' });

    const timeline = await f.turn('Beberapa hari terakhir tugas itu mengerjakan apa?', {
      target: 'previous_work', operation: 'updates',
    });
    expect(timeline.facts?.workUpdates?.map((update) => update.workDate)).toEqual(['2026-11-26', '2026-11-27', '2026-11-28']);
    expect(timeline.facts?.workUpdates?.every((update) => update.taskId === f.editingId)).toBe(true);

    const completion = await f.turn('Berarti tugas itu sudah selesai?', { target: 'previous_work', operation: 'status' });
    expect(completion.facts?.status).toBe('on_progress');

    const pic = await f.turn('Siapa PIC tugas itu?', { target: 'previous_work', operation: 'pic' });
    expect(pic.facts?.picName).toBe('Rina');
    expect(pic.facts?.entity?.id).toBe(f.editingId);

    const deadline = await f.turn('Terus tugas Publikasi di proyek Podcast Direktur Buzzir kapan?', {
      subject: 'Publikasi', workKind: 'task', operation: 'schedule', parentProjectId: f.podcastId,
    });
    expect(deadline.facts).toMatchObject({ entity: { id: f.publicationId }, status: 'pending', missingFields: ['target_date'] });

    const largeProject = await f.turn('Kalau proyek Media Mantap bagaimana?', {
      subject: 'Media Mantap', workKind: 'project', operation: 'summary', summaryDetail: 'breakdown',
    });
    expect(largeProject.facts).toMatchObject({ entity: { id: f.mediaId },
      counts: { total: 100, done: 62, on_progress: 28, pending: 10 },
      coverage: { countsComplete: true, complete: false } });
    expect(largeProject.facts?.tasks.length).toBeLessThan(100);

    const dashboard = await f.turn('Tugas Dashboard utama di proyek Media Mantap terakhir mengerjakan apa?', {
      subject: 'Dashboard utama', workKind: 'task', operation: 'updates', parentProjectId: f.mediaId,
    });
    expect(dashboard.facts).toMatchObject({ entity: { id: f.dashboardId, projectId: f.mediaId }, status: 'on_progress' });
    expect(dashboard.facts?.workUpdates?.[0]).toMatchObject({ workDate: '2026-11-28', description: 'Merapikan navigasi dan kartu ringkasan mobile' });

    const recalled = await f.turn('Kembali ke proyek Podcast Direktur Buzzir, bagaimana ringkasannya?', {
      target: 'recalled_work', operation: 'summary', selectionId: f.podcastId, summaryDetail: 'breakdown',
    });
    expect(recalled.facts).toMatchObject({ entity: { id: f.podcastId }, counts: { total: 4, done: 2 } });
    expect(recalled.facts?.tasks.map((task) => task.id)).toEqual(expect.arrayContaining([f.prepId, f.recordingId, f.editingId, f.publicationId]));
    expect(recalled.facts?.evidence?.some((source) => source.id === f.podcastId)).toBe(true);

    const closing = await f.turn('Oke, cukup. Tutup sesi.', {
      kind: 'end_session', operation: null, target: null,
    });
    expect(closing.endSession).toBe(true);
    await vi.waitFor(async () => {
      expect(await listVoiceTests(f.db, 10)).toContainEqual(expect.objectContaining({ sessionId, closedBecause: 'ended' }));
    }, 4_000);
    expect(f.adapter.createSession).toHaveBeenCalledTimes(1);
    expect(f.adapter.closeSession).toHaveBeenCalledTimes(1);
    const report = await f.report();
    expect(report?.events.filter(({ entry }) => entry.type === 'turn_input')).toHaveLength(11);
    expect(report?.hasSequenceGaps).toBe(false);
    const { rows: [counts] } = await f.db.query(`SELECT (SELECT count(*)::int FROM tasks WHERE project_id=$1) AS tasks,
      (SELECT count(*)::int FROM task_updates WHERE task_id=$2) AS updates`, [f.mediaId, f.editingId]);
    expect(counts).toEqual({ tasks: 100, updates: 3 });
  }, 120_000);

  it.skipIf(live)('meringkas divisi berdasarkan proyek lengkap meskipun satu proyek memiliki seratus tugas', async () => {
    await f.start();
    const division = await f.turn('Bagaimana perkembangan tim Konten?', {
      operation: 'summary', target: 'division_or_company', divisionId: f.divisionId, divisionExcerpt: 'Konten',
    });
    expect(division.kind, division.text).toBe('facts');
    expect(division.facts?.counts).toEqual({ total: 104, done: 64, on_progress: 29, pending: 11 });
    expect(division.facts?.projects).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: f.podcastId, counts: { total: 4, done: 2, on_progress: 1, pending: 1 } }),
      expect.objectContaining({ id: f.mediaId, counts: { total: 100, done: 62, on_progress: 28, pending: 10 } }),
    ]));
    expect(division.facts?.coverage).toMatchObject({ projectsTotal: 2, projectsReturned: 2, countsComplete: true });
    const emptyId = randomUUID();
    await f.db.query("INSERT INTO projects(id,division_id,name) VALUES($1,$2,'Proyek Belum Ada Tugas')", [emptyId, f.divisionId]);
    const withEmpty = await f.turn('Ringkas lagi divisi yang sama.', { target: 'previous_work', operation: 'summary' });
    expect(withEmpty.facts?.projects).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: emptyId, counts: { total: 0, done: 0, on_progress: 0, pending: 0 } }),
    ]));
    const period = await f.turn('Khusus kegiatan tanggal 26 November 2026.', {
      target: 'previous_work', operation: 'summary', from: '2026-11-26', to: '2026-11-26',
    });
    expect(period.facts?.counts).toEqual({ total: 1, done: 0, on_progress: 1, pending: 0 });
    expect(period.facts?.projects?.map((project) => project.id)).toEqual([f.podcastId]);
    await f.stop();
  }, 30_000);
});
