import type { Controls } from './physics.ts';

// One ASCII digit per simulation step; the solver only accepts nine digital input combinations.
export const MAX_REPLAY_STEPS = 18000;
export const SEASON = 'classic-30-pro-70-100cc-v2';
export type Proof = { time: number; inputs: string };

export function encodeStep(input: Controls): string {
  return String((input.throttle + 1) * 3 + input.lean + 1);
}

export function decodeStep(code: number): Controls {
  return { throttle: Math.floor(code / 3) - 1, lean: code % 3 - 1 };
}
