import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Session } from '../src/session.ts';
import { heightAt } from '../src/tracks.ts';
import opening from '../src/scenery/redesign/forest-opening.json' with { type: 'json' };
import { Renderer } from '../src/renderer.ts';
import { Physics } from '../src/physics.ts';
import { Scheduler } from '../src/scheduler.ts';
import { RenderMotion } from '../src/render-motion.ts';
import { loadSourceTracks, type Track } from '../src/tracks.ts';
import { rigParts, type Art } from '../src/art.ts';

import { archive, tracks } from './fixtures/courses.ts';
const viewports = [[1280, 720], [390, 844], [360, 800], [667, 375]];

// A command sink checks geometry only. It neither rasterizes nor verifies browser layout.
function numericCommand(...args: unknown[]): void {
  for (const argument of args) {
    if (typeof argument === 'number') assert.ok(Number.isFinite(argument), 'finite canvas coordinate');
  }
}
const context = new Proxy<Record<string, unknown>>({}, {
  get(target, key: string) {
    if (key === 'createLinearGradient') return (...args: unknown[]) => {
      numericCommand(...args);
      return { addColorStop: numericCommand };
    };
    return target[key] ?? numericCommand;
  },
});
Object.defineProperty(globalThis, 'window', {
  configurable: true, value: { devicePixelRatio: 1, matchMedia: () => ({ matches: false }) },
});
Object.defineProperty(globalThis, 'document', {
  configurable: true, value: { createElement: () => ({ width: 1, height: 1, getContext: () => context }) },
});
const image = { width: 1536, height: 1536 };
const art = Object.fromEntries(rigParts.map(key => [key, image])) as unknown as Art;

function fixture(width: number, height: number) {
  const canvas = { clientWidth: width, clientHeight: height, width, height, getContext: () => context };
  const renderer = new Renderer(canvas as unknown as HTMLCanvasElement, art, {
    riders: new Map(),
    environments: Array.from({ length: 10 }, () => ({
      background: image as HTMLImageElement, near: image as HTMLImageElement,
      rock: image as HTMLImageElement, soil: image as HTMLImageElement,
      gravel: image as HTMLImageElement, edge: image as HTMLImageElement,
    })),
    effects: { contact: image as HTMLImageElement, verge: image as HTMLImageElement, finish: Array(3).fill(image) },
  });
  return { renderer, canvas };
}

function projection(renderer: Renderer, x: number, y: number) {
  // Inspect the actual renderer projection without copying its camera calculation.
  return Reflect.get(renderer, 'screen').call(renderer, { x, y }) as { x: number; y: number };
}

test('flat road sits lower while a visible descent keeps its landing margin', () => {
  for (const [width, height] of viewports) {
    const { renderer } = fixture(width, height);
    const initial = new Physics(archive, tracks[0]).bodies;
    const bodies = initial.map(body => ({ ...body, x: body.x - initial[0].x, y: body.y - initial[0].y + 5 }));
    const flat: Track = { ...tracks[1], points: [{ x: -1000, y: 0 }, { x: 1000, y: 0 }] };
    renderer.draw(flat, bodies, 0);
    const road = projection(renderer, 0, 0);
    assert.ok(road.y >= height * .74 - 1e-8 && road.y <= height * .76 + 1e-8, 'all courses share the approved 74–76% composition');
    const scale = Reflect.get(renderer, 'scale') as number;
    const baseline = Reflect.get(renderer, 'anchorY') as number;
    const drop = (height * .89 - baseline) / scale;
    const downhill: Track = { ...flat, points: [{ x: -1000, y: 0 }, { x: 0, y: 0 }, { x: 12, y: -drop }, { x: 1000, y: -drop }] };
    renderer.reset();
    renderer.draw(downhill, bodies, 0);
    assert.ok(projection(renderer, 12, -drop).y <= height * .90 + 1e-8, 'landing stays above the bottom 10%');
    assert.ok(projection(renderer, 0, 0).y < road.y, 'descent reduces the downward framing adjustment');
    const narrowDip: Track = { ...flat, points: [{ x: -1000, y: 0 }, { x: 11.9, y: 0 }, { x: 12, y: -drop }, { x: 12.1, y: 0 }, { x: 1000, y: 0 }] };
    renderer.reset();
    renderer.draw(narrowDip, bodies, 0);
    assert.ok(projection(renderer, 12, -drop).y <= height * .90 + 1e-8, 'a narrow authored dip cannot be skipped between samples');
  }
});

test('a broad hillside reveals more scenery without zooming the bike or hiding an upcoming landing', () => {
  for (const [width, height] of viewports) {
    const { renderer } = fixture(width, height);
    const initial = new Physics(archive, tracks[0]).bodies;
    const bodies = initial.map(body => ({ ...body, x: body.x - initial[0].x, y: body.y - initial[0].y + 5 }));
    const flat: Track = { ...tracks[81], points: [{ x: -1000, y: 0 }, { x: 1000, y: 0 }] };
    renderer.draw(flat, bodies, 0);
    const road = () => projection(renderer, 0, 0).y;
    const flatRoad = road(), scale = Reflect.get(renderer, 'scale') as number;
    const rise = height / scale;
    const bank = { ...flat, points: [{ x: -1000, y: 0 }, { x: 4, y: 0 }, { x: 12, y: rise }, { x: 1000, y: rise }] };
    renderer.reset();
    renderer.draw(bank, bodies, 0);
    assert.ok(road() > flatRoad + height * .015 && road() <= height * .845 + 1e-8, 'bounded shift on broad hillside');
    assert.equal(Reflect.get(renderer, 'scale'), scale, 'tire diameter at the same viewport');
    const dip = (flatRoad - height * .9) / scale;
    const landing = { ...bank, points: [...bank.points.slice(0, 3), { x: 21.9, y: rise }, { x: 22, y: dip },
      { x: 22.1, y: rise }, bank.points[3]] };
    renderer.reset();
    renderer.draw(landing, bodies, 0);
    assert.ok(projection(renderer, 22, dip).y <= height * .90 + 1e-8, 'narrow landing limits framing on the entire bank');
    const tooth = { ...flat, points: [flat.points[0], { x: 11.9, y: 0 }, { x: 12, y: rise * 3 },
      { x: 12.1, y: 0 }, flat.points[1]] };
    renderer.reset();
    renderer.draw(tooth, bodies, 0);
    assert.equal(road(), flatRoad, 'an isolated peak cannot move the whole frame');
    const ahead = (width - projection(renderer, 0, 0).x) / scale;
    const cliff = { ...bank, points: [bank.points[0], { x: 10, y: 0 }, { x: 18, y: rise }, { x: ahead + 2, y: rise },
      { x: ahead + 5, y: dip }, { x: 1000, y: dip }] };
    renderer.reset();
    for (let x = -20; x <= 8; x++) {
      renderer.advance(15, true);
      renderer.draw(cliff, bodies.map(body => ({ ...body, x: body.x + x })), 0);
      if (x >= 5) assert.ok(projection(renderer, ahead + 5, dip).y <= height * .9 + 1e-8,
        'the vertical follow transition also clears the landing when it first appears');
    }
  }
});

test('camera exposes forward and reverse route and keeps all 100 native spawns below its numeric headroom bound', () => {
  for (const [width, height] of viewports) {
    const { renderer } = fixture(width, height);
    for (const track of tracks) {
      const bodies = new Physics(archive, track).bodies;
      renderer.reset();
      renderer.draw(track, bodies, 0);
      const center = projection(renderer, bodies[0].x, bodies[0].y);
      const forward = projection(renderer, bodies[0].x + (width > height ? 80 : 40), bodies[0].y);
      const reverse = projection(renderer, bodies[0].x - (width > height ? 28 : 14), bodies[0].y);
      const head = projection(renderer, bodies[0].x, bodies[0].y + 7);
      assert.ok(center.x > 0 && center.x < width, `level ${track.id}: rider in frame`);
      assert.ok(forward.x <= width, `level ${track.id}: anticipation distance`);
      assert.ok(reverse.x >= 0, `level ${track.id}: reverse distance`);
      assert.ok(head.y >= Math.min(160, height * .32) - 1e-8, `level ${track.id}: headroom`);
    }
  }
});

test('camera remains steady while stopped and paused, tracks reverse motion, and recovers after a high jump', () => {
  const { renderer } = fixture(390, 844);
  const track = tracks[0];
  const bodies = new Physics(archive, track).bodies;
  renderer.draw(track, bodies, 0);
  const original = projection(renderer, bodies[0].x, bodies[0].y);
  for (let frame = 0; frame < 30; frame++) {
    renderer.advance(16, true);
    renderer.draw(track, bodies, 0);
    assert.deepEqual(projection(renderer, bodies[0].x, bodies[0].y), original);
  }
  const reversing = bodies.map(body => ({ ...body, x: body.x - 20 }));
  renderer.draw(track, reversing, 0);
  assert.equal(projection(renderer, reversing[0].x, reversing[0].y).x, original.x);
  const airborne = bodies.map(body => ({ ...body, y: body.y + 120 }));
  renderer.draw(track, airborne, 0);
  const airPosition = projection(renderer, airborne[0].x, airborne[0].y);
  assert.ok(projection(renderer, airborne[0].x, airborne[0].y + 7).y >= 160 - 1e-8);
  renderer.advance(1000, false);
  renderer.draw(track, airborne, 0);
  assert.deepEqual(projection(renderer, airborne[0].x, airborne[0].y), airPosition);
  for (let frame = 0; frame < 120; frame++) {
    renderer.advance(16, true);
    renderer.draw(track, bodies, 0);
  }
  assert.ok(Math.abs(projection(renderer, bodies[0].x, bodies[0].y).y - original.y) < .01);
});

test('resize and retry discard previous camera height and match a fresh renderer', () => {
  const { renderer, canvas } = fixture(390, 844);
  const track = tracks[0];
  const bodies = new Physics(archive, track).bodies;
  renderer.draw(track, bodies.map(body => ({ ...body, y: body.y + 120 })), 0);
  for (const [width, height] of viewports) {
    renderer.advance(1000, false);
    canvas.clientWidth = width;
    canvas.clientHeight = height;
    renderer.draw(track, bodies, 0);
    assert.equal(canvas.width, width);
    assert.equal(canvas.height, height);
    const fresh = fixture(width, height).renderer;
    fresh.draw(track, bodies, 0);
    assert.deepEqual(projection(renderer, bodies[0].x, bodies[0].y), projection(fresh, bodies[0].x, bodies[0].y));
    renderer.draw(track, bodies.map(body => ({ ...body, y: body.y + 120 })), 0);
    renderer.reset();
    renderer.draw(track, bodies, 0);
    assert.deepEqual(projection(renderer, bodies[0].x, bodies[0].y), projection(fresh, bodies[0].x, bodies[0].y));
  }
});


test('camera clears an overlapping desktop timer at native spawn and synthetic high jump', () => {
  const { renderer } = fixture(1280, 720);
  const track = tracks[0];
  const bodies = new Physics(archive, track).bodies;
  const timer = { left: 30, right: 350, top: 117, bottom: 230 };
  for (const rise of [0, 120]) {
    const pose = bodies.map(body => ({ ...body, y: body.y + rise }));
    renderer.draw(track, pose, 0, [timer]);
    assert.ok(projection(renderer, pose[0].x, pose[0].y + 7).y >= timer.bottom + 12 - 1e-8);
    assert.ok(projection(renderer, pose[0].x + 80, pose[0].y).x <= 1280);
  }
  renderer.reset();
  renderer.draw(track, bodies, 0, [{ ...timer, left: 800, right: 1000 }]);
  const fresh = fixture(1280, 720).renderer;
  fresh.draw(track, bodies, 0);
  assert.deepEqual(projection(renderer, bodies[0].x, bodies[0].y), projection(fresh, bodies[0].x, bodies[0].y));
});


test('track 49 free fall has no alternating screen rebounds between native batches at 60 and 120 Hz', () => {
  const measure = (hz: number, interpolate: boolean) => {
    const track = loadSourceTracks(archive)[48];
    const physics = new Physics(archive, track);
    const scheduler = new Scheduler();
    const motion = new RenderMotion(physics.bodies, physics.core.riderPose);
    const { renderer } = fixture(1280, 720);
    let previousY = 0;
    let legacyRemainder = 0;
    let maximumRebound = 0;
    for (let frame = 0; frame < hz; frame++) {
      renderer.advance(1000 / hz, true);
      const step = () => {
        const observation = physics.step({ throttle: 0, lean: 0 });
        assert.equal(observation.wheelContact, false, 'fixture stays in free fall');
      };
      if (interpolate) {
        scheduler.advance(1000 / hz, step, () => motion.capture(physics.bodies, physics.core.riderPose));
      } else {
        legacyRemainder += 1000 / hz;
        while (legacyRemainder >= 30) {
          legacyRemainder -= 30;
          step();
          step();
        }
      }
      const scene = interpolate ? motion.sample(scheduler.fraction)
        : { bodies: physics.bodies, pose: physics.core.riderPose };
      renderer.draw(track, scene.bodies, scene.pose);
      const y = projection(renderer, scene.bodies[0].x, scene.bodies[0].y).y;
      if (frame > hz * .15) maximumRebound = Math.max(maximumRebound, previousY - y);
      previousY = y;
    }
    return maximumRebound;
  };
  assert.ok(measure(60, false) > 1, 'negative control reproduces the old sawtooth');
  for (const hz of [60, 120]) assert.ok(measure(hz, true) < 1e-8, `${hz} Hz: no upward rebound`);
});


test('pixel effects freeze on pause, expire on active time, clear on retry and respect reduced motion', () => {
  const { renderer } = fixture(390, 844);
  const track = tracks[0];
  const bodies = new Physics(archive, track).bodies;
  renderer.observe(bodies, 6, track);
  const moved = bodies.map(body => ({ ...body, x: body.x + 1 }));
  renderer.advance(60, true);
  renderer.observe(moved, 6, track);
  assert.equal(Reflect.get(renderer, 'particles').length, 2);
  const time = Reflect.get(renderer, 'time');
  renderer.advance(5000, false);
  assert.equal(Reflect.get(renderer, 'time'), time, 'flag and dust use a paused clock');
  assert.equal(Reflect.get(renderer, 'particles').length, 2);
  for (let frame = 0; frame < 6; frame++) renderer.advance(90, true);
  assert.equal(Reflect.get(renderer, 'particles').length, 0);
  renderer.observe(bodies, 6, track);
  assert.equal(Reflect.get(renderer, 'particles').length, 2);
  Reflect.get(renderer, 'reducedMotion').matches = true;
  const reducedTime = Reflect.get(renderer, 'time');
  renderer.advance(60, true);
  renderer.observe(moved, 6, track);
  assert.equal(Reflect.get(renderer, 'particles').length, 0);
  assert.equal(Reflect.get(renderer, 'time'), reducedTime);
  renderer.reset();
  assert.equal(Reflect.get(renderer, 'time'), 0);
  assert.equal(Reflect.get(renderer, 'previousBodies'), undefined);
});

test('both tires wait for ground contact and their spray begins on the actual incline in reverse', () => {
  const { renderer } = fixture(390, 844);
  const track = { ...tracks[0], points: [{ x: -20, y: -20 }, { x: 20, y: 20 }] };
  const bodies = new Physics(archive, tracks[0]).bodies.map(body => ({ ...body, x: 0, y: 3 }));
  renderer.observe(bodies, 6, track);
  renderer.advance(90, true);
  renderer.observe(bodies, 6, track);
  assert.equal(Reflect.get(renderer, 'particles').length, 0, 'stationary tires');
  const airborne = bodies.map(body => ({ ...body, x: 1, angle: -1 }));
  renderer.observe(airborne, 0, track);
  assert.equal(Reflect.get(renderer, 'particles').length, 0, 'spinning in flight');
  renderer.observe(bodies, 4, track);
  const [particle] = Reflect.get(renderer, 'particles');
  assert.equal(Reflect.get(renderer, 'particles').length, 1, 'only the rear is grounded');
  assert.equal(particle.direction, -1);
  assert.deepEqual([particle.x, particle.y], [1.5, 1.5]);
  assert.equal(particle.slope, -Math.PI / 4);
});

test('native throttle in each chapter draws its surface material from the contact atlas', () => {
  const rows = new Set<number>();
  const contactSheet = {} as HTMLImageElement;
  const { renderer } = fixture(1280, 720);
  Reflect.get(renderer, 'campaign').effects.contact = contactSheet;
  context.drawImage = (source: unknown, ...args: number[]) => {
    if (source === contactSheet) rows.add(args[1] / 28);
  };
  try {
    for (let chapter = 0; chapter < 10; chapter++) {
      const track = tracks[chapter * 10], physics = new Physics(archive, track);
      renderer.reset();
      rows.clear();
      for (let step = 0; step < 500 && rows.size === 0; step++) {
        renderer.advance(15, true);
        physics.step({ throttle: 1, lean: 0 });
        renderer.observe(physics.bodies, physics.core.wheelContactMask, track);
        renderer.draw(track, physics.bodies, 0);
      }
      assert.deepEqual([...rows], [chapter === 0 ? 2 : chapter]);
    }
  } finally {
    delete context.drawImage;
  }
});

test('airborne landings and crashes produce distinct bounded effects on the active clock', () => {
  const { renderer } = fixture(390, 844);
  const track = tracks[0];
  const spawn = new Physics(archive, track).bodies;
  renderer.observe(spawn, 6, track);
  for (let step = 1; step <= 10; step++) {
    renderer.advance(15, true);
    renderer.observe(spawn.map(body => ({ ...body, x: body.x + step * .4, y: body.y - step * .25 })), 0, track);
  }
  const landed = spawn.map(body => ({ ...body, x: body.x + 4, y: body.y - 2.5 }));
  renderer.observe(landed, 2, track);
  const landing = Reflect.get(renderer, 'impact');
  assert.equal(landing.crash, false);
  renderer.observe(landed, 6, track);
  assert.equal(Reflect.get(renderer, 'impact'), landing, 'second wheel does not double burst');
  renderer.observe(landed, 6, track, true);
  assert.equal(renderer.crashAnimating, true);
  const crash = Reflect.get(renderer, 'impact');
  renderer.observe(landed, 6, track, true);
  assert.equal(Reflect.get(renderer, 'impact'), crash);
  renderer.advance(5000, false);
  assert.equal(renderer.crashAnimating, true, 'hidden time does not consume the effect');
  for (let frame = 0; frame < 5; frame++) renderer.advance(90, true);
  assert.equal(renderer.crashAnimating, false);
  renderer.reset();
  Reflect.get(renderer, 'reducedMotion').matches = true;
  renderer.observe(landed, 6, track, true);
  assert.equal(renderer.crashAnimating, false);
});

test('dense screens cap backing pixels with consistent CSS projections', () => {
  window.devicePixelRatio = 3;
  try {
    for (const [width, height] of [[390, 844], [1366, 1024], [3840, 2160]]) {
      const { canvas, renderer } = fixture(width, height);
      const bodies = new Physics(archive, tracks[0]).bodies;
      renderer.draw(tracks[0], bodies, 0);
      assert.ok(canvas.width * canvas.height <= 1600 * 900 + canvas.width + canvas.height);
      assert.equal(projection(renderer, bodies[0].x, bodies[0].y).x, width * .26);
      if (width === 390) assert.equal(canvas.width, width * 2);
      if (width === 3840) assert.deepEqual([canvas.width, canvas.height], [1280, 720]);
    }
  } finally {
    window.devicePixelRatio = 1;
  }
});

// Bounds checks prove coverage of the finite canvas, not the visual quality of its pixels.
test('course 01 keeps upcoming landings visible and the mountainside covers the ride and reverse cameras', () => {
  const png = readFileSync(new URL('../src/scenery/redesign/forest-opening.png', import.meta.url));
  const right = opening.left + png.readUInt32BE(16) / opening.pixelsPerUnit;
  const bottom = opening.top - png.readUInt32BE(20) / opening.pixelsPerUnit;
  const track = tracks[0];
  for (const [width, height] of [...viewports, [844, 390], [820, 1180], [2560, 1080]]) {
    const { renderer } = fixture(width, height);
    const covered = (label: string) => {
      assert.ok(projection(renderer, opening.left, 0).x <= 0, `${width}×${height} ${label}: left edge outside view`);
      assert.ok(projection(renderer, right, 0).x >= width, `${width}×${height} ${label}: right edge outside view`);
      assert.ok(projection(renderer, 0, bottom).y >= height, `${width}×${height} ${label}: bottom edge outside view`);
    };
    const physics = new Physics(archive, track);
    const session = new Session(tracks.length);
    session.selectLevel(0);
    for (let step = 0; step < 2000 && session.simulating; step++) {
      // Scheduler spaces authoritative steps 15 ms apart; no alternate solver is used.
      renderer.advance(15, true);
      session.tick(physics.step({ throttle: 1, lean: 0 }));
      renderer.draw(track, physics.bodies, 0);
      covered(`native step ${step}`);
      for (const vertex of track.points) {
        if (vertex.x < physics.bodies[0].x || vertex.x > track.finishX) continue;
        const screen = projection(renderer, vertex.x, vertex.y);
        if (screen.x > width) break;
        const limit = screen.x <= width * .60 ? .92 : .96;
        assert.ok(screen.y <= height * limit, `${width}×${height} step ${step}: upcoming landing visible`);
      }
    }
    assert.equal(session.phase, 'finished', 'coverage includes the real finish');
    // Synthetic grounded camera positions exercise reverse inspection, not completed rides.
    const spawn = new Physics(archive, track).bodies;
    for (const x of [-95, -75, -50]) {
      const bodies = spawn.map(body => ({ ...body, x: body.x - spawn[0].x + x,
        y: body.y - spawn[0].y + heightAt(track, x) + 5 }));
      renderer.reset();
      renderer.draw(track, bodies, 0);
      covered(`reverse x=${x}`);
    }
  }
});

test('the opening trail matches the original flat-road framing across orientations', () => {
  for (const [width, height] of viewports) {
    const { renderer } = fixture(width, height);
    const initial = new Physics(archive, tracks[0]).bodies;
    const bodies = initial.map(body => ({ ...body, x: body.x - initial[0].x, y: body.y - initial[0].y + 5 }));
    const flat: Track = { ...tracks[0], points: [{ x: -1000, y: 0 }, { x: 1000, y: 0 }] };
    renderer.draw(flat, bodies, 0);
    const road = projection(renderer, 0, 0);
    assert.ok(road.y >= height * .74 - 1e-8 && road.y <= height * .76 + 1e-8);
  }
});

test('native wheel contact selects verge release frames in each chapter on the gameplay renderer', () => {
  const atlas = {} as HTMLImageElement;
  const { renderer } = fixture(390, 844);
  Reflect.get(renderer, 'campaign').effects.verge = atlas;
  const releases = new Set<number>();
  context.drawImage = (image: unknown, sx: number, sy: number) => {
    if (image === atlas && sy >= 8 * 40) releases.add(Math.floor(sx / 96));
  };
  const courses = [1, 11, 21, 31, 42, 51, 61, 71, 82, 91];
  try {
    for (const [chapter, id] of courses.entries()) {
      const track = tracks[id - 1];
      const material = chapter === 0 ? 2 : chapter;
      releases.clear();
      for (const lean of [0, -1, 1]) {
        const physics = new Physics(archive, track);
        renderer.reset();
        for (let tick = 0; tick < 1000 && !releases.has(material); tick++) {
          const observation = physics.step({ throttle: 1, lean });
          const crashed = observation.status === 3 || observation.status === 5;
          renderer.advance(20, true);
          renderer.observe(physics.bodies, physics.core.wheelContactMask, track, crashed);
          renderer.draw(track, physics.bodies, 0);
          if (crashed || observation.status === 1 || observation.status === 2) break;
        }
        if (releases.has(material)) break;
      }
      assert.ok(releases.has(material), `native course ${id} drew a material release on the phone canvas`);
    }
  } finally {
    delete context.drawImage;
  }
});
