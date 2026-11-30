import { expect, test } from '@playwright/test';
import { mockVoiceApp, openVoice, startVoice } from './voice-fixture';
import { emitVoice, readTransport } from './voice-transport';

test('rekap terfilter menjelaskan cakupan dan tidak menampilkan nol untuk status yang dikecualikan', async ({ page }) => {
  await mockVoiceApp(page);
  await openVoice(page);
  await startVoice(page);
  const turn = { turnId: 'filtered-summary', generation: 1 };
  await emitVoice(page, { type: 'turn', ...turn });
  await emitVoice(page, { type: 'result', ...turn, result: {
    kind: 'facts', text: 'Ada tujuh tugas selesai sejak awal November.', facts: {
      intent: 'summary', entity: { kind: 'division', id: 'division-source', name: 'IT' },
      period: { from: '2026-11-01' }, statusFilter: ['done'],
      counts: { pending: 0, on_progress: 0, done: 7, total: 7 },
    },
  } });
  const card = page.getByRole('region', { name: 'Menurut timesheet', exact: true });
  await expect(card.getByText('Filter status: Done', { exact: true })).toBeVisible();
  await expect(card.locator('dt')).toHaveText(['Done', 'Jumlah sesuai filter']);
  await expect(card.locator('dd')).toHaveText(['7', '7']);
  await expect(card.getByText('Sejak 2026-11-01', { exact: true })).toBeVisible();
  await expect(card.getByRole('link', { name: 'Lihat sumber', exact: true })).toHaveAttribute('href', '/ceo/divisions/division-source?voiceFrom=2026-11-01');
});

test('jawaban historis mengikat tautan sumber pada cutoff dan periode yang dirujuk', async ({ page }) => {
  await mockVoiceApp(page);
  await openVoice(page);
  await startVoice(page);
  const turn = { turnId: 'historical-source', generation: 1 };
  await emitVoice(page, { type: 'turn', ...turn });
  await emitVoice(page, { type: 'result', ...turn, result: {
    kind: 'facts', text: 'Pada akhir Februari tugas itu masih Pending.', facts: {
      intent: 'status', entity: { kind: 'task', id: 'task-source', name: 'Migrasi server' }, status: 'pending',
      asOf: '2024-02-29T23:59:59+07:00', period: { from: '2024-02-01', to: '2024-02-29' },
    },
  } });
  const card = page.getByRole('region', { name: 'Menurut timesheet', exact: true });
  await expect(card.getByText('Pending', { exact: true })).toBeVisible();
  const href = await card.getByRole('link', { name: 'Lihat sumber', exact: true }).getAttribute('href');
  const url = new URL(href!, 'http://localhost');
  expect(url.searchParams.get('voiceAsOf')).toBe('2024-02-29');
  expect(url.searchParams.get('month')).toBe('2024-02');
  expect(url.searchParams.get('voiceFrom')).toBe('2024-02-01');
  expect(url.searchParams.get('voiceTo')).toBe('2024-02-29');
});

test('update tugas, alasan dan jadwal tetap terbaca dalam satu sesi lalu mikrofon berhenti saat ditutup', async ({ page }, info) => {
  const server = await mockVoiceApp(page);
  await openVoice(page);
  await startVoice(page);
  const base = {
    entity: { kind: 'task', id: 'editing-source', name: 'Editing', divisionName: 'Tim Konten', projectId: 'podcast-source',
      projectName: 'Konten YouTube podcast bersama Direktur Buzzir' },
    status: 'on_progress', picName: 'Rina', observedAt: '2026-11-30T10:00:00Z',
    workUpdates: [{ id: 'update-source', taskId: 'editing-source', taskTitle: 'Editing',
      projectId: 'podcast-source', projectName: 'Konten YouTube podcast bersama Direktur Buzzir',
      divisionId: 'content-source', divisionName: 'Tim Konten', workDate: '2026-11-28',
      description: 'Memperbaiki audio dan menambahkan subtitle sesuai hasil review bersama tim teknis dan nonteknis.',
      authorName: 'Andi', recordedAt: '2026-11-29T10:00:00Z', kind: 'work', statusAtUpdate: 'done' }],
    coverage: { tasksTotal: 1, tasksReturned: 1, updatesTotal: 100, updatesReturned: 1, complete: false, countsComplete: true },
    evidence: [{ kind: 'work_update', id: 'update-source', projectId: 'podcast-source', taskId: 'editing-source', workDate: '2026-11-28' }],
  };
  for (const [index, intent] of ['updates', 'reason', 'schedule'].entries()) {
    const turn = { turnId: intent, generation: index + 1 };
    await emitVoice(page, { type: 'turn', ...turn });
    await emitVoice(page, { type: 'result', ...turn, result: { kind: 'facts', text: 'Catatan terakhir tanggal 28 November.',
      facts: { ...base, intent, missingFields: intent === 'reason' ? ['completion_reason'] : intent === 'schedule' ? ['target_date'] : [] } } });
    const card = page.getByRole('region', { name: 'Menurut timesheet', exact: true });
    await expect(card.getByRole('heading', { name: 'Editing', exact: true })).toBeVisible();
    await expect(card.getByText('On Progress', { exact: true })).toBeVisible();
    if (intent === 'reason') await expect(card.getByText('Alasan belum selesai belum tercatat.', { exact: true })).toBeVisible();
    if (intent === 'schedule') await expect(card.getByText('Target tanggal belum tercatat.', { exact: true })).toBeVisible();
  }
  const card = page.getByRole('region', { name: 'Menurut timesheet', exact: true });
  await card.getByText('Catatan yang dirujuk', { exact: true }).click();
  await expect(card.getByText('Tanggal kegiatan: 28 Nov 2026', { exact: true })).toBeVisible();
  await expect(card.getByText(/^Dicatat oleh Andi pada/)).toBeVisible();
  await expect(card.getByText('Status saat dicatat: Done', { exact: true })).toBeVisible();
  await expect(card.getByText(/Rincian ini sebagian/)).toBeVisible();
  await expect(card.getByRole('link', { name: 'Editing', exact: true })).toHaveAttribute('href', '/ceo/tasks/editing-source');
  await expect(card.locator('.ceo-reference-meta')).toContainText('Rina');
  await page.screenshot({ path: info.outputPath('hierarchy-facts.png'), fullPage: true });
  expect(server.sessions).toHaveLength(1);
  await emitVoice(page, { type: 'state', state: 'closed', reason: 'ended' });
  await expect(page.getByRole('button', { name: /^Mulai (ngobrol|lagi)$/ })).toBeVisible();
  expect(await readTransport(page)).toMatchObject({ tracks: [{ readyState: 'ended' }], peers: [{ state: 'closed' }], streams: [{ closed: true }] });
});
