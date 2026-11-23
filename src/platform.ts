import type { AdCallbacks, AdProvider } from './advertising.ts';
import { PlaygamaAds, type PlaygamaAdvertisement } from './playgama-ads.ts';
import { migrateLocalSave, type SaveStorage } from './cloud-storage.ts';
import { PlaygamaStorage, playgamaBootStep, type PlaygamaStoragePort } from './playgama-storage.ts';
import { createPlaygamaSavePort } from './playgama-save-port.ts';
import { controlsRecoveryStorage } from './control-preferences.ts';

type PlatformTarget = 'local' | 'yandex' | 'playgama' | 'crazygames';
type YandexSdk = {
  environment?: { i18n: { lang: string } };
  adv: { showFullscreenAdv(options: { callbacks: AdCallbacks }): void };
  on(event: 'game_api_pause' | 'game_api_resume', listener: () => void): void;
  off(event: 'game_api_pause' | 'game_api_resume', listener: () => void): void;
  features?: { LoadingAPI?: { ready(): void }; GameplayAPI?: { start(): void; stop(): void } };
};
type Bridge = {
  initialize(): Promise<void>;
  platform: {
    id?: string;
    sdk?: unknown;
    isAudioEnabled: boolean;
    isPaused: boolean;
    sendMessage(message: string): Promise<unknown>;
    on(event: string, listener: (state: boolean) => void): void;
    off(event: string, listener: (state: boolean) => void): void;
  };
  advertisement: PlaygamaAdvertisement;
  storage?: PlaygamaStoragePort;
  player?: { id?: string | number; isGuest: boolean; isAuthorized: boolean };
};
type CrazySettings = { muteAudio: boolean };
type CrazySdk = {
  user?: { systemInfo?: { locale?: unknown } };
  data: SaveStorage;
  init(): Promise<void>;
  game: {
    loadingStart(): void;
    loadingStop(): void;
    gameplayStart(): void;
    gameplayStop(): void;
    settings: CrazySettings;
    addSettingsChangeListener(listener: (settings: CrazySettings) => void): void;
    removeSettingsChangeListener(listener: (settings: CrazySettings) => void): void;
  };
  ad: {
    requestAd(kind: 'midgame', callbacks: {
      adStarted(): void;
      adFinished(): void;
      adError(error: unknown): void;
    }): void;
  };
};
declare global {
  interface Window {
    YaGames?: { init(): Promise<YandexSdk> };
    bridge?: Bridge;
    CrazyGames?: { SDK: CrazySdk };
  }
}

type Adapter = {
  provider: AdProvider;
  storage?: SaveStorage;
  playgamaStorage?: PlaygamaStoragePort;
  saveProfile?: string;
  language?: string;
  ready(): unknown;
  gameplay(playing: boolean): unknown;
  dispose(): void;
};

function notify(action: () => unknown): void {
  try {
    // Bridge lifecycle messages reject asynchronously; neither failure may stop a frame.
    void Promise.resolve(action()).catch(error => console.warn('Platform notification failed', error));
  } catch (error) {
    console.warn('Platform notification failed', error);
  }
}

async function loadScript(src: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`Platform SDK unavailable: ${src}`));
    document.head.append(script);
  });
}

export class Platform {
  muted = false;
  private adapter: Adapter | undefined;
  private save: PlaygamaStorage | undefined;
  private initialization: Promise<AdProvider | undefined> | undefined;
  private loaded = false;
  private playing = false;
  private disposed = false;
  private readonly target: string;
  private readonly pause: () => void;
  private readonly resume: () => void;
  private readonly audioChanged: () => void;
  private readonly isolatedBoot: (() => Promise<SaveStorage>) | undefined;
  private isolatedStorage: SaveStorage | undefined;

  constructor(pause: () => void, resume: () => void,
    target: PlatformTarget | undefined = undefined, audioChanged: () => void = () => {},
    isolatedBoot?: () => Promise<SaveStorage>) {
    this.pause = pause;
    this.resume = resume;
    this.target = target ?? import.meta.env?.VITE_PLATFORM ?? 'local';
    this.audioChanged = audioChanged;
    this.isolatedBoot = isolatedBoot;
    if (isolatedBoot && this.target !== 'local') throw new Error('Isolated storage requires local platform');
  }

  initialize(): Promise<AdProvider | undefined> {
    this.initialization ??= this.connect();
    return this.initialization;
  }

  /** Resolve host data before constructing consumers that cache save values. */
  async boot(local: () => SaveStorage): Promise<{ storage: () => SaveStorage; language?: string }> {
    if (this.isolatedBoot) {
      const storage = await this.isolatedBoot();
      if (this.disposed) throw new Error('Platform disposed during isolated boot');
      this.isolatedStorage = storage;
      return { storage: () => storage };
    }
    if (this.target === 'local') return { storage: local };
    await this.initialize();
    if (this.target === 'playgama') {
      const sdk = this.adapter?.playgamaStorage;
      if (!sdk || this.disposed) throw new Error('Playgama storage unavailable');
      this.save = await PlaygamaStorage.load(sdk, local, this.adapter?.saveProfile);
      if (this.disposed) throw new Error('Platform disposed during storage initialization');
      const storage = this.save;
      return { storage: () => storage };
    }
    if (this.target === 'crazygames') {
      const storage = this.adapter?.storage;
      if (!storage || this.disposed) throw new Error('CrazyGames Data Module unavailable');
      migrateLocalSave(storage, local);
      const recovered = controlsRecoveryStorage(storage, local);
      return { storage: () => recovered, language: this.adapter?.language };
    }
    return { storage: local, language: this.adapter?.language };
  }

  get storagePersistent(): boolean {
    return this.isolatedStorage?.persistent ?? this.save?.persistent ?? true;
  }

  flushStorage(): Promise<void> {
    return this.isolatedStorage?.flush?.() ?? this.save?.flush() ?? Promise.resolve();
  }

  private async connect(): Promise<AdProvider | undefined> {
    if (this.disposed) return;
    try {
      let adapter: Adapter | undefined;
      if (this.target === 'yandex') adapter = await this.yandex();
      else if (this.target === 'playgama') adapter = await this.playgama();
      else if (this.target === 'crazygames') adapter = await this.crazygames();
      if (!adapter) return;
      if (this.disposed) {
        adapter.dispose();
        return;
      }
      this.adapter = adapter;
      if (this.loaded) notify(() => adapter.ready());
      if (this.playing) notify(() => adapter.gameplay(true));
      return adapter.provider;
    } catch (error) {
      console.warn('Platform initialization failed', error);
      return undefined;
    }
  }

  ready(): void {
    if (this.loaded || this.disposed) return;
    this.loaded = true;
    notify(() => this.adapter?.ready());
  }

  gameplay(playing: boolean): void {
    if (this.playing === playing || this.disposed) return;
    this.playing = playing;
    notify(() => this.adapter?.gameplay(playing));
  }

  dispose(): void {
    this.disposed = true;
    notify(() => this.adapter?.dispose());
    this.adapter = undefined;
  }

  private setMuted(muted: boolean): void {
    if (this.disposed || this.muted === muted) return;
    this.muted = muted;
    this.audioChanged();
  }

  private async yandex(): Promise<Adapter | undefined> {
    if (!window.YaGames) await loadScript('/sdk.js');
    const sdk = await window.YaGames?.init();
    if (!sdk || this.disposed) return;
    sdk.on('game_api_pause', this.pause);
    sdk.on('game_api_resume', this.resume);
    return {
      provider: { show: callbacks => sdk.adv.showFullscreenAdv({ callbacks }) },
      language: sdk.environment?.i18n.lang,
      ready: () => sdk.features?.LoadingAPI?.ready(),
      gameplay: playing => playing ? sdk.features?.GameplayAPI?.start() : sdk.features?.GameplayAPI?.stop(),
      dispose: () => {
        notify(() => sdk.off('game_api_pause', this.pause));
        notify(() => sdk.off('game_api_resume', this.resume));
      },
    };
  }

  private async playgama(): Promise<Adapter | undefined> {
    if (!window.bridge) {
      await playgamaBootStep(loadScript('https://bridge.playgama.com/v2/stable/playgama-bridge.js'), 'load SDK');
    }
    const bridge = window.bridge;
    if (!bridge) return;
    await playgamaBootStep(bridge.initialize(), 'initialize SDK');
    if (this.disposed) return;
    const storage = bridge.storage ? createPlaygamaSavePort(bridge.platform.sdk, bridge.storage, bridge.platform.id) : undefined;
    if (storage) {
      console.info('Playgama save transport', {
        platform: bridge.platform.id ?? 'unknown',
        backend: storage.mode,
        guest: bridge.player?.isGuest ?? 'unknown',
        authorized: bridge.player?.isAuthorized ?? 'unknown',
      });
    }
    const audio = (enabled: boolean) => this.setMuted(enabled === false);
    const pause = (paused: boolean) => {
      if (!this.disposed) (paused === true ? this.pause : this.resume)();
    };
    bridge.platform.on('audio_state_changed', audio);
    bridge.platform.on('pause_state_changed', pause);
    audio(bridge.platform.isAudioEnabled);
    pause(bridge.platform.isPaused);
    const provider = new PlaygamaAds(bridge.advertisement);
    return {
      provider,
      playgamaStorage: storage,
      saveProfile: bridge.player?.isAuthorized && bridge.player.id != null
        ? `player:${bridge.player.id}` : 'guest',
      ready: () => bridge.platform.sendMessage('game_ready'),
      gameplay: playing => bridge.platform.sendMessage(playing ? 'gameplay_started' : 'gameplay_stopped'),
      dispose: () => {
        notify(() => provider.dispose());
        notify(() => bridge.platform.off('audio_state_changed', audio));
        notify(() => bridge.platform.off('pause_state_changed', pause));
      },
    };
  }

  private async crazygames(): Promise<Adapter | undefined> {
    if (!window.CrazyGames) await loadScript('https://sdk.crazygames.com/crazygames-sdk-v3.js');
    const sdk = window.CrazyGames?.SDK;
    if (!sdk) return;
    await sdk.init();
    if (this.disposed) return;
    const settingsChanged = (settings: CrazySettings) => this.setMuted(settings.muteAudio === true);
    sdk.game.addSettingsChangeListener(settingsChanged);
    settingsChanged(sdk.game.settings);
    notify(() => sdk.game.loadingStart());
    const locale = sdk.user?.systemInfo?.locale;
    return {
      language: typeof locale === 'string' && locale ? locale : 'en',
      storage: { getItem: key => sdk.data.getItem(key), setItem: (key, value) => sdk.data.setItem(key, value) },
      provider: {
        muteWhilePending: false,
        show: callbacks => {
          let completed = false;
          const complete = (shown: boolean) => {
            if (completed || this.disposed) return;
            completed = true;
            callbacks.onClose(shown);
          };
          try {
            sdk.ad.requestAd('midgame', {
              adStarted: () => { if (!completed && !this.disposed) callbacks.onOpen(); },
              adFinished: () => complete(true),
              // CrazyGames documents adError as terminal, including after adStarted.
              adError: () => complete(false),
            });
          } catch {
            complete(false);
          }
        },
      },
      ready: () => sdk.game.loadingStop(),
      gameplay: playing => playing ? sdk.game.gameplayStart() : sdk.game.gameplayStop(),
      dispose: () => sdk.game.removeSettingsChangeListener(settingsChanged),
    };
  }
}
