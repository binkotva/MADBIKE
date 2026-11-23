import type { Controls } from './physics.ts';

type TutorialStorage = Pick<Storage, 'getItem' | 'setItem'>;
export const LEGACY_KEY = 'gravity:tutorial:completed:v1';
export const KEY = 'gravity:tutorial:completed:v2';
const FIRST_RIDE = 'gravity:tutorial:entered:v1';
export const TUTORIAL_KEYS = [LEGACY_KEY, KEY, FIRST_RIDE];
export type TutorialStep = 'gas' | 'lean';

/** Observes consumed controls; never owns simulation, progress or rewards. */
export class Tutorial {
  private completed = false;
  private entered = false;
  private course = -1;
  private gas = false;
  private lean = false;
  private readonly storage: () => TutorialStorage;
  persistent = true;

  constructor(storage: () => TutorialStorage) {
    this.storage = storage;
    try {
      this.completed = storage().getItem(KEY) === 'true';
      this.entered = this.completed || storage().getItem(FIRST_RIDE) === 'true';
    }
    catch { this.persistent = false; }
  }

  get needed(): boolean { return !this.completed; }
  get step(): TutorialStep | undefined {
    return this.needed && this.course === 0 ? this.gas ? 'lean' : 'gas' : undefined;
  }

  enterFirstRide(): boolean {
    if (this.entered) return false;
    this.entered = true;
    try { this.storage().setItem(FIRST_RIDE, 'true'); }
    catch { this.persistent = false; }
    return true;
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
