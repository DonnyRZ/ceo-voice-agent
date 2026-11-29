import { expect, test } from '@playwright/test';
import { microphoneButton, mockVoiceApp, openVoice, sessionsPath, startVoice } from './voice-fixture';
import { emitVoice, readTransport, syntheticOffer } from './voice-transport';

const speechId = 'f9c92942-d5ee-414f-9819-0def48f7302b';
test('satu sesi tetap menerima suara sosial, delegasi, interupsi dan standby tanpa gerbang WAV', async ({ page }) => {
  const server = await mockVoiceApp(page);
  await openVoice(page);
  expect((await readTransport(page)).microphoneRequests).toBe(0);
  expect(server.requests).toEqual([]);
  await startVoice(page);
  expect(server.requests[0]).toEqual({ method: 'POST', path: sessionsPath, data: { sdp: syntheticOffer, playback: 'webrtc' } });
  const player = page.locator('audio');
  await expect(player).toHaveJSProperty('muted', false);
  expect(await player.evaluate((audio: HTMLAudioElement) => audio.srcObject instanceof MediaStream)).toBe(true);
  expect((await readTransport(page)).remoteTrackEnabled).toEqual([true]);
  await emitVoice(page, { type: 'speech', speechId, phase: 'started' });
  await expect(page.getByText('Menjawab', { exact: true })).toBeVisible();
  await emitVoice(page, { type: 'speech', speechId, phase: 'ended' });
  await expect(page.getByText('Mendengarkan', { exact: true })).toBeVisible();
  await emitVoice(page, { type: 'turn', turnId: 'current', generation: 1 });
  await expect(page.getByText('Mencari informasi', { exact: true })).toBeVisible();
  await emitVoice(page, { type: 'result', turnId: 'current', generation: 1, result: { kind: 'facts',
    text: 'Atlas sedang dikerjakan.', facts: { intent: 'status', entity: { kind: 'project', id: 'atlas', name: 'Atlas', divisionName: 'IT' }, status: 'on_progress' } } });
  await expect(page.getByRole('region', { name: 'Menurut timesheet' }).getByText('Atlas', { exact: true })).toBeVisible();
  await page.evaluate(() => window.rkVoiceTest.localSpeech());
  await emitVoice(page, { type: 'turn_cancelled', turnId: 'current', generation: 1, reason: 'new_speech' });
  await expect(player).toHaveJSProperty('muted', false);
  await emitVoice(page, { type: 'turn', turnId: 'next', generation: 2 });
  await emitVoice(page, { type: 'result', turnId: 'current', generation: 1, result: { kind: 'clarify', text: 'Stale result' } });
  await expect(page.getByText('Stale result')).toHaveCount(0);
  await emitVoice(page, { type: 'state', state: 'standby' });
  await expect(player).toHaveJSProperty('muted', false);
  await microphoneButton(page).click();
  expect((await readTransport(page)).tracks[0].enabled).toBe(false);
  await microphoneButton(page, true).click();
  expect((await readTransport(page)).tracks[0].enabled).toBe(true);
  expect(server.requests.filter(({ path }) => path.endsWith('/audio'))).toEqual([]);
  expect(server.sessions).toHaveLength(1);
  await page.getByRole('button', { name: 'Akhiri sesi', exact: true }).click();
  await expect.poll(() => server.closed.slice()).toEqual(server.sessions);
  expect((await readTransport(page)).tracks[0].readyState).toBe('ended');
  expect(server.providerRequests).toEqual([]);
});

test('gangguan SSE singkat pulih pada sesi yang sama; gangguan menetap tidak loading selamanya', async ({ page }) => {
  const server = await mockVoiceApp(page);
  await openVoice(page); await startVoice(page);
  await page.evaluate(() => window.rkVoiceTest.controlError());
  await page.waitForTimeout(400);
  await page.evaluate(() => window.rkVoiceTest.controlResume());
  await expect(page.getByText('Mendengarkan', { exact: true })).toBeVisible();
  expect(server.sessions).toHaveLength(1);
  expect(server.closed).toEqual([]);
  await page.evaluate(() => window.rkVoiceTest.controlError());
  await expect(page.getByRole('alert')).toContainText('terputus', { timeout: 6000 });
  await expect.poll(() => server.closed.slice()).toEqual(server.sessions);
});
test("izin mikrofon ditolak dan percobaan ulang dimulai dari tombol", async ({ page }) => {
  const server = await mockVoiceApp(page, { denyMicrophone: true });
  await openVoice(page);
  const start = page.getByRole("button", { name: /^Mulai (ngobrol|lagi)$/ });
  await start.click();
  await expect(page.getByText("Izin mikrofon ditolak.", { exact: true })).toBeVisible();
  expect(server.requests).toEqual([]);
  expect(await readTransport(page)).toMatchObject({ microphoneRequests: 1, tracks: [], peers: [], streams: [] });

  await page.evaluate(() => window.rkVoiceTest.allowMicrophone());
  await startVoice(page);
  expect((await readTransport(page)).microphoneRequests).toBe(2);
  expect(server.sessions).toHaveLength(1);
  await page.getByRole("button", { name: "Akhiri sesi", exact: true }).click();
  await expect.poll(() => server.closed.slice()).toEqual(server.sessions);
});

test("koneksi putus menutup media dan percobaan ulang mengabaikan event sesi sebelumnya", async ({ page }) => {
  const server = await mockVoiceApp(page);
  await openVoice(page);
  await startVoice(page);
  await page.evaluate(() => window.rkVoiceTest.disconnect());
  await expect(page.getByRole("alert")).toHaveText("Sesi suara terputus. Coba mulai lagi.");
  await expect(page.getByRole("button", { name: /^Mulai (ngobrol|lagi)$/ })).toBeVisible();
  await expect.poll(() => server.closed.slice()).toEqual([server.sessions[0]]);
  expect(await readTransport(page)).toMatchObject({
    tracks: [{ readyState: "ended" }], peers: [{ state: "closed" }], streams: [{ closed: true }],
  });

  await startVoice(page, 2);
  expect(new Set(server.sessions).size).toBe(2);
  await emitVoice(page, { type: "state", state: "closed", reason: "revoked" }, 0);
  await expect(page.getByRole("button", { name: "Akhiri sesi", exact: true })).toBeVisible();
  const current = await readTransport(page);
  expect(current.peers[1].state).toBe("connected");
  expect(current.tracks[1].readyState).toBe("live");

  await page.getByRole("button", { name: "Akhiri sesi", exact: true }).click();
  await expect.poll(() => server.closed.slice()).toEqual(server.sessions);
});

test("penolakan server menutup mikrofon tanpa membuka aliran event", async ({ page }) => {
  const server = await mockVoiceApp(page, { startStatus: 503 });
  await openVoice(page);
  const start = page.getByRole("button", { name: /^Mulai (ngobrol|lagi)$/ });
  await start.click();
  await expect.poll(async () => (await readTransport(page)).tracks.map(({ readyState }) => readyState)).toEqual(["ended"]);
  await expect(start).toBeVisible();
  await expect(page.getByRole("alert")).toHaveText("Voice Agent belum tersedia.");
  expect((await readTransport(page)).streams).toEqual([]);
  expect(server.requests.map(({ method }) => method)).toEqual(["POST"]);
  expect(server.providerRequests).toEqual([]);
});



test('autoplay ditolak dan play menggantung dapat dipulihkan tanpa membuka sesi baru', async ({ page }) => {
  const server = await mockVoiceApp(page); await openVoice(page); await startVoice(page);
  await page.evaluate(() => {
    HTMLMediaElement.prototype.play = async () => { throw new DOMException('blocked', 'NotAllowedError'); };
  });
  await emitVoice(page, { type: 'speech', speechId: '150798cd-ae69-4f43-a190-ec4e40c72283', phase: 'started' });
  await expect(page.getByRole('button', { name: 'Putar audio' })).toBeVisible();
  expect(server.requests.some(({ data }) => (data as { kind?: string })?.kind === 'playback_blocked')).toBe(true);
  await page.evaluate(() => {
    Object.defineProperty(document.querySelector('audio'), 'paused', { configurable: true, value: true });
    HTMLMediaElement.prototype.play = () => new Promise(() => {});
  });
  await page.getByRole('button', { name: 'Putar audio' }).click();
  await emitVoice(page, { type: 'speech', speechId: '150798cd-ae69-4f43-a190-ec4e40c72284', phase: 'started' });
  await expect(page.getByRole('alert')).toHaveText('Audio jawaban belum dapat diputar.', { timeout: 6000 });
  await page.evaluate(() => {
    HTMLMediaElement.prototype.play = async function () {
      Object.defineProperty(this, 'paused', { configurable: true, value: false });
      this.dispatchEvent(new Event('playing'));
    };
  });
  await page.getByRole('button', { name: 'Putar audio' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Putar audio' })).toHaveCount(0);
  expect(server.sessions).toHaveLength(1);
});
