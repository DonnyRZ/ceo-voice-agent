import type { Page } from '@playwright/test';

export const syntheticOffer = 'v=0\r\no=voice-test 0 0 IN IP4 127.0.0.1\r\ns=Ruang Kerja test offer\r\n';
export const syntheticAnswer = 'v=0\r\no=voice-test 1 1 IN IP4 127.0.0.1\r\ns=Ruang Kerja test answer\r\n';

type TransportStatus = {
  microphoneRequests: number;
  tracks: { enabled: boolean; readyState: string }[];
  peers: { state: string; answer: string | undefined }[];
  streams: { url: string; closed: boolean }[];
  remoteTrackEnabled: boolean[]; audiblePlays: number;
};
interface TransportControl {
  allowMicrophone(): void; disconnect(peer?: number): void;
  emit(event: Record<string, unknown>, stream?: number): void;
  localSpeech(): Promise<void>; remoteSpeech(): Promise<void>;
  controlError(): void; controlResume(): void; status(): TransportStatus;
}
declare global { interface Window { rkVoiceTest: TransportControl } }

export async function installVoiceTransport(page: Page, denyMicrophone = false, nativePlayback = false, wav?: string) {
  await page.addInitScript(({ offer, denied, nativePlayback, wav }) => {
    const NativePeer = window.RTCPeerConnection;
    let permissionDenied = denied;
    let microphoneRequests = 0;
    let audiblePlays = 0;
    const tracks: MediaStreamTrack[] = [];
    const peers: SyntheticPeer[] = [];
    const streams: SyntheticEventSource[] = [];
    const microphones: { context: AudioContext; destination: MediaStreamAudioDestinationNode }[] = [];
    const outputs: { context: AudioContext; destination: MediaStreamAudioDestinationNode }[] = [];

    function audioOutput() {
      const context = new AudioContext();
      const destination = context.createMediaStreamDestination();
      outputs.push({ context, destination });
      void context.resume();
      return destination.stream;
    }

    class SyntheticPeer extends EventTarget {
      connectionState = 'new';
      iceConnectionState = 'new';
      remoteDescription?: RTCSessionDescriptionInit;
      onconnectionstatechange?: (event: Event) => void;
      oniceconnectionstatechange?: (event: Event) => void;
      ontrack?: (event: RTCTrackEvent) => void;
      private local?: RTCSessionDescriptionInit;
      private senders: { track: MediaStreamTrack }[] = [];
      private remoteAudio?: MediaStream;
      private real?: RTCPeerConnection;
      private provider?: RTCPeerConnection;
      constructor() {
        super(); peers.push(this);
        if (nativePlayback) {
          this.real = new NativePeer();
          this.real.onicegatheringstatechange = () => this.dispatchEvent(new Event('icegatheringstatechange'));
          this.real.onconnectionstatechange = () => this.changeState(this.real!.connectionState);
          this.real.ontrack = (event) => { this.remoteAudio = event.streams[0]; this.ontrack?.(event); };
        }
      }
      get iceGatheringState() { return this.real?.iceGatheringState ?? 'complete'; }
      get localDescription() { return this.real?.localDescription ?? this.local; }
      async createOffer() { return this.real ? this.real.createOffer() : { type: 'offer' as const, sdp: offer }; }
      async setLocalDescription(description: RTCSessionDescriptionInit) {
        this.local = description;
        if (this.real) await this.real.setLocalDescription(description);
      }
      createDataChannel(label: string) { return this.real?.createDataChannel(label) ?? { close() {}, send() {} }; }
      addTrack(track: MediaStreamTrack, ...media: MediaStream[]) {
        this.senders.push({ track });
        return this.real?.addTrack(track, ...media) ?? { track };
      }
      getSenders() { return this.senders; }
      getStats() { return this.real?.getStats() ?? Promise.resolve(new Map()); }
      changeState(state: string) {
        this.connectionState = state; this.iceConnectionState = state;
        this.onconnectionstatechange?.(new Event('connectionstatechange'));
        this.oniceconnectionstatechange?.(new Event('iceconnectionstatechange'));
      }
      async setRemoteDescription(description: RTCSessionDescriptionInit) {
        this.remoteDescription = description;
        const stream = audioOutput();
        if (this.real) {
          const provider = this.provider = new NativePeer();
          for (const track of stream.getAudioTracks()) provider.addTrack(track, stream);
          await provider.setRemoteDescription(this.real.localDescription!);
          await provider.setLocalDescription(await provider.createAnswer());
          if (provider.iceGatheringState !== 'complete') await new Promise<void>((resolve, reject) => {
            const timer = setTimeout(() => reject(Error('Local provider ICE timeout')), 5000);
            provider.onicegatheringstatechange = () => {
              if (provider.iceGatheringState === 'complete') { clearTimeout(timer); resolve(); }
            };
          });
          await this.real.setRemoteDescription(provider.localDescription!);
        } else {
          this.remoteAudio = stream;
          this.ontrack?.({ streams: [stream], track: stream.getAudioTracks()[0] } as unknown as RTCTrackEvent);
          this.changeState('connected');
        }
      }
      close() {
        this.real?.close(); this.provider?.close();
        this.connectionState = 'closed'; this.iceConnectionState = 'closed';
        this.remoteAudio?.getTracks().forEach((track) => track.stop());
      }
      remoteTrackEnabled() { return this.remoteAudio?.getAudioTracks()[0]?.enabled; }
    }

    class SyntheticEventSource extends EventTarget {
      static CONNECTING = 0; static OPEN = 1; static CLOSED = 2;
      readonly url: string; readyState = SyntheticEventSource.OPEN;
      onmessage?: (event: MessageEvent) => void; onopen?: (event: Event) => void; onerror?: (event: Event) => void;
      constructor(url: string) {
        super(); this.url = new URL(url, window.location.href).href; streams.push(this);
        queueMicrotask(() => this.onopen?.(new Event('open')));
      }
      emit(payload: Record<string, unknown>) { this.onmessage?.(new MessageEvent('message', { data: JSON.stringify(payload) })); }
      close() { this.readyState = SyntheticEventSource.CLOSED; }
    }

    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { configurable: true, value: async () => {
      microphoneRequests++;
      if (permissionDenied) throw new DOMException('Microphone denied by fixture', 'NotAllowedError');
      const context = new AudioContext(); const destination = context.createMediaStreamDestination();
      microphones.push({ context, destination }); tracks.push(...destination.stream.getAudioTracks());
      await context.resume();
      return destination.stream;
    } });
    Object.defineProperty(window, 'RTCPeerConnection', { configurable: true, value: SyntheticPeer });
    Object.defineProperty(window, 'EventSource', { configurable: true, value: SyntheticEventSource });
    if (!nativePlayback) Object.defineProperty(HTMLMediaElement.prototype, 'play', {
      configurable: true, value: async function (this: HTMLMediaElement) {
        Object.defineProperty(this, 'paused', { configurable: true, value: false });
        if (!this.muted) { audiblePlays++; queueMicrotask(() => this.dispatchEvent(new Event('playing'))); }
      },
    });

    window.rkVoiceTest = {
      allowMicrophone: () => { permissionDenied = false; },
      disconnect: (peer = peers.length - 1) => peers[peer]?.changeState('disconnected'),
      emit: (event, stream = streams.length - 1) => streams[stream]?.emit(event),
      controlError: () => streams.at(-1)?.onerror?.(new Event('error')),
      controlResume: () => streams.at(-1)?.onopen?.(new Event('open')),
      async localSpeech() {
        const microphone = microphones.at(-1);
        if (!microphone) throw Error('No microphone');
        await microphone.context.resume();
        const tone = microphone.context.createOscillator();
        tone.connect(microphone.destination); tone.start(); tone.stop(microphone.context.currentTime + 0.3);
      },
      async remoteSpeech() {
        const output = outputs.at(-1);
        if (!output) throw Error('No provider media');
        await output.context.resume();
        const source = output.context.createBufferSource();
        if (wav) {
          const bytes = Uint8Array.from(atob(wav), (value) => value.charCodeAt(0));
          source.buffer = await output.context.decodeAudioData(bytes.buffer);
        } else {
          const buffer = output.context.createBuffer(1, 24000, 24000);
          const channel = buffer.getChannelData(0);
          for (let frame = 0; frame < channel.length; frame++) channel[frame] = 0.3 * Math.sin(2 * Math.PI * frame * 440 / 24000);
          source.buffer = buffer;
        }
        source.connect(output.destination); source.start();
      },
      status: () => ({
        microphoneRequests, audiblePlays,
        tracks: tracks.map(({ enabled, readyState }) => ({ enabled, readyState })),
        peers: peers.map(({ connectionState, remoteDescription }) => ({ state: connectionState, answer: remoteDescription?.sdp })),
        streams: streams.map(({ url, readyState }) => ({ url, closed: readyState === SyntheticEventSource.CLOSED })),
        remoteTrackEnabled: peers.flatMap((peer) => peer.remoteTrackEnabled() ?? []),
      }),
    };
  }, { offer: syntheticOffer, denied: denyMicrophone, nativePlayback, wav });
}
export function readTransport(page: Page) { return page.evaluate(() => window.rkVoiceTest.status()); }
export function emitVoice(page: Page, event: Record<string, unknown>, stream?: number) {
  return page.evaluate(({ event, stream }) => window.rkVoiceTest.emit(event, stream), { event, stream });
}
