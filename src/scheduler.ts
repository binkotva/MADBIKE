// Preserve the reference cadence: two 20 ms physics steps per 30 ms wall time.
// Long foreground stalls slow the simulation rather than replaying an input backlog.
export class Scheduler {
  private accumulatedMs = 0;
  reset(): void { this.accumulatedMs = 0; }
  get fraction(): number { return this.accumulatedMs / 30; }

  advance(deltaMs: number, step: () => void, batchComplete?: () => void): void {
    this.accumulatedMs += Math.min(Math.max(deltaMs, 0), 90);
    while (this.accumulatedMs >= 30) {
      this.accumulatedMs -= 30;
      step();
      step();
      batchComplete?.();
    }
  }
}
