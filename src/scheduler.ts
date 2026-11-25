// The original loop runs two fixed solver steps per 30 ms of wall time.
// Space them evenly so a tap and the corresponding pose can reach the very next step.
const STEP_MS = 15;
const MAX_CATCH_UP_MS = 90;

export class Scheduler {
  private accumulatedMs = 0;

  reset(): void { this.accumulatedMs = 0; }
  get fraction(): number { return this.accumulatedMs / STEP_MS; }

  advance(deltaMs: number, step: (msBeforeFrame: number) => void, stepComplete?: () => void): void {
    this.accumulatedMs += Math.min(Math.max(deltaMs, 0), MAX_CATCH_UP_MS);
    while (this.accumulatedMs >= STEP_MS) {
      this.accumulatedMs -= STEP_MS;
      step(this.accumulatedMs);
      stepComplete?.();
    }
  }
}
