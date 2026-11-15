import test from 'node:test';
import assert from 'node:assert/strict';
import { SceneRedraw } from '../src/scene-redraw.ts';

test('stationary dialogs retain the world, with a final frame on stop and immediate resume', () => {
  const redraw = new SceneRedraw();
  assert.equal(redraw.shouldDraw(false, false), true, 'initial scene');
  for (let frame = 0; frame < 240; frame++) assert.equal(redraw.shouldDraw(false, false), false);
  assert.equal(redraw.shouldDraw(true, false), true, 'resume');
  assert.equal(redraw.shouldDraw(true, false), true, 'moving world');
  assert.equal(redraw.shouldDraw(false, false), true, 'final crash/finish/pause frame');
  assert.equal(redraw.shouldDraw(false, false), false, 'stationary again');
});

test('layout, level and art invalidations coalesce and survive hidden frames', () => {
  const redraw = new SceneRedraw();
  redraw.shouldDraw(false, false);
  redraw.invalidate();
  redraw.invalidate();
  assert.equal(redraw.shouldDraw(false, false), true);
  assert.equal(redraw.shouldDraw(false, false), false);
  redraw.invalidate();
  for (let frame = 0; frame < 240; frame++) assert.equal(redraw.shouldDraw(true, true), false);
  assert.equal(redraw.shouldDraw(false, false), true, 'visible scene receives pending changes');
  assert.equal(redraw.shouldDraw(false, false), false);
  assert.equal(redraw.shouldDraw(true, false), true, 'simulation resumes after backgrounding');
});
