import { afterEach, describe, expect, it, vi } from 'vitest';
import { newAttempt } from './voice-attempt';
import { measureVoicePlayback, playVoiceAudio } from './voice-playback';
import { reportVoiceTelemetry } from './voice-transport';

vi.mock('./voice-transport', () => ({
  reportVoiceTelemetry: vi.fn(), closeVoiceSession: vi.fn(), stopStream: vi.fn(), holdAudio: vi.fn(),
}));
afterEach(() => { vi.clearAllMocks(); vi.unstubAllGlobals(); });

function fixture(enabled = () => true) {
  const audio = { muted: true, paused: false, play: vi.fn(async () => undefined), pause: vi.fn() } as unknown as HTMLAudioElement;
  const attempt = newAttempt(audio, enabled);
  attempt.id = 'session';
  attempt.stage = 'active';
  attempt.remoteStream = {} as MediaStream;
  return { attempt, audio };
}

describe('native WebRTC playback', () => {
  it('plays the native media stream without a delegated turn or an audio download', async () => {
    const { attempt, audio } = fixture();
    expect(attempt.turn).toBeNull();
    expect(await playVoiceAudio(attempt)).toBe('playing');
    expect(audio.muted).toBe(false);
    expect(audio.play).toHaveBeenCalledOnce();
    expect(reportVoiceTelemetry).toHaveBeenCalledWith('session', { kind: 'media_ready' });
  });

  it('honors the account preference while retaining a usable native stream', async () => {
    let enabled = false;
    const { attempt, audio } = fixture(() => enabled);
    expect(await playVoiceAudio(attempt)).toBe('disabled');
    expect(audio.play).not.toHaveBeenCalled();
    expect(audio.muted).toBe(true);
    enabled = true;
    expect(await playVoiceAudio(attempt)).toBe('playing');
    expect(audio.muted).toBe(false);
    expect(attempt.remoteStream).not.toBeNull();
  });

  it('reports autoplay denial and permits a subsequent user-gesture retry', async () => {
    const { attempt, audio } = fixture();
    vi.mocked(audio.play).mockRejectedValueOnce(new DOMException('Blocked', 'NotAllowedError'));
    expect(await playVoiceAudio(attempt)).toBe('blocked');
    expect(reportVoiceTelemetry).toHaveBeenCalledWith('session', { kind: 'playback_blocked', detail: 'NotAllowedError' });
    expect(await playVoiceAudio(attempt)).toBe('playing');
  });

  it('does not unmute a pending play after the preference is disabled', async () => {
    let enabled = true;
    let done!: () => void;
    const { attempt, audio } = fixture(() => enabled);
    vi.mocked(audio.play).mockReturnValueOnce(new Promise<void>((resolve) => { done = resolve; }));
    const pending = playVoiceAudio(attempt);
    enabled = false;
    done();
    await pending;
    expect(audio.muted).toBe(true);
    expect(reportVoiceTelemetry).not.toHaveBeenCalledWith('session', { kind: 'media_ready' });
  });

  it('does not convert an ended attempt into a successful playback', async () => {
    let done!: () => void;
    const { attempt, audio } = fixture();
    vi.mocked(audio.play).mockReturnValueOnce(new Promise<void>((resolve) => { done = resolve; }));
    const pending = playVoiceAudio(attempt);
    attempt.signal.abort();
    done();
    await pending;
    expect(audio.muted).toBe(true);
    expect(reportVoiceTelemetry).not.toHaveBeenCalled();
  });

  it('reports actual received-audio stats separately from element readiness', async () => {
    vi.stubGlobal('window', { setTimeout, clearTimeout });
    const { attempt } = fixture();
    attempt.peer = { getStats: async () => new Map([['audio', {
      type: 'inbound-rtp', kind: 'audio', audioLevel: 0.2, totalAudioEnergy: 2,
    }]]) } as unknown as RTCPeerConnection;
    attempt.speech = { id: 'speech', startedAt: performance.now(), measured: false };
    await playVoiceAudio(attempt);
    measureVoicePlayback(attempt);
    await vi.waitFor(() => expect(reportVoiceTelemetry).toHaveBeenCalledWith('session', expect.objectContaining({
      kind: 'playback_started', speechId: 'speech', receivedAudio: true,
    })));
    expect(attempt.speech.measured).toBe(true);
  });
});


it('does not mute a replacement track when an older play promise finishes', async () => {
  let done!: () => void;
  const audio = { muted: false, play: vi.fn(() => new Promise<void>((resolve) => { done = resolve; })) } as unknown as HTMLAudioElement;
  const attempt = newAttempt(audio);
  attempt.remoteStream = {} as MediaStream;
  const pending = playVoiceAudio(attempt);
  attempt.playGeneration++;
  done(); await pending;
  expect(audio.muted).toBe(false);
});
