import test from 'node:test';
import assert from 'node:assert/strict';
import { drawPixelEnvironment, type PixelEnvironment } from '../src/pixel-environment.ts';
import type { EnvironmentOptions } from '../src/art.ts';

function image(width: number, height: number): HTMLImageElement {
  return { width, height } as HTMLImageElement;
}

function render(city: boolean, w: number, h: number, camera: number, groundY: number, elapsedMs = 0, cedar = false, slope = 0, groundAt?: (x: number) => number) {
  const draws: { image: unknown; args: number[] }[] = [];
  const fills: number[][] = [];
  const transforms: number[][] = [];
  const scales: number[][] = [];
  const clips: number[][][] = [];
  let path: number[][] = [];
  let depth = 0;
  const context = {
    imageSmoothingEnabled: true, fillStyle: '',
    save() { depth++; }, restore() { depth--; },
    translate() {}, scale(...args: number[]) { scales.push(args); },
    beginPath() { path = []; }, moveTo(x: number, y: number) { path.push([x, y]); },
    lineTo(x: number, y: number) { path.push([x, y]); }, closePath() {}, fill() {},
    clip() { clips.push(path); },
    transform(...args: number[]) { transforms.push(args); },
    fillRect(...args: number[]) { fills.push(args); },
    drawImage(source: unknown, ...args: number[]) { draws.push({ image: source, args }); },
  };
  const art: PixelEnvironment = {
    background: image(1672, 470), near: image(512, 256), edge: image(256, 32),
    ...(cedar ? { background: image(710, 470), near: image(1200, 470),
      cedar: image(1024, 456) } : {}),
    ...(city ? { city: { opaqueHeight: 400, baseColor: '#111c32', road: image(1672, 470) } }
      : { clouds: image(256, 272), soil: image(256, 256), earth: '#634737' }),
  };
  const options: EnvironmentOptions = {
    w, h, camera, scale: 5, scene: city ? 7 : 0, terrainOriginX: -camera * 5, terrainOriginY: groundY,
    ground: groundAt ?? (x => groundY + slope * x), contour: [{ x: -4, y: groundY - 4 * slope }, { x: w + 4, y: groundY + (w + 4) * slope }],
  };
  drawPixelEnvironment(context as unknown as CanvasRenderingContext2D, art, options, elapsedMs);
  assert.equal(depth, 0);
  assert.equal(context.imageSmoothingEnabled, false);
  return { draws, fills, transforms, scales, clips, art, options };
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

test('both city decking and the natural tread follow the solver surface with bounded texture draws', () => {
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

test('both forest layers cover their wrap in either direction with upright, adjacent copies', () => {
  for (const camera of [-1200, -601, -600, -1, 0, 1, 599, 600, 601, 1200]) {
    const { draws, art, scales } = render(false, 960, 540, camera, 350, 0, true);
    assert.deepEqual(scales, []);
    for (const image of [art.background, art.near]) {
      const tiles = draws.filter(draw => draw.image === image).map(draw => draw.args);
      assert.ok(tiles[0][0] <= 0);
      assert.ok(tiles.at(-1)![0] + tiles.at(-1)![2] >= 960);
      for (let i = 1; i < tiles.length; i++) assert.equal(tiles[i][0], tiles[i - 1][0] + tiles[i - 1][2]);
    }
  }
});

test('forest vegetation moves at the tips while its roots stay fixed on gentle slopes', () => {
  const scenes = [0, 600].map(t => render(false, 960, 540, 0, 350, t, true));
  const plants = scenes.map(s => s.draws.filter(d => d.image === s.art.cedar && d.args[1] === 440).map(d => d.args));
  assert.ok(plants[0].length > 3);
  assert.deepEqual(plants[0].map(a => a.slice(4)), plants[1].map(a => a.slice(4)));
  assert.ok(plants[0].some((a, i) => a[0] !== plants[1][i][0]));
  const steep = render(false, 960, 540, 0, 350, 0, true, -.9);
  assert.ok(!steep.draws.some(d => d.image === steep.art.cedar && d.args[1] === 440));
});

test('the forest cut follows the solver contour, with stable rock and a compact soil lip', () => {
  for (const slope of [-1.7, 0, .85]) {
    for (const camera of [-71, 0, 103]) {
      const { draws, art, clips, options, transforms } = render(false, 390, 844, camera, 370, 0, true, slope);
      const { contour, scale, h } = options;
      assert.deepEqual(clips, [[[contour[0].x, h + 1], ...contour.map(p => [p.x, p.y]), [contour[1].x, h + 1]]]);
      const rocks = draws.filter(d => d.image === art.cedar && d.args[1] === 40);
      assert.ok(rocks.length > 0 && rocks.length <= 20);
      const tread = draws.filter(d => d.image === art.cedar && d.args[1] === 0);
      assert.ok(tread.length > 0);
      assert.ok(tread.every(({ args }) => args[5] === 0 && args[7] <= scale * 3));
      assert.deepEqual(transforms, [[1, (contour[1].y - contour[0].y) / (contour[1].x - contour[0].x), 0, 1, contour[0].x, contour[0].y]]);
    }
  }
});


test('a tall forest shoulder can frame the valley, keeping solid rock below every tyre position', () => {
  const floor = (x: number) => Math.min(360, Math.max(200, 200 + (210 - x) * 1.5));
  const openings = [0, 13].map(camera => {
    const worldOffset = camera * 5;
    const ground = (x: number) => floor(x + worldOffset);
    const { clips } = render(false, 390, 600, camera, 300, 0, true, 0, ground);
    const opening = clips[0].slice(4);
    assert.ok(opening.length > 10);
    for (const [x, y] of opening) assert.ok(y >= ground(x) + 6.5 * 5);
    return opening.map(([x, y]) => [x + worldOffset, y]);
  });
  assert.deepEqual(openings[0], openings[1]);
});

test('later natural chapters render their own soil texture under the original contact edge', () => {
  const { art, draws, clips } = render(false, 667, 375, 80, 200);
  assert.ok(draws.some(d => d.image === art.soil && d.args[1] === 0));
  assert.ok(draws.some(d => d.image === art.edge && d.args[1] === 3));
  assert.equal(clips.length, 1);
});
