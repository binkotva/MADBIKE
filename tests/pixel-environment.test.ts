import test from 'node:test';
import assert from 'node:assert/strict';
import { drawPixelEnvironment, type PixelEnvironment } from '../src/pixel-environment.ts';
import type { EnvironmentOptions } from '../src/art.ts';

function image(width: number, height: number): HTMLImageElement {
  return { width, height } as HTMLImageElement;
}

function render(city: boolean, w: number, h: number, camera: number, groundY: number, road = false) {
  const draws: { image: unknown; args: number[] }[] = [];
  const fills: number[][] = [];
  let depth = 0;
  const context = {
    imageSmoothingEnabled: true, fillStyle: '',
    save() { depth++; }, restore() { depth--; },
    translate() {}, scale() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, clip() {},
    fillRect(...args: number[]) { fills.push(args); },
    drawImage(source: unknown, ...args: number[]) { draws.push({ image: source, args }); },
  };
  const art: PixelEnvironment = {
    background: image(1672, 470), near: image(512, 256),
    rock: image(32, 32), soil: image(32, 32), gravel: image(32, 32), edge: image(32, 16),
    ...(city ? { city: { opaqueHeight: 400, baseColor: '#111c32', ...(road ? { road: image(1672, 470) } : {}) } } : {}),
  };
  const options: EnvironmentOptions = {
    w, h, camera, scale: 5, scene: 7, terrainOriginX: -camera * 5, terrainOriginY: groundY,
    ground: () => groundY, contour: [{ x: -4, y: groundY }, { x: w + 4, y: groundY }],
  };
  drawPixelEnvironment(context as unknown as CanvasRenderingContext2D, art, options);
  assert.equal(depth, 0);
  assert.equal(context.imageSmoothingEnabled, false);
  return { draws, fills, art, options };
}

test('city stays opaque across portrait, landscape, reverse camera and airborne terrain', () => {
  for (const [w, h] of [[360, 800], [667, 375], [1920, 1080]]) {
    for (const camera of [-2500, 0, 2500]) {
      const { draws, fills, art } = render(true, w, h, camera, h + 300);
      assert.deepEqual(fills, [[0, 0, w, h]], 'opaque base covers viewport even when terrain is offscreen');
      const city = draws.filter(draw => draw.image === art.background);
      assert.ok(city.length >= 2);
      assert.ok(city[0].args[4] <= 0);
      assert.ok(city.at(-1)!.args[4] + city.at(-1)!.args[6] >= w);
      for (let i = 0; i < city.length; i++) {
        assert.deepEqual(city[i].args.slice(0, 4), [0, 0, 1672, 400], 'exclude transparent strip');
        assert.equal(city[i].args[5], 0, 'no vertical repeat');
        if (i) assert.equal(city[i].args[4], city[i - 1].args[4] + city[i - 1].args[6], 'no tile gap');
      }
      assert.ok(!draws.some(draw => draw.image === art.near), 'legacy mountain layer cannot cover city');
    }
  }
});

test('city backdrop preserves terrain placement and other environments retain both planes', () => {
  const city = render(true, 667, 375, 127, 280);
  const original = render(false, 667, 375, 127, 280);
  for (const key of ['rock', 'soil', 'gravel', 'edge'] as const) {
    assert.deepEqual(city.draws.filter(draw => draw.image === city.art[key]).map(draw => draw.args),
      original.draws.filter(draw => draw.image === original.art[key]).map(draw => draw.args));
  }
  assert.ok(original.draws.some(draw => draw.image === original.art.near));
  assert.deepEqual(original.fills, []);
});

test('city road follows the solver surface and never repeats the contact edge underground', () => {
  for (const groundY of [-10000, -50, 280, 900]) {
    const { draws, art } = render(true, 360, 800, -134.5, groundY, true);
    const road = draws.filter(draw => draw.image === art.city!.road);
    assert.ok(!draws.some(draw => draw.image === art.rock), 'no old terrain material under city');
    if (groundY >= 800) assert.equal(road.length, 0);
    else {
      assert.ok(road.length > 0 && road.length < 6500, 'offscreen terrain cannot create unbounded fill work');
      for (const draw of road) {
        assert.ok(draw.args[0] >= 0 && draw.args[0] < 1672, 'negative camera wraps source coordinates');
        if (draw.args[1] === 400) assert.equal(draw.args[5], groundY, 'contact edge starts on solver contour');
        else assert.equal(draw.args[1], 418, 'repeat only lower material');
        assert.ok(draw.args[5] + draw.args[7] > 0 && draw.args[5] < 800);
      }
    }
  }
});


test('flat city road batches strips at texture seams on a desktop viewport', () => {
  const { draws, art } = render(true, 1920, 1080, -107, 500, true);
  const road = draws.filter(draw => draw.image === art.city!.road);
  const surface = road.filter(draw => draw.args[1] === 400);
  assert.ok(road.length <= 36);
  assert.equal(surface.reduce((width, draw) => width + draw.args[2], 0), 1922);
  for (const { args } of surface) {
    assert.ok(args[0] >= 0 && args[0] + args[2] <= 1672);
    assert.equal(args[2], args[6]);
  }
});
