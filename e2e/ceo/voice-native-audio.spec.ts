import { expect, test, type Locator, type Page } from "@playwright/test";
import { fixtureVoiceSampleRate, mockVoiceApp, openVoice, startVoice, fixtureWav } from "./voice-fixture";
import { emitVoice, readTransport } from "./voice-transport";

const frequencies = [440, 660, 880];

test.use({
  launchOptions: {
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
    ignoreDefaultArgs: ["--mute-audio"],
    args: ["--auto-accept-this-tab-capture"],
  },
});

function toneWave(tones = frequencies, segmentMs = 320) {
  const sampleRate = fixtureVoiceSampleRate;
  const segmentFrames = sampleRate * segmentMs / 1000;
  const frameCount = segmentFrames * tones.length;
  const pcm = Buffer.alloc(frameCount * 2);
  for (let frame = 0; frame < frameCount; frame++) {
    const frequency = tones[Math.floor(frame / segmentFrames)];
    pcm.writeInt16LE(Math.round(12_000 * Math.sin(2 * Math.PI * frame * frequency / sampleRate)), 2 * frame);
  }
  return fixtureWav(pcm);
}

type CapturableAudio = HTMLAudioElement & { captureStream(): MediaStream };

async function monitorAudio(page: Page, tones = frequencies) {
  const captureTab = process.env.E2E_CEO_AUDIO_TAB === "true";
  return page.evaluate(async ({ frequencies, captureTab }) => {
    const player = document.querySelector<CapturableAudio>("audio");
    if (!player) throw new Error("Audio player unavailable");
    const context = new AudioContext();
    const stream = captureTab
      ? await navigator.mediaDevices.getDisplayMedia({
        video: true, audio: { suppressLocalAudioPlayback: false }, preferCurrentTab: true,
        selfBrowserSurface: "include", systemAudio: "exclude", monitorTypeSurfaces: "exclude",
      } as DisplayMediaStreamOptions)
      : player.captureStream();
    if (captureTab && stream.getVideoTracks()[0]?.getSettings().displaySurface !== "browser") {
      throw new Error("Expected tab capture");
    }
    await context.resume();
    const analyzer = context.createAnalyser();
    analyzer.fftSize = 2048;
    const samples = new Float32Array(analyzer.fftSize);
    const output: number[] = [];
    player.addEventListener("loadedmetadata", () => Object.assign(player, { testDuration: player.duration }), { once: true });
    player.addEventListener("ended", () => Object.assign(player, { testEnded: true }), { once: true });
    const listener = () => {
      if (stream.getAudioTracks().length) context.createMediaStreamSource(stream).connect(analyzer);
    };
    if (stream.getAudioTracks().length) listener();
    else stream.addEventListener("addtrack", listener, { once: true });
    const timer = window.setInterval(() => {
      analyzer.getFloatTimeDomainData(samples);
      const power = samples.reduce((sum, sample) => sum + sample ** 2, 0);
      if (power / samples.length < 0.008) return;
      for (const frequency of frequencies) {
        let cosine = 0;
        let sine = 0;
        for (let index = 0; index < samples.length; index++) {
          const phase = 2 * Math.PI * index * frequency / context.sampleRate;
          cosine += samples[index] * Math.cos(phase);
          sine += samples[index] * Math.sin(phase);
        }
        if (2 * (cosine ** 2 + sine ** 2) / (power * samples.length) > 0.8 && output.at(-1) !== frequency) {
          output.push(frequency);
        }
      }
    }, 12);
    Object.assign(player, { testCaptures: output, finishTestCapture: async () => {
      window.clearInterval(timer);
      stream.getTracks().forEach((track) => track.stop());
      await context.close();
    } });
  }, { frequencies: tones, captureTab });
}

function finishCapture(player: Locator) {
  return player.evaluate((element: HTMLAudioElement & { finishTestCapture(): Promise<void> }) => element.finishTestCapture());
}

test('sapaan native dan balasan delegasi diterima melalui RTP dalam sesi yang sama', async ({ page }) => {
  const server = await mockVoiceApp(page, { nativePlaybackWav: toneWave() });
  await openVoice(page); await startVoice(page);
  const player = page.locator('audio');
  await expect(player).toHaveJSProperty('paused', false);
  await monitorAudio(page);
  try {
    for (let index = 0; index < 2; index++) {
      if (index) {
        await emitVoice(page, { type: 'turn', turnId: 'lookup', generation: 1 });
        await emitVoice(page, { type: 'result', turnId: 'lookup', generation: 1, result: { kind: 'clarify', text: 'Proyek mana yang dimaksud?' } });
      }
      const speechId = `5a10c304-ef4f-46b9-8000-00000000000${index}`;
      await emitVoice(page, { type: 'speech', speechId, phase: 'started' });
      await page.evaluate(() => window.rkVoiceTest.remoteSpeech());
      await expect(player).toHaveJSProperty('testCaptures', [...frequencies, ...(index ? frequencies : [])]);
      await expect.poll(() => server.requests.some(({ data }) => (data as { kind?: string; speechId?: string })?.kind === 'playback_started'
        && (data as { speechId?: string }).speechId === speechId)).toBe(true);
      await emitVoice(page, { type: 'speech', speechId, phase: 'ended' });
      await expect(page.getByText('Mendengarkan', { exact: true })).toBeVisible();
    }
    expect((await readTransport(page)).remoteTrackEnabled).toEqual([true]);
    expect(server.sessions).toHaveLength(1);
    expect(server.requests.filter(({ path }) => path.endsWith('/audio'))).toEqual([]);
    expect(server.providerRequests).toEqual([]);
  } finally { await finishCapture(player); }
});

test('jawaban panjang tidak dipotong gerbang teks, batas WAV, standby atau noise mikrofon lokal', async ({ page }) => {
  const tones = [420, 520, 620, 720, 820, 920];
  await mockVoiceApp(page, { nativePlaybackWav: toneWave(tones, 1500) });
  await openVoice(page); await startVoice(page); await monitorAudio(page, tones);
  const player = page.locator('audio');
  const speechId = '122bcdfb-76bc-417f-8f78-000000000001';
  try {
    await emitVoice(page, { type: 'speech', speechId, phase: 'started' });
    await page.evaluate(() => window.rkVoiceTest.remoteSpeech());
    await expect(player).toHaveJSProperty('testCaptures', [tones[0]]);
    await page.evaluate(() => window.rkVoiceTest.localSpeech());
    await emitVoice(page, { type: 'state', state: 'standby' });
    await expect(player).toHaveJSProperty('muted', false);
    await expect(player).toHaveJSProperty('testCaptures', tones, { timeout: 15000 });
    await expect(player).toHaveJSProperty('paused', false);
    expect(await player.evaluate((audio: HTMLAudioElement) => audio.srcObject instanceof MediaStream)).toBe(true);
  } finally { await finishCapture(player); }
});
