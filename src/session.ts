import type { Observation } from './physics.ts';

export type Phase = 'spawning' | 'running' | 'crashed' | 'finished' | 'complete';
export const SIMULATION_MS = 20;
export const FINISH_HOLD_MS = 1200;
export type Finish = Readonly<{ level: number; time: number }>;

export class Session {
  phase: Phase = 'spawning';
  level = 0;
  elapsedMs = 0;
  results = new Map<number, number>();
  paused = false;
  selecting = true;
  hasAttempt = false;
  generation = 0;
  readonly suspensions = new Set<'ad' | 'platform' | 'hidden' | 'riders' | 'loading' | 'tutorial' | 'controls'>();
  waitForNext = false;
  private finishRemainingMs = FINISH_HOLD_MS;
  readonly levelCount: number;

  constructor(levelCount: number) {
    this.levelCount = levelCount;
  }

  get simulating(): boolean {
    return this.hasAttempt && !this.selecting && !this.paused && this.suspensions.size === 0
      && (this.phase === 'spawning' || this.phase === 'running');
  }

  get finishReady(): boolean {
    return this.phase === 'finished' && this.finishRemainingMs <= 0;
  }

  get canResume(): boolean {
    return this.hasAttempt && this.phase !== 'crashed' && this.phase !== 'complete';
  }

  tick({ status, wheelContact }: Observation): Finish | undefined {
    if (!this.simulating) return;
    if (this.phase === 'running') this.elapsedMs += SIMULATION_MS;
    if (status === 3 || status === 5) {
      this.phase = 'crashed';
      return;
    }
    if (status === 1 || status === 2) {
      if (status === 2) this.elapsedMs = Math.max(0, this.elapsedMs - 10);
      this.results.set(this.level, this.elapsedMs);
      this.phase = 'finished';
      this.finishRemainingMs = FINISH_HOLD_MS;
      return { level: this.level, time: this.elapsedMs };
    } else if (wheelContact) {
      // Contact starts the attempt once; native pre-start status must not reset it.
      this.phase = 'running';
    }
  }

  present(deltaMs: number): void {
    if (this.selecting || this.paused || this.suspensions.size > 0 || this.phase !== 'finished') return;
    this.finishRemainingMs = Math.max(0, this.finishRemainingMs - Math.max(0, deltaMs));
    if (!this.finishReady || this.waitForNext) return;
    this.next();
  }

  next(): void {
    if (!this.finishReady) return;
    if (this.level + 1 === this.levelCount) this.phase = 'complete';
    else {
      this.level += 1;
      this.resetAttempt();
    }
  }

  openLevels(): void {
    this.selecting = true;
  }

  resume(): void {
    if (!this.canResume) return;
    this.selecting = false;
    this.paused = false;
  }

  selectLevel(level: number): void {
    if (!Number.isInteger(level) || level < 0 || level >= this.levelCount) return;
    this.level = level;
    this.results.clear();
    this.selecting = false;
    this.hasAttempt = true;
    this.resetAttempt();
  }

  pauseForFocusLoss(): void {
    if (this.canResume) this.paused = true;
  }

  togglePause(): void {
    if (this.selecting) return;
    if (this.canResume) this.paused = !this.paused;
  }

  retry(): void {
    if (this.selecting || !this.hasAttempt || this.phase === 'finished' || this.phase === 'complete') return;
    this.resetAttempt();
  }

  replay(): void {
    if (this.phase === 'complete') this.selectLevel(0);
  }

  private resetAttempt(): void {
    this.phase = 'spawning';
    this.elapsedMs = 0;
    this.paused = false;
    this.finishRemainingMs = FINISH_HOLD_MS;
    this.waitForNext = false;
    this.generation += 1;
  }
}

export function formatTime(ms: number): string {
  const centiseconds = Math.floor(ms / 10);
  const minutes = Math.floor(centiseconds / 6000).toString().padStart(2, '0');
  const seconds = (Math.floor(centiseconds / 100) % 60).toString().padStart(2, '0');
  const fraction = (centiseconds % 100).toString().padStart(2, '0');
  return `${minutes}:${seconds}.${fraction}`;
}
