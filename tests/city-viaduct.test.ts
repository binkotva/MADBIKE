import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { drawCityViaduct } from '../src/city-viaduct.ts';

function render(offset: number, groundAt: (x: number) => number) {
  const scale = 5, w = 700, h = 460;
  const ground = (x: number) => groundAt((x - offset) / scale);
  const contour = Array.from({ length: 71 }, (_, i) => ({ x: i * 10, y: ground(i * 10) }));
  const draws: number[][] = [], path: number[][] = [];
  let clips = 0, depth = 0;
  const ctx = {
    save() { depth++; }, restore() { depth--; }, beginPath() {}, closePath() {}, transform() {},
    moveTo(x: number, y: number) { path.push([x, y]); },
    lineTo(x: number, y: number) { path.push([x, y]); }, clip() { clips++; },
    drawImage(_image: unknown, ...args: number[]) { draws.push(args); },
  };
  drawCityViaduct(ctx as unknown as CanvasRenderingContext2D, {
    w, h, scale, scene: 7, camera: -offset / scale, terrainOriginX: offset,
    terrainOriginY: 200, ground, contour,
  }, { width: 144, height: 96 } as HTMLImageElement);
  assert.equal(depth, 0);
  assert.equal(clips, 1);
  assert.deepEqual(path.slice(0, contour.length), contour.map(p => [p.x, p.y]));
  assert.ok(draws.every(([sx, sy, sw, sh]) =>
    sw > 0 && sh > 0 && sx >= 0 && sy >= 0 && sx + sw <= 144.0001 && sy + sh <= 96));
  return draws;
}

test('steelwork stays registered to the native route during camera travel and braces a high crest', () => {
  const flat = () => 280;
  const hump = (x: number) => 280 - Math.max(0, 110 - 10 * Math.abs(x - 11));
  const heads = (draws: number[][]) => draws.filter(([x, y]) => x === 0 && y < 48);
  const level = heads(render(0, flat));
  const before = heads(render(0, hump));
  const after = heads(render(-45, hump));
  assert.equal(before.length, level.length + 1, 'an additional bent is planted below the crest');
  for (const head of before.filter(d => d[4] > 45 && d[4] < 620)) {
    assert.ok(after.some(other => other[4] === head[4] - 45 && other[5] === head[5]));
  }
  assert.ok(before.every(head => head[6] < 40), 'most of each span remains open to the skyline');
});

test('native urban support sheet has its declared dimensions and indexed palette', () => {
  const file = readFileSync(new URL('../src/scenery/redesign/city-steel.png', import.meta.url));
  assert.equal(file.readUInt32BE(16), 144);
  assert.equal(file.readUInt32BE(20), 96);
  assert.equal(file[25], 3);
});
