export type MusicPort = {
  src: string;
  volume: number;
  loop: boolean;
  preload: string;
  readonly ended: boolean;
  readonly error: { code: number } | null;
  play(): Promise<void>;
  pause(): void;
  load(): void;
  addEventListener(type: 'ended' | 'error', listener: () => void): void;
};

type PreferenceStore = Pick<Storage, 'getItem' | 'setItem'>;
export const PREFERENCE_KEY = 'gravity:music:enabled:v1';
const FADE_MS = 300;
export const VOLUME_KEY = 'gravity:music:volume:v1';

export class Music {
  enabled = true;
  failed = false;
  volume = 60;
  persistent = true;
  private readonly audio: MusicPort;
  private readonly playlist: (chapter: number) => readonly string[];
  private readonly storage: () => PreferenceStore;
  private chapter = -1;
  private destination = 0;
  private track = 0;
  private blocked = true;
  private activated = false;
  private requested = false;
  private loaded = false;
  private fadeRemainingMs = 0;
  private revision = 0;
  private readonly failedTracks = new Set<number>();

  constructor(audio: MusicPort, playlist: (chapter: number) => readonly string[], storage: () => PreferenceStore) {
    this.audio = audio;
    this.playlist = playlist;
    this.storage = storage;
    try {
      const store = storage();
      this.enabled = store.getItem(PREFERENCE_KEY) !== 'false';
      const saved = store.getItem(VOLUME_KEY);
      const volume = saved === null || saved.trim() === '' ? NaN : Number(saved);
      if (Number.isInteger(volume) && volume >= 0 && volume <= 100) this.volume = volume;
    } catch {
      this.persistent = false;
    }
    audio.loop = false;
    audio.preload = 'none';
    audio.volume = this.volume / 100;
    audio.addEventListener('ended', () => {
      if (!audio.ended || !this.loaded || !this.requested) return;
      this.nextTrack();
    });
    audio.addEventListener('error', () => {
      if (audio.error && this.loaded) this.rejectTrack();
    });
  }

  /** Call only from a trusted input event, after its game-state transition. */
  activate(): void {
    this.activated = true;
    this.reconcile();
  }

  toggle(): void {
    this.enabled = !this.enabled;
    try {
      this.storage().setItem(PREFERENCE_KEY, String(this.enabled));
    } catch {
      this.persistent = false;
    }
    if (this.enabled && this.failed) {
      this.failed = false;
      this.failedTracks.clear();
      this.loaded = false;
    }
    this.reconcile();
  }

  setVolume(value: number): void {
    if (!Number.isFinite(value)) return;
    this.volume = Math.round(Math.max(0, Math.min(100, value)));
    try {
      this.storage().setItem(VOLUME_KEY, String(this.volume));
    } catch {
      this.persistent = false;
    }
    const fade = this.fadeRemainingMs > 0 ? this.fadeRemainingMs / FADE_MS : 1;
    this.audio.volume = this.volume / 100 * fade;
  }

  update(deltaMs: number, chapter: number, blocked: boolean): void {
    this.destination = chapter;
    this.blocked = blocked;
    if (this.chapter !== chapter) {
      if (!this.enabled || blocked || !this.requested) {
        this.switchChapter();
      } else {
        if (this.fadeRemainingMs === 0) this.fadeRemainingMs = FADE_MS;
        this.fadeRemainingMs = Math.max(0, this.fadeRemainingMs - Math.max(0, deltaMs));
        this.audio.volume = this.volume / 100 * this.fadeRemainingMs / FADE_MS;
        if (this.fadeRemainingMs === 0) this.switchChapter();
      }
    } else if (this.fadeRemainingMs > 0) {
      this.fadeRemainingMs = 0;
      this.audio.volume = this.volume / 100;
    }
    this.reconcile();
  }

  private switchChapter(): void {
    this.stop();
    this.chapter = this.destination;
    this.track = 0;
    this.loaded = false;
    this.failed = false;
    this.failedTracks.clear();
    this.fadeRemainingMs = 0;
    this.audio.volume = this.volume / 100;
  }

  private nextTrack(): void {
    if (this.chapter !== this.destination) {
      this.switchChapter();
      this.reconcile();
      return;
    }
    const tracks = this.playlist(this.chapter);
    this.stop();
    do {
      this.track = (this.track + 1) % tracks.length;
    } while (this.failedTracks.has(this.track));
    this.loaded = false;
    this.reconcile();
  }

  private rejectTrack(): void {
    this.failedTracks.add(this.track);
    this.stop();
    this.loaded = false;
    const tracks = this.playlist(this.chapter);
    if (this.failedTracks.size >= tracks.length) {
      this.failed = true;
      return;
    }
    do {
      this.track = (this.track + 1) % tracks.length;
    } while (this.failedTracks.has(this.track));
    this.reconcile();
  }

  private stop(): void {
    this.revision += 1;
    this.audio.pause();
    this.requested = false;
  }

  private reconcile(): void {
    if (!this.enabled || this.blocked || !this.activated) {
      if (this.requested) this.stop();
      return;
    }
    if (this.requested || this.failed || this.chapter < 0) return;
    if (!this.loaded) {
      const url = this.playlist(this.chapter)[this.track];
      if (!url) {
        this.failed = true;
        return;
      }
      // Only the current recording is fetched, after playback becomes eligible.
      this.audio.src = url;
      this.loaded = true;
      this.audio.load();
    }
    this.requested = true;
    const revision = ++this.revision;
    void this.audio.play().catch((error: unknown) => {
      if (revision !== this.revision) return;
      this.requested = false;
      if (error instanceof Error && error.name === 'NotAllowedError') {
        // Autoplay denial is not corrupt media. Wait for another trusted gesture.
        this.activated = false;
      } else {
        this.rejectTrack();
      }
    });
  }
}
