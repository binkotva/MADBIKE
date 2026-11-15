import test from 'node:test';
import assert from 'node:assert/strict';
import { LoadingRider } from '../src/loading-rider.ts';
import { drawRiderPreview, type DecorativeCity } from '../src/campaign-art.ts';
import { rigParts, type RigArt } from '../src/art.ts';

test('loading preview draws the supplied skin, animates, suspends and releases its only loop', async t => {
  const originals = new Map(['window', 'document', 'requestAnimationFrame', 'cancelAnimationFrame', 'ResizeObserver']
    .map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  t.after(() => {
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  });
  const media = Object.assign(new EventTarget(), { matches: false });
  const document = Object.assign(new EventTarget(), { hidden: false });
  const callbacks = new Map<number, FrameRequestCallback>();
  let nextId = 0;
  let resize = () => {};
  let visible = true;
  let disconnected = false;
  const globals = {
    ResizeObserver: class {
      constructor(callback: () => void) { resize = callback; }
      observe() {}
      disconnect() { disconnected = true; }
    },
    window: { matchMedia: () => media }, document,
    requestAnimationFrame: (callback: FrameRequestCallback) => {
      callbacks.set(++nextId, callback);
      return nextId;
    },
    cancelAnimationFrame: (id: number) => { callbacks.delete(id); },
  };
  for (const [key, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, key, { configurable: true, value });
  }
  const images: unknown[] = [];
  const rotations: number[] = [];
  let draws = 0;
  const context = new Proxy({}, {
    get: (_, key) => key === 'drawImage' ? (source: unknown) => { images.push(source); }
      : key === 'rotate' ? (angle: number) => { rotations.push(angle); }
      : key === 'clearRect' ? () => { draws++; } : () => {},
  });
  const canvas = { width: 720, height: 360, getContext: () => context, getClientRects: () => visible ? [{}] : [] } as unknown as HTMLCanvasElement;
  const art = Object.fromEntries(rigParts.map(key =>
    [key, { key, width: 1536, height: 1536 }])) as unknown as RigArt;
  let resolveCity!: (city: DecorativeCity) => void;
  const cityReady = new Promise<DecorativeCity>(resolve => { resolveCity = resolve; });
  const preview = new LoadingRider(canvas, { loadCity: () => cityReady });
  const tick = (now: number) => {
    assert.equal(callbacks.size, 1, 'one live animation callback');
    const [id, callback] = [...callbacks][0];
    callbacks.delete(id);
    callback(now);
  };
  preview.start(art);
  assert.ok(images.includes(art.helmet), 'supplied helmet layer');
  assert.ok(images.includes(art.forearm), 'supplied limb layer');
  const city = { background: { width: 1672, height: 470 }, road: { width: 1672, height: 470 } } as DecorativeCity;
  images.length = 0;
  resolveCity(city);
  await cityReady;
  assert.equal(images[0], city.background);
  assert.ok(images.indexOf(city.road) < images.indexOf(art.helmet), 'independent rider renders above city');
  const staticRotations = rotations.splice(0);
  tick(100);
  rotations.length = 0;
  const beforeSkipped = draws;
  tick(116);
  assert.equal(draws, beforeSkipped, 'decorative drawing skips excess display frames');
  tick(134);
  assert.notDeepEqual(rotations, staticRotations, 'wheel and rider pose animate');
  const budgetStart = draws;
  for (let frame = 1; frame <= 120; frame++) tick(134 + frame * 1000 / 120);
  assert.ok(draws - budgetStart >= 29 && draws - budgetStart <= 30, '120 Hz display draws decoration at 30 Hz');
  rotations.length = 0;
  drawRiderPreview(canvas, art, 1034, city);
  const expectedPose = rotations.splice(0);
  resize();
  assert.deepEqual(rotations, expectedPose, 'skipped draws preserve elapsed animation time');
  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(callbacks.size, 0);
  document.hidden = false;
  document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(callbacks.size, 1);
  media.matches = true;
  media.dispatchEvent(new Event('change'));
  assert.equal(callbacks.size, 0, 'reduced motion has a static selected rider');
  media.matches = false;
  media.dispatchEvent(new Event('change'));
  assert.equal(callbacks.size, 1);
  visible = false;
  resize();
  assert.equal(callbacks.size, 0, 'CSS-hidden canvas stops its loop');
  visible = true;
  resize();
  assert.equal(callbacks.size, 1, 'revealed canvas resumes one loop');
  preview.stop();
  assert.equal(disconnected, true);
  const stoppedDraws = draws;
  document.dispatchEvent(new Event('visibilitychange'));
  media.dispatchEvent(new Event('change'));
  preview.start(art);
  assert.equal(callbacks.size, 0, 'late completion cannot restart a disposed preview');
  assert.equal(draws, stoppedDraws);
  const lateCity = new Promise<DecorativeCity>(resolve => { resolveCity = resolve; });
  const late = new LoadingRider(canvas, { loadCity: () => lateCity });
  late.start(art);
  late.stop();
  const beforeLate = draws;
  resolveCity(city);
  await lateCity;
  assert.equal(draws, beforeLate, 'late city cannot repaint a disposed preview');
  assert.equal(callbacks.size, 0);
  const failed = new LoadingRider(canvas, { loadCity: async () => { throw new Error('Image unavailable'); } });
  failed.start(art);
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(callbacks.size, 1, 'asset failure retains the existing rider loop');
  failed.stop();
});

test('day scene fills portrait and landscape with separate scrolling layers and intact fallback rider', () => {
  const city = { background: { width: 1672, height: 470 }, road: { width: 1672, height: 470 } } as DecorativeCity;
  const art = Object.fromEntries(rigParts.map(key => [key, { width: 371, height: 265 }])) as unknown as RigArt;
  for (const [width, height] of [[360, 800], [667, 375], [200, 200]]) {
    const calls: unknown[][] = [];
    const context = new Proxy({}, { get: (_, key) => key === 'drawImage'
      ? (...args: unknown[]) => calls.push(args) : () => {} });
    const canvas = { width, height, getContext: () => context } as unknown as HTMLCanvasElement;
    drawRiderPreview(canvas, art, 0, city, true);
    const background = calls.filter(call => call[0] === city.background);
    assert.equal(background[0][2], 0);
    assert.equal(background[0][4], 400);
    const ground = height * .65;
    const road = calls.filter(call => call[0] === city.road);
    assert.equal(road[0][6], ground);
    const lastRoad = road.at(-1)!;
    assert.ok(Number(lastRoad[6]) + Number(lastRoad[8]) >= height);
    const firstX = background[0][5];
    calls.length = 0;
    drawRiderPreview(canvas, art, 1000, city, true);
    assert.notEqual(calls[0][5], firstX, 'city moves independently');
    calls.length = 0;
    drawRiderPreview(canvas, art);
    assert.ok(calls.some(call => call[0] === art.helmet), 'fallback retains selected skin');
    assert.ok(calls.every(call => call[0] !== city.background && call[0] !== city.road));
  }
});


test('window scene covers its owner while preserving the rider slot and hiding a collapsed slot', () => {
  const city = { background: { width: 1672, height: 470 }, road: { width: 1672, height: 470 } } as DecorativeCity;
  const art = Object.fromEntries(rigParts.map(key => [key, { width: 371, height: 265 }])) as unknown as RigArt;
  for (const [width, height] of [[328, 460], [635, 280]]) {
    const calls: unknown[][] = [];
    const transforms: number[][] = [];
    const overlays: number[][] = [];
    const context = new Proxy({}, { get: (_, key) => key === 'drawImage'
      ? (...args: unknown[]) => calls.push(args)
      : key === 'translate' ? (...args: number[]) => transforms.push(args)
      : key === 'fillRect' ? (...args: number[]) => overlays.push(args) : () => {} });
    const canvas = { width, height, getContext: () => context } as unknown as HTMLCanvasElement;
    const slot = { x: 24, y: 160, width: 200, height: 128 };
    drawRiderPreview(canvas, art, 0, city, true, slot);
    assert.deepEqual(overlays, [[0, 0, width, height]], 'readability overlay covers the entire window');
    assert.equal(transforms[0][0], slot.x + slot.width / 2, 'rider stays in its layout slot');
    const backgrounds = calls.filter(call => call[0] === city.background);
    assert.equal(Math.abs(Number(backgrounds[0][5])), 0);
    const lastBackground = backgrounds.at(-1)!;
    assert.ok(Number(lastBackground[5]) + Number(lastBackground[7]) >= width);
    const lastRoad = calls.filter(call => call[0] === city.road).at(-1)!;
    assert.ok(Number(lastRoad[6]) + Number(lastRoad[8]) >= height);
    assert.ok(calls.some(call => call[0] === art.helmet));
    calls.length = 0;
    drawRiderPreview(canvas, art, 0, city, true, { x: 0, y: 0, width: 0, height: 0 });
    assert.ok(calls.some(call => call[0] === city.background), 'compact panels retain the city');
    assert.ok(calls.every(call => call[0] !== art.helmet), 'compact panels keep their existing hidden rider');
  }
});
