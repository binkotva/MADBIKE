import type { Controls } from './physics.ts';

type TutorialStorage = Pick<Storage, 'getItem' | 'setItem'>;
export const LEGACY_KEY = 'gravity:tutorial:completed:v1';
export const KEY = 'gravity:tutorial:completed:v2';
export const TUTORIAL_KEYS = [LEGACY_KEY, KEY];
export type TutorialStep = 'gas' | 'lean';

/** Observes consumed controls; never owns simulation, progress or rewards. */
export class Tutorial {
  private completed = false;
  private course = -1;
  private gas = false;
  private lean = false;
  private readonly storage: () => TutorialStorage;
  persistent = true;

  constructor(storage: () => TutorialStorage) {
    this.storage = storage;
    try { this.completed = storage().getItem(KEY) === 'true'; }
    catch { this.persistent = false; }
  }

  get needed(): boolean { return !this.completed; }
  get step(): TutorialStep | undefined {
    return this.needed && this.course === 0 ? this.gas ? 'lean' : 'gas' : undefined;
  }

  introNeeded(course: number, completedCourses: number): boolean {
    return this.needed && course === 0 && completedCourses === 0;
  }

  startAttempt(course: number): void {
    this.course = course;
    this.gas = false;
    this.lean = false;
  }

  observe(input: Controls, simulating: boolean): void {
    if (!simulating || !this.step) return;
    this.gas ||= input.throttle > 0;
    this.lean ||= this.gas && input.lean !== 0;
    if (!this.gas || !this.lean) return;
    this.completed = true;
    try { this.storage().setItem(KEY, 'true'); }
    catch { this.persistent = false; }
  }
}
