import test from 'node:test';
import assert from 'node:assert/strict';
import { drawPixelEnvironment, type PixelEnvironment } from '../src/pixel-environment.ts';
import type { EnvironmentOptions } from '../src/art.ts';

function image(width: number, height: number): HTMLImageElement {
  return { width, height } as HTMLImageElement;
}

function render(city: boolean, w: number, h: number, camera: number, groundY: number, elapsedMs = 0) {
  const draws: { image: unknown; args: number[] }[] = [];
  const fills: number[][] = [];
  const transforms: number[][] = [];
  let depth = 0;
  const context = {
    imageSmoothingEnabled: true, fillStyle: '',
    save() { depth++; }, restore() { depth--; },
    translate() {}, scale() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() {},
    transform(...args: number[]) { transforms.push(args); },
    fillRect(...args: number[]) { fills.push(args); },
    drawImage(source: unknown, ...args: number[]) { draws.push({ image: source, args }); },
  };
  const art: PixelEnvironment = {
    background: image(1672, 470), near: image(512, 256), edge: image(256, 32),
    ...(city ? { city: { opaqueHeight: 400, baseColor: '#111c32', road: image(1672, 470) } }
      : { clouds: image(256, 272) }),
  };
  const options: EnvironmentOptions = {
    w, h, camera, scale: 5, scene: city ? 7 : 0, terrainOriginX: -camera * 5, terrainOriginY: groundY,
    ground: () => groundY, contour: [{ x: -4, y: groundY }, { x: w + 4, y: groundY }],
  };
  drawPixelEnvironment(context as unknown as CanvasRenderingContext2D, art, options, elapsedMs);
  assert.equal(depth, 0);
  assert.equal(context.imageSmoothingEnabled, false);
  return { draws, fills, transforms, art, options };
}

test('city covers portrait, landscape, reverse camera and airborne terrain', () => {
  for (const [w, h] of [[360, 800], [667, 375], [1920, 1080]]) {
    for (const camera of [-2500, 0, 2500]) {
      const { draws, fills, art } = render(true, w, h, camera, h + 300);
      assert.deepEqual(fills[0], [0, 0, w, h]);
      const city = draws.filter(draw => draw.image === art.background);
      assert.ok(city.length >= 2);
      assert.ok(city[0].args[4] <= 0);
      assert.ok(city.at(-1)!.args[4] + city.at(-1)!.args[6] >= w);
      for (let i = 0; i < city.length; i++) {
        assert.deepEqual(city[i].args.slice(0, 4), [0, 0, 1672, 400]);
        assert.equal(city[i].args[5], 0);
        if (i) assert.equal(city[i].args[4], city[i - 1].args[4] + city[i - 1].args[6]);
      }
      assert.ok(!draws.some(draw => draw.image === art.near));
      assert.ok(!draws.some(draw => draw.image === art.city!.road));
    }
  }
});

test('open deck follows the solver surface with a bounded number of texture draws', () => {
  for (const city of [true, false]) {
    const { draws, transforms, art, fills, options } = render(city, 1920, 1080, -107, 500);
    const image = (city ? art.city!.road : art.edge)!;
    const road = draws.filter(draw => draw.image === image);
    assert.ok(road.length > 0 && road.length < 20);
    assert.deepEqual(transforms, [[1, 0, 0, 1, -4, 500]]);
    const texel = options.scale * .12;
    for (const { args } of road) {
      assert.ok(args[0] >= 0 && args[0] + args[2] <= image.width + 1e-8);
      assert.equal(args[1], city ? 400 : 3);
      assert.equal(args[5] + (city ? 0 : 5 * texel), 0, 'authored contact row is on the solver line');
      assert.ok(args[7] <= 2 * options.scale);
    }
    assert.ok(!fills.some(([x, y, width, height]) => x <= 0 && y > 0 && width >= 1920 && height > options.scale * 2));
  }
});

test('authored cloud banks move independently at a fixed camera while the landscape holds', () => {
  const before = render(false, 960, 540, 0, 450);
  const after = render(false, 960, 540, 0, 450, 6000);
  function calls(result: typeof before, key: 'clouds' | 'background' | 'near') {
    return result.draws.filter(call => call.image === result.art[key]).map(call => call.args);
  }
  assert.ok(calls(before, 'clouds').length >= 4);
  assert.notDeepEqual(calls(before, 'clouds'), calls(after, 'clouds'));
  assert.deepEqual(calls(before, 'background'), calls(after, 'background'));
  assert.deepEqual(calls(before, 'near'), calls(after, 'near'));
});
