import type { Session } from './session.ts';

export type AdCallbacks = { onOpen(): void; onClose(shown: boolean): void; onError(error?: unknown): void };
export type AdProvider = { show(callbacks: AdCallbacks): void; muteWhilePending?: boolean };

/** Page-session policy and one immutable terminal-attempt transition. Never persisted. */
export class Advertising {
  finishes = 0;
  deaths = 0;
  pending = false;
  provider: AdProvider | undefined;
  private terminalGeneration = -1;
  private consumedGeneration = -1;
  private readonly openRequests = new Set<symbol>();
  private readonly session: Session;
  private readonly changed: () => void;

  constructor(session: Session, changed: () => void) {
    this.session = session;
    this.changed = changed;
  }

  get eligible(): boolean { return this.finishes >= 2 || this.deaths >= 2; }
  get busy(): boolean { return this.pending || this.openRequests.size > 0; }

  get muting(): boolean {
    return this.openRequests.size > 0 || (this.pending && this.provider?.muteWhilePending !== false);
  }

  observe(): void {
    const { generation, phase } = this.session;
    if (generation === this.terminalGeneration || (phase !== 'finished' && phase !== 'crashed')) return;
    this.terminalGeneration = generation;
    if (phase === 'finished') this.finishes = Math.min(2, this.finishes + 1);
    else this.deaths = Math.min(2, this.deaths + 1);
    // Results belong to the player: ad eligibility must never dismiss them.
    if (phase === 'finished') this.session.waitForNext = true;
  }

  transition(destination: () => void): void {
    if (this.busy) return;
    const generation = this.session.generation;
    if (!this.eligible || this.terminalGeneration !== generation || this.consumedGeneration === generation) {
      destination();
      return;
    }
    this.consumedGeneration = generation;
    const provider = this.provider;
    if (!provider) { destination(); return; }
    const request = Symbol('interstitial');
    let completed = false;
    this.pending = true;
    this.syncSuspension();
    const complete = (shown: boolean) => {
      this.openRequests.delete(request);
      if (!completed) {
        completed = true;
        this.pending = false;
        if (shown) { this.finishes = 0; this.deaths = 0; }
        if (this.session.generation === generation) {
          const paused = this.session.paused;
          destination();
          this.session.paused = paused;
        }
      }
      this.syncSuspension();
    };
    const callbacks: AdCallbacks = {
      // Even an invalid late open must suspend gameplay; it never repeats the destination.
      onOpen: () => { this.openRequests.add(request); this.syncSuspension(); },
      onClose: shown => complete(shown === true),
      onError: () => {
        // An error is not proof that an already visible advertisement has closed.
        if (!this.openRequests.has(request)) complete(false);
      },
    };
    try { provider.show(callbacks); } catch (error) { callbacks.onError(error); }
    // No invented timeout: the SDK has no documented cancellation API.
  }

  private syncSuspension(): void {
    if (this.busy) this.session.suspensions.add('ad');
    else this.session.suspensions.delete('ad');
    this.changed();
  }
}
