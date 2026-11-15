import test from 'node:test';
import assert from 'node:assert/strict';
import { HudGeometry } from '../src/hud-geometry.ts';

test('unchanged HUD avoids repeated layout reads, while invalidation preserves canvas-local coordinates', () => {
  let reads = 0;
  let left = 30;
  const canvas = { getBoundingClientRect() { reads++; return { left: 10, right: 1290, top: 20, bottom: 740 }; } };
  const hud = { getBoundingClientRect() { reads++; return { left, right: left + 320, top: 117, bottom: 230 }; } };
  const geometry = new HudGeometry(canvas, [hud]);
  assert.deepEqual(geometry.read(), [{ left: 20, right: 340, top: 97, bottom: 210 }]);
  for (let frame = 0; frame < 600; frame++) geometry.read();
  assert.equal(reads, 2);
  left = 50;
  geometry.invalidate();
  assert.deepEqual(geometry.read(), [{ left: 40, right: 360, top: 97, bottom: 210 }]);
  assert.equal(reads, 4);
});

test('hidden HUD zero rectangles retain the original measurement semantics after state changes', () => {
  let shown = true;
  const canvas = { getBoundingClientRect: () => ({ left: 0, right: 390, top: 0, bottom: 844 }) };
  const hud = { getBoundingClientRect: () => ({ left: 0, right: shown ? 320 : 0, top: 0, bottom: shown ? 100 : 0 }) };
  const geometry = new HudGeometry(canvas, [hud]);
  geometry.read();
  shown = false;
  geometry.invalidate();
  assert.deepEqual(geometry.read(), [{ left: 0, right: 0, top: 0, bottom: 0 }]);
});
