import { expect, test } from '@playwright/test';
import { mockVoiceApp, openVoice, startVoice, sessionsPath } from '../e2e/ceo/voice-fixture';
import { emitVoice } from '../e2e/ceo/voice-transport';
import { capture } from './capture';

test('voice__connecting', async ({ page }, info) => {
  await mockVoiceApp(page);
  await page.route((url) => url.pathname === sessionsPath, () => undefined);
  await openVoice(page);
  await page.getByRole('button', { name: 'Mulai ngobrol', exact: true }).click();
  await expect(page.getByText('Menghubungkan', { exact: true })).toBeVisible();
  await capture(page, info, 'voice__connecting');
});

for (const state of ['blocked', 'failed', 'revoked', 'timeout']) test(`voice__${state}`, async ({ page }, info) => {
  await mockVoiceApp(page); await openVoice(page); await startVoice(page);
  if (state === 'revoked' || state === 'timeout') {
    await emitVoice(page, { type: 'state', state: 'closed', reason: state });
    await expect(page.getByRole('alert')).toBeVisible();
  } else {
    await page.evaluate((blocked) => {
      HTMLMediaElement.prototype.play = async () => { throw new DOMException('Playback unavailable', blocked ? 'NotAllowedError' : 'NotSupportedError'); };
    }, state === 'blocked');
    await emitVoice(page, { type: 'speech', speechId: 'fdbdc493-7122-41af-b0fa-617954768dbc', phase: 'started' });
    await expect(page.getByRole('button', { name: 'Putar audio' })).toBeVisible();
    if (state === 'failed') await expect(page.getByRole('alert')).toBeVisible();
  }
  await capture(page, info, `voice__${state}`);
});
