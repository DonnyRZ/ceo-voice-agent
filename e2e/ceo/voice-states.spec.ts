import { expect, test, type Page } from '@playwright/test';
import { mockVoiceApp, openVoice, startVoice } from './voice-fixture';
import { emitVoice } from './voice-transport';

const facts = { kind: 'facts', text: 'Atlas sedang dikerjakan.', facts: {
  intent: 'status', entity: { kind: 'project', id: 'atlas', name: 'Atlas', divisionName: 'IT' }, status: 'on_progress', picName: 'Doni' } };
const speechId = '209b81fc-9296-4b4d-a097-116d5161ac46';
async function answer(page: Page) {
  await emitVoice(page, { type: 'turn', turnId: 'lookup', generation: 1 });
  await emitVoice(page, { type: 'result', turnId: 'lookup', generation: 1, result: facts });
  await emitVoice(page, { type: 'speech', speechId, phase: 'started', turnId: 'lookup', generation: 1 });
}
async function preference(page: Page, enabled: boolean) {
  await page.evaluate(async (playVoiceAnswers) => {
    const { user } = await (await fetch('/api/session')).json();
    localStorage.setItem(`ruangkerja:ceo:preferences:${user.id}`, JSON.stringify({ version: 1, playVoiceAnswers }));
    window.dispatchEvent(new Event('ruangkerja:ceo-preferences-changed'));
  }, enabled);
}

test('fakta tersedia tanpa menunggu akhir audio; speech selesai, standby dan closed mempertahankan jawaban', async ({ page }, info) => {
  await mockVoiceApp(page); await openVoice(page); await startVoice(page);
  await answer(page);
  await expect(page.getByText('Menjawab', { exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Menurut timesheet' }).getByText('Atlas', { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath('voice-answering.png'), fullPage: true });
  await emitVoice(page, { type: 'speech', speechId, phase: 'ended' });
  await expect(page.getByText('Mendengarkan', { exact: true })).toBeVisible();
  await emitVoice(page, { type: 'state', state: 'standby' });
  await expect(page.locator('audio')).toHaveJSProperty('muted', false);
  await expect(page.getByText('Standby', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Akhiri sesi', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Jawaban terakhir' }).getByText('Atlas', { exact: true })).toBeVisible();
  await expect(page.getByText('Sesi selesai', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('preferensi suara mematikan output saja dan dapat diaktifkan kembali dalam sesi yang sama', async ({ page }) => {
  const server = await mockVoiceApp(page); await openVoice(page);
  await preference(page, false); await startVoice(page); await answer(page);
  await expect(page.locator('audio')).toHaveJSProperty('muted', true);
  await expect(page.getByText('Mendengarkan', { exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Menurut timesheet' })).toBeVisible();
  await preference(page, true);
  await expect(page.locator('audio')).toHaveJSProperty('muted', false);
  expect(server.sessions).toHaveLength(1);
  expect(server.requests.filter(({ path }) => path.endsWith('/audio'))).toEqual([]);
  await emitVoice(page, { type: 'state', state: 'closed', reason: 'revoked' });
  await expect(page.getByRole('alert')).toHaveText('Akses Voice Agent CEO dicabut.');
  await expect(page.getByRole('region', { name: 'Menurut timesheet' })).toHaveCount(0);
});
