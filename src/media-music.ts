import type { MusicPort } from './music.ts';

type AudioGraphContext = Pick<AudioContext,
  'createMediaElementSource' | 'createGain' | 'destination' | 'resume' | 'close'>;

/** Keeps amplitude independent of the media volume property, which iPhone can ignore. */
export class MediaMusic implements MusicPort {
  private readonly media: HTMLAudioElement;
  private readonly createContext: () => AudioGraphContext;
  private context: AudioGraphContext | undefined;
  private source: MediaElementAudioSourceNode | undefined;
  private gain: GainNode | undefined;
  private amplitude = 1;
  private playing = false;
  private revision = 0;
  private disposed = false;
  private graphFailed = false;

  constructor(media = new Audio(), createContext: () => AudioGraphContext = () => new AudioContext()) {
    this.media = media;
    this.createContext = createContext;
  }

  get src(): string { return this.media.src; }
  set src(value: string) { this.media.src = value; }
  get loop(): boolean { return this.media.loop; }
  set loop(value: boolean) { this.media.loop = value; }
  get preload(): string { return this.media.preload; }
  set preload(value: string) { this.media.setAttribute('preload', value); }
  get ended(): boolean { return this.media.ended; }
  get error(): MediaError | null { return this.media.error; }
  get volume(): number { return this.amplitude; }
  set volume(value: number) {
    this.amplitude = value;
    if (this.gain && this.playing) {
      this.gain.gain.value = value;
    }
  }

  load(): void {
    this.media.load();
  }

  addEventListener(type: 'ended' | 'error', listener: () => void): void {
    this.media.addEventListener(type, listener);
  }

  async play(): Promise<void> {
    if (this.disposed) {
      throw new Error('Music adapter disposed');
    }
    if (this.graphFailed) {
      throw new Error('Music graph unavailable');
    }
    const revision = ++this.revision;
    try {
      if (!this.context) {
        try {
          this.context = this.createContext();
          this.gain = this.context.createGain();
          this.gain.gain.value = 0;
          this.source = this.context.createMediaElementSource(this.media);
          this.source.connect(this.gain);
          this.gain.connect(this.context.destination);
        } catch (error) {
          // A media element can only be attached once. Never retry a partial graph
          // or fall back to uncontrolled element volume after initialization fails.
          this.graphFailed = true;
          throw error;
        }
      }
      // Both calls must happen before awaiting, while the trusted gesture is active.
      // Keep the graph silent until both succeed. Pause invalidates this completion.
      await Promise.all([this.context.resume(), this.media.play()]);
      if (revision === this.revision && this.gain) {
        this.playing = true;
        this.gain.gain.value = this.amplitude;
      }
    } catch (error) {
      if (revision === this.revision) {
        this.pause();
      }
      throw error;
    }
  }

  pause(): void {
    this.revision += 1;
    this.playing = false;
    if (this.gain) {
      this.gain.gain.value = 0;
    }
    this.media.pause();
  }

  async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    this.pause();
    this.source?.disconnect();
    this.gain?.disconnect();
    await this.context?.close();
  }
}
