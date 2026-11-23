import test from 'node:test';
import assert from 'node:assert/strict';
import { RenderMotion } from '../src/render-motion.ts';
import { Scheduler } from '../src/scheduler.ts';

test('presentation interpolates between individual solver steps without changing physics cadence or snapshots', () => {
  let x = 0;
  const scheduler = new Scheduler();
  const initial = Object.freeze([Object.freeze({ x: 0, y: 0, angle: 0 })]);
  const motion = new RenderMotion(initial, 0);
  const positions: number[] = [];
  for (let frame = 0; frame < 12; frame++) {
    scheduler.advance(10, () => { x += 2; }, () => {
      motion.capture(Object.freeze([Object.freeze({ x, y: -x, angle: 0 })]), x / 16);
    });
    positions.push(motion.sample(scheduler.fraction).bodies[0].x);
  }
  assert.equal(x, 16, 'eight native steps in 120 ms');
  assert.deepEqual(initial, [{ x: 0, y: 0, angle: 0 }]);
  for (let index = 3; index < positions.length; index++) {
    assert.ok(Math.abs(positions[index] - positions[index - 1] - 4 / 3) < 1e-10);
  }
  assert.equal(motion.sample(1).bodies[0].x, x, 'terminal frame reaches actual endpoint');
  assert.equal(motion.frame.pose, 1);
});

test('wrapped angles take the short arc and suspension resumes from the frozen presentation', () => {
  const motion = new RenderMotion([{ x: 0, y: 10, angle: Math.PI - .1 }], -.5);
  motion.capture([{ x: 10, y: 0, angle: -Math.PI + .1 }], .5);
  const frozen = motion.sample(.5);
  assert.ok(Math.abs(frozen.bodies[0].angle - Math.PI) < 1e-10);
  assert.equal(frozen.bodies[0].x, 5);
  assert.equal(frozen.pose, 0);
  assert.equal(motion.frame, frozen);
  motion.rebase();
  assert.deepEqual(motion.sample(0), frozen);
  assert.equal(motion.sample(.5).bodies[0].x, 7.5);
  assert.equal(motion.sample(1).bodies[0].x, 10);
  const retry = new RenderMotion([{ x: 0, y: 10, angle: 0 }], 0);
  assert.equal(retry.sample(.9).bodies[0].x, 0, 'fresh attempt has no prior fall history');
});

test('a short lean spanning one 15 ms step is sampled and presented before the old 30 ms batch', () => {
  const scheduler = new Scheduler();
  const sampled: number[] = [];
  let lean = 0;
  let poses = 0;
  const advance = (delta: number) => scheduler.advance(delta, () => sampled.push(lean), () => poses++);
  advance(10);
  lean = 1;
  advance(6);
  assert.deepEqual(sampled, [1]);
  assert.equal(poses, 1);
  lean = 0;
  advance(14);
  assert.deepEqual(sampled, [1, 0]);
  assert.equal(poses, 2);
});
