import type { AdCallbacks, AdProvider } from './advertising.ts';

export type PlaygamaAdvertisement = {
  readonly interstitialState?: string;
  showInterstitial(): void | Promise<void>;
  on(event: 'interstitial_state_changed', listener: (state: string) => void): void;
  off(event: 'interstitial_state_changed', listener: (state: string) => void): void;
};

/** Bridge v2 updates its public state before emitting events. Reconcile missed events,
 * never infer closure from elapsed time. Keep late-open protection until replacement. */
export class PlaygamaAds implements AdProvider {
  private readonly advertisement: PlaygamaAdvertisement;
  private listener: ((state: string) => void) | undefined;
  private poll: ReturnType<typeof setInterval> | undefined;
  private disposed = false;

  constructor(advertisement: PlaygamaAdvertisement) {
    this.advertisement = advertisement;
  }

  show(callbacks: AdCallbacks): void {
    if (this.disposed) {
      callbacks.onError(new Error('Advertisement adapter disposed'));
      return;
    }
    this.clearRequest();
    let opened = false;
    let completed = false;
    const reconcile = () => {
      if (this.listener !== stateChanged) return;
      const state = this.advertisement.interstitialState;
      if (state) stateChanged(state);
    };
    const monitor = () => {
      if (this.poll === undefined && typeof this.advertisement.interstitialState === 'string') {
        this.poll = setInterval(reconcile, 1000);
      }
    };
    const stateChanged = (state: string) => {
      if (this.listener !== stateChanged) return;
      if (state === 'opened') {
        if (!opened) {
          opened = true;
          callbacks.onOpen();
        }
        monitor();
      } else if (state === 'closed' || state === 'failed') {
        this.stopPolling();
        const shown = state === 'closed' && opened;
        const notify = !completed || opened;
        completed = true;
        opened = false;
        if (notify) callbacks.onClose(shown);
      }
    };
    const failed = (error: unknown) => {
      if (this.listener !== stateChanged || completed) return;
      const state = this.advertisement.interstitialState;
      // A thrown/rejected call cannot cancel an already loading or visible ad.
      if (state === 'loading' || state === 'opened' || opened) {
        if (state === 'opened') stateChanged(state);
        monitor();
        return;
      }
      completed = true;
      this.stopPolling();
      callbacks.onError(error);
    };
    this.listener = stateChanged;
    this.advertisement.on('interstitial_state_changed', stateChanged);
    try {
      void Promise.resolve(this.advertisement.showInterstitial()).catch(failed);
      // showInterstitial synchronously enters loading, or leaves a terminal state
      // when the SDK refuses the request. No event is guaranteed in the latter case.
      reconcile();
      if (!completed) monitor();
    } catch (error) {
      failed(error);
    }
  }

  dispose(): void {
    this.disposed = true;
    this.clearRequest();
  }

  private stopPolling(): void {
    if (this.poll !== undefined) clearInterval(this.poll);
    this.poll = undefined;
  }

  private clearRequest(): void {
    this.stopPolling();
    if (this.listener) this.advertisement.off('interstitial_state_changed', this.listener);
    this.listener = undefined;
  }
}
