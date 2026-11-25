import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { tracks } from './fixtures/courses.ts';
import { heightAt } from '../src/tracks.ts';
import { drawPixelEnvironment, type PixelEnvironment } from '../src/pixel-environment.ts';
import type { EnvironmentOptions } from '../src/art.ts';
import type { RoadArt } from '../src/road-shelf.ts';
import opening from '../src/scenery/redesign/forest-opening.json' with { type: 'json' };

const openingPng = readFileSync(new URL('../src/scenery/redesign/forest-opening.png', import.meta.url));
const openingWidth = openingPng.readUInt32BE(16), openingHeight = openingPng.readUInt32BE(20);

function image(width: number, height: number): HTMLImageElement {
  return { width, height } as HTMLImageElement;
}

function render(city: boolean, w: number, h: number, camera: number, groundY: number, elapsedMs = 0, cedar = false, slope = 0, groundAt?: (x: number) => number, atmosphereTheme?: string, trackId?: number, geometry?: Partial<EnvironmentOptions>, life = false, roadArt?: RoadArt) {
  const draws: { image: unknown; args: number[]; opacity: number; transform: number[]; clip: number[][] }[] = [];
  const fills: number[][] = [];
  const patterns: unknown[] = [];
  const gradients: { coords: number[]; stops: [number, string][] }[] = [];
  const strokes: { color: string; width: number; path: number[][] }[] = [];
  const transforms: number[][] = [];
  const scales: number[][] = [];
  const clips: number[][][] = [];
  const clipRules: (string | undefined)[] = [];
  let path: number[][] = [];
  let transform: number[] = [];
  let depth = 0;
  let activeClip: number[][] = [];
  const savedClips: number[][][] = [];
  const savedOpacity: number[] = [];
  const context = {
    imageSmoothingEnabled: true, fillStyle: '', strokeStyle: '', lineWidth: 0, globalAlpha: 1,
    save() { depth++; savedOpacity.push(this.globalAlpha); savedClips.push(activeClip); },
    restore() { depth--; this.globalAlpha = savedOpacity.pop()!; activeClip = savedClips.pop()!; },
    translate() {}, scale(...args: number[]) { scales.push(args); },
    beginPath() { path = []; }, moveTo(x: number, y: number) { path.push([x, y]); },
    lineTo(x: number, y: number) { path.push([x, y]); }, closePath() {}, fill() {}, stroke() { strokes.push({ color: this.strokeStyle, width: this.lineWidth, path: [...path] }); },
    clip(rule?: string) { clips.push(path); clipRules.push(rule); activeClip = path; },
    transform(...args: number[]) { transforms.push(args); transform = args; },
    createPattern(source: unknown) { patterns.push(source); return {}; },
    createLinearGradient(...coords: number[]) {
      const stops: [number, string][] = [];
      gradients.push({ coords, stops });
      return { addColorStop(offset: number, color: string) { stops.push([offset, color]); } };
    },
    fillRect(...args: number[]) { fills.push(args); },
    drawImage(source: unknown, ...args: number[]) { draws.push({ image: source, args, opacity: this.globalAlpha, transform, clip: activeClip }); },
  };
  const art: PixelEnvironment = {
    ...(atmosphereTheme === 'coast' ? { roadArt: { ledge: image(768, 128), site: { trackId: 37, image: image(1280, 720),
      left: 20, top: 16, width: 90, height: 50 } } } : {}),
    ...(roadArt ? { roadArt } : {}),
    ...(atmosphereTheme === 'quarry' ? { distantHaze: { color: 'rgba(179, 179, 184, .27)', ramp: [.32, .66] as const } } : {}),
    ...(life && ['alpine', 'glacier'].includes(atmosphereTheme ?? '') ? { groundCover: 'snow' as const } : {}),
    ...(life && atmosphereTheme ? { life: { image: image(128, 128), theme: atmosphereTheme } } : {}),
    ...(atmosphereTheme === 'canyon' ? { distantHaze: { color: 'rgba(206, 173, 162, .18)' }, courseMaterial: { trackId: 14, image: image(768, 480) } } : {}),
    ...(atmosphereTheme ? { atmosphere: { image: image(64, 1024), theme: atmosphereTheme } } : {}),
    background: image(1672, 470), near: image(512, 256), edge: image(256, 32),
    ...(cedar ? { background: image(836, 470), near: image(1200, 470),
      cedar: image(1024, 456), opening: image(openingWidth, openingHeight), clouds: image(710, 150), whitewater: image(160, 1600) } : {}),
    ...(city ? { city: { opaqueHeight: 400, baseColor: '#111c32', road: image(1672, 470) } }
      : { soil: image(256, 256), groundMaterial: image(768, 480), earth: '#634737' }),
  };
  const options: EnvironmentOptions = {
    w, h, camera, trackId, scale: 5, contourDistance: camera - 4 / 5, scene: city ? 7 : 0, terrainOriginX: -camera * 5, terrainOriginY: groundY,
    ground: groundAt ?? (x => groundY + slope * x), contour: groundAt ? Array.from({ length: 41 }, (_, i) => { const x = -4 + (w + 8) * i / 40; return { x, y: groundAt(x) }; })
      : [{ x: -4, y: groundY - 4 * slope }, { x: w + 4, y: groundY + (w + 4) * slope }],
    ...geometry,
  };
  drawPixelEnvironment(context as unknown as CanvasRenderingContext2D, art, options, elapsedMs);
  assert.equal(depth, 0);
  assert.equal(context.imageSmoothingEnabled, false);
  return { draws, fills, patterns, gradients, strokes, transforms, scales, clips, clipRules, art, options };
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
    const image = (city ? art.city!.road : art.groundMaterial)!;
    const road = draws.filter(draw => draw.image === image && draw.args[1] === (city ? 400 : 28));
    assert.ok(road.length > 0 && road.length < 20);
    assert.deepEqual(transforms, [[1, 0, 0, 1, -4, 500]]);
    const texel = city ? options.scale * .12 : Math.max(1, options.scale * .22);
    for (const { args } of road) {
      assert.ok(args[0] >= 0 && args[0] + args[2] <= image.width + 1e-8);
      assert.equal(args[1], city ? 400 : 28);
      assert.ok(Math.abs(args[5] + (city ? 0 : texel)) < 1e-8, 'the authored wheel row is on the solver line');
      assert.ok(args[7] <= (city ? 2 * options.scale : 96 * texel));
    }
    assert.ok(!fills.some(([x, y, width, height]) => x <= 0 && y > 0 && width >= 1920 && height > options.scale * 2));
  }
});

function calls(result: ReturnType<typeof render>, key: keyof PixelEnvironment) {
  return result.draws.filter(draw => draw.image === result.art[key]).map(draw => draw.args);
}

test('a painted outcrop stays at its own course coordinates as the camera passes it', () => {
  const sample = (track: number, camera: number) => {
    const scene = render(false, 844, 390, camera, 240, 0, false, 0, undefined, 'coast', track);
    const { ledge, site } = scene.art.roadArt!;
    const outcrop = scene.draws.filter(draw => draw.image === site!.image);
    if (outcrop.length) {
      assert.ok(scene.draws.indexOf(outcrop[0]) < scene.draws.findIndex(draw => draw.image === ledge));
    }
    return outcrop.map(draw => draw.args);
  };
  assert.deepEqual(sample(37, 0), [[100, 160, 450, 250]]);
  assert.deepEqual(sample(37, 16), [[20, 160, 450, 250]]);
  assert.deepEqual(sample(37, 140), []);
  assert.deepEqual(sample(38, 0), []);
});

test('the canyon uses the pixel sandstone shelf only on course 14', () => {
  for (const trackId of [13, 14, 15, undefined]) {
    const scene = render(false, 1280, 720, 0, 500, 0, false, .18, undefined, 'canyon', trackId);
    assert.ok(scene.fills.some(([x, y, w, h]) => x === 0 && y === 0 && w === 1280 && h === 720),
      'the dusty light belongs to the chapter');
    const main = calls(scene, 'groundMaterial');
    const variant = scene.draws.filter(draw => draw.image === scene.art.courseMaterial!.image);
    assert.equal(main.length > 0, trackId !== 14);
    assert.equal(variant.length > 0, trackId === 14);
  }
});

test('course 14 shares the full-depth canyon wall and edge; mineral seams and tread wear stay on its own route', () => {
  const roadArt = { body: image(1536, 960), ledge: image(1024, 128) };
  for (const id of [13, 14, 15]) {
    const scene = render(false, 844, 390, 0, 230, 0, false, .16, undefined, 'canyon', id, undefined, true, roadArt);
    assert.deepEqual(scene.patterns, [roadArt.body]);
    const ledge = scene.draws.findIndex(d => d.image === roadArt.ledge);
    assert.ok(ledge >= 0);
    const mineral = scene.art.courseMaterial!.image;
    const seams = scene.draws.filter(d => d.image === mineral && d.args[1] === 96);
    assert.equal(seams.length > 0, id === 14);
    assert.ok(seams.every(d => scene.draws.indexOf(d) > ledge && d.opacity > .5 && d.opacity < 1));
  }
});

test('quarry dust leaves the painted sky clear and settles across the far rock terraces', () => {
  const scene = render(false, 844, 390, 0, 305, 0, false, 0, undefined, 'quarry', 43);
  assert.equal(scene.gradients.length, 1);
  const [{ coords, stops }] = scene.gradients;
  assert.deepEqual(stops, [[0, 'transparent'], [1, 'rgba(179, 179, 184, .27)']]);
  assert.ok(coords[1] > 0 && coords[3] < 305);
});

test('canyon dust coverage narrows with grade while the underlying contact and isolated rocks remain', () => {
  const thicknesses: number[] = [];
  for (const slope of [0, .8, 2]) {
    const scene = render(false, 360, 800, 0, 160, 0, false, slope, undefined, 'canyon', 14);
    const surface = scene.draws.filter(draw => draw.image === scene.art.courseMaterial!.image);
    const chips = surface.filter(draw => draw.args[1] === 48);
    const core = surface.filter(draw => draw.args[1] === 26);
    const dust = surface.find(draw => draw.args[1] === 22);
    const texel = scene.options.scale * .22;
    assert.ok(chips.length && core.length);
    assert.ok(chips.every(d => d.args[7] === 48 * texel && d.args[5] === -26 * texel && d.opacity === 1));
    assert.ok(core.every(d => d.args[7] === 2 * texel && d.args[5] === -texel && d.opacity === 1));
    thicknesses.push(dust ? Math.max(...dust.clip.map(p => p[1])) - Math.min(...dust.clip.map(p => p[1])) : 0);
  }
  assert.ok(thicknesses[0] > thicknesses[1] && thicknesses[1] > 0);
  assert.equal(thicknesses[2], 0, 'sheer rock carries only the mineral lip and its authored chips');
});

test('snow banks taper to exposed stone on steep grades without moving the contact line', () => {
  for (const theme of ['alpine', 'glacier']) {
    const thicknesses: number[] = [];
    for (const slope of [0, .8, 1.25, 2]) {
      const scene = render(false, 360, 800, 0, 160, 0, false, slope, undefined, theme, undefined, undefined, true);
      const surface = scene.draws.filter(draw => draw.image === scene.art.groundMaterial);
      const core = surface.filter(draw => draw.args[1] === 28);
      const snow = surface.find(draw => draw.args[1] === 18);
      const texel = scene.options.scale * .22;
      assert.ok(core.length);
      assert.ok(core.every(draw => draw.args[5] === -texel && draw.args[7] === 2 * texel));
      if (snow) {
        assert.equal(snow.args[3], 16);
        assert.equal(snow.args[5], -8 * texel);
        assert.ok(snow.clip.every(([, y]) => Math.abs(y) <= 8 * texel));
      }
      thicknesses.push(snow ? Math.max(...snow.clip.map(p => p[1])) - Math.min(...snow.clip.map(p => p[1])) : 0);
    }
    assert.ok(thicknesses[0] > thicknesses[1] && thicknesses[1] > 0);
    assert.deepEqual(thicknesses.slice(2), [0, 0]);
  }
});

test('four upright cloud banks drift independently while the stationary landscape stays fixed', () => {
  for (const [w, h] of [[390, 844], [844, 390], [1920, 1080]]) {
    for (const camera of [-2210, 0, 5530]) {
      const still = render(false, w, h, camera, h, 0, true);
      const later = render(false, w, h, camera, h, 6000, true);
      const back = calls(still, 'background');
      const clouds = calls(still, 'clouds');
      const [left, top, width, height] = back[0];
      const sx = width / 836, sy = height / 470;
      assert.deepEqual(still.scales, []);
      assert.deepEqual(clouds.map(c => c.slice(0, 4)), [[24, 28, 225, 58], [286, 14, 110, 34],
        [442, 61, 110, 34], [592, 99, 92, 33]]);
      const moved = calls(later, 'clouds');
      assert.equal(moved.length, clouds.length);
      const drifts = clouds.map((before, index) => {
        const after = moved[index];
        const [bx, by, bw, bh] = before;
        assert.deepEqual(before.slice(4), [Math.round(left + (126 + bx) * sx), Math.round(top + by * sy), bw * sx, bh * sy]);
        assert.deepEqual(after.slice(0, 4), before.slice(0, 4));
        assert.deepEqual(after.slice(5), before.slice(5));
        return after[4] - before[4];
      });
      assert.ok(drifts.every(d => d > 0 && d < width * .1), 'all four banks drift at rest');
      assert.equal(new Set(drifts).size, 4, 'banks do not move as one rigid panorama');
      assert.deepEqual(calls(still, 'background'), calls(later, 'background'));
      assert.deepEqual(calls(still, 'near'), calls(later, 'near'));
    }
  }
});

test('water flows on each visible painted cliff behind the grove across camera crops', () => {
  const anchors = [[186, 215], [426, 296], [512, 246], [60, 203]];
  for (const [w, h] of [[710, 470], [390, 844], [844, 390], [1920, 1080]]) {
    for (const camera of [-1010, 0, 3973]) {
      const scene = render(false, w, h, camera, h, 80, true);
      const falls = calls(scene, 'whitewater');
      const expected = [];
      for (const [tileX, tileY, width, height] of calls(scene, 'background')) {
        const sx = width / 836, sy = height / 470;
        for (const [column, [ax, ay]] of anchors.entries()) {
          const x = tileX + ax * sx, y = tileY + ay * sy;
          if (x + 40 * sx > 0 && x < w && y + 100 * sy > 0 && y < h) expected.push([column * 40, 100, 40, 100, x, y, 40 * sx, 100 * sy]);
        }
      }
      assert.deepEqual(falls, expected);
      const front = scene.draws.findIndex(draw => draw.image === scene.art.near);
      assert.ok(front > 0 && scene.draws.slice(front).every(draw => draw.image !== scene.art.whitewater));
    }
  }
});

test('water advances on game-time frame boundaries and wraps without a duplicate frame', () => {
  for (const [time, frame] of [[0, 0], [79, 0], [80, 1], [1200, 15], [1279, 15], [1280, 0]]) {
    const falls = calls(render(false, 836, 470, 0, 440, time, true), 'whitewater');
    assert.deepEqual(falls.map(args => args[1]), Array(4).fill(frame * 100));
  }
});

test('one upright forest panorama and one grove cover each camera crop', () => {
  for (const [w, h] of [[390, 844], [844, 390], [960, 540]]) {
    const scenes = [-5000, 0, 5000].map(camera => render(false, w, h, camera, h, 0, true));
    for (const plane of ['background', 'near'] as const) {
      const positions = scenes.map(scene => {
        const layer = calls(scene, plane);
        assert.equal(layer.length, 1);
        assert.deepEqual(scene.scales, []);
        const [left, top, width, height] = layer[0];
        assert.ok(left <= 0 && left + width >= w);
        assert.ok(top + height >= h);
        if (plane === 'background') assert.ok(top <= 0);
        return left;
      });
      assert.ok(positions[0] > positions[1] && positions[1] > positions[2]);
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

test('natural terrain preserves the solver contour and extends to the viewport floor without a lower ledge', () => {
  for (const cedar of [true, false]) for (const [w, h] of [[390, 844], [1280, 720], [1920, 1080]]) {
    for (const slope of [-1.7, 0, .85]) for (const camera of [-71, 0, 103]) {
      const { draws, art, clips, options, transforms } = render(false, w, h, camera, 370, 0, cedar, slope);
      const { contour, scale } = options;
      assert.ok(clips.length >= 1);
      assert.deepEqual(clips[0], [...contour.map(p => [p.x, p.y]),
        [contour.at(-1)!.x, Math.max(h, contour.at(-1)!.y)],
        [contour[0].x, Math.max(h, contour[0].y)]]);
      const drawsOnRock = draws.filter(d => d.image === art.groundMaterial).map(d => d.args);
      const bed = drawsOnRock.filter(d => d[1] === 96);
      assert.ok(bed.some(d => d[5] <= h && d[5] + d[7] >= h), 'mineral beds reach the bottom');
      const shelf = drawsOnRock.filter(d => d[1] === 28);
      assert.ok(shelf.length > 0);
      assert.ok(shelf.length <= 20);
      const run = contour[1].x - contour[0].x;
      const rise = contour[1].y - contour[0].y;
      const length = Math.hypot(run, rise);
      if (shelf.length) {
        assert.ok(shelf[0][4] <= 0);
        assert.ok(shelf.at(-1)![4] + shelf.at(-1)![6] >= length);
      }
      assert.ok(shelf.every(args => Math.abs(args[5] + scale * .22) < 1e-8));
      assert.ok(drawsOnRock.filter(args => args[1] < 96).every(args =>
        Math.abs(args[6] / args[2] - scale * .22) < 1e-8
        && Math.abs(args[7] / args[3] - scale * .22) < 1e-8
        && args[5] + args[7] <= 6 * scale * .22 + 1e-8),
      'the thin surface has square texels and cannot paint deep into the cliff');
      const oldTread = draws.filter(d => d.image === (cedar ? art.cedar : art.edge) && d.args[1] !== 440);
      assert.equal(oldTread.length, 0, 'only the registered shelf touches the wheel');
      assert.deepEqual(transforms, [[run / length, rise / length, rise ? -rise / length : 0, run / length, contour[0].x, contour[0].y]]);
    }
  }
});

test('uneven hills retain every contact point and world-anchored material across camera motion', () => {
  const floor = (x: number) => 240 + Math.sin(x / 70) * 120;
  const scenes = [0, 13].map(camera => render(false, 1280, 720, camera, 300, 0, true, 0, x => floor(x + camera * 5)));
  for (const scene of scenes) {
    assert.deepEqual(scene.clips[0].slice(0, 41), scene.options.contour.map(p => [p.x, p.y]));
    assert.equal(scene.clips[0].length, 43, 'only viewport-bottom corners close the polygon');
  }
  for (const scene of scenes) {
    for (let i = 0; i < scene.options.contour.length - 1; i++) {
      const a = scene.options.contour[i], b = scene.options.contour[i + 1];
      const dx = b.x - a.x, dy = b.y - a.y;
      const length = Math.hypot(dx, dy);
      assert.deepEqual(scene.transforms[i], [dx / length, dy / length, dy ? -dy / length : 0, dx / length, a.x, a.y]);
    }
  }
});

test('stone and the feathered loose cover stay continuous through a grade change and a camera pan', () => {
  const world = (x: number) => 320 - .18 * Math.min(x, 180) - Math.max(0, x - 180) * 1.9;
  for (const [theme, track] of [['canyon', 11], ['canyon', 14], ['alpine', 21], ['glacier', 81]] as const) {
    const surfaces = [0, 6.7, 14].map(camera => {
      const offset = camera * 5;
      const ground = (x: number) => world(x + offset);
      const xs = [-4, 180 - offset, 364];
      const scene = render(false, 360, 800, camera, 320, 0, false, 0, ground, theme, track, {
        contour: xs.map(x => ({ x, y: ground(x) })), contourDistance: (offset - 4) * Math.hypot(1, .18) / 5,
      }, true);
      const atlas = track === 14 ? scene.art.courseMaterial!.image : scene.art.groundMaterial!;
      const layers = scene.draws.filter(d => d.image === atlas);
      return [120, 158, 164, 170, 175, 179, 181, 190, 202].map(x => {
        const at = x - offset, y = ground(at);
        let sourceX: number | undefined;
        let thickness = 0;
        for (const { args, transform, clip } of layers) {
          if (!transform.length) continue;
          const [cosine, sine, , , tx, ty] = transform;
          const u = (at - tx) * cosine + (y - ty) * sine;
          const v = -(at - tx) * sine + (y - ty) * cosine;
          if (Math.abs(v) > 1e-6 || u < args[4] || u >= args[4] + args[6]) continue;
          if (args[1] === (track === 14 ? 26 : 28)) {
            sourceX = Math.round((args[0] + (u - args[4]) * args[2] / args[6]) * 10000);
          }
          if (args[1] === (theme === 'canyon' ? 22 : 18)) {
            const n = clip.length / 2;
            for (let i = 1; i < n; i++) {
              const [u0, top0] = clip[i - 1], [u1, top1] = clip[i];
              if (u < u0 || u > u1) continue;
              const depth0 = clip[2 * n - i][1] - top0, depth1 = clip[2 * n - i - 1][1] - top1;
              thickness = Math.round(100 * (depth0 + (depth1 - depth0) * (u - u0) / (u1 - u0)));
              break;
            }
          }
        }
        assert.notEqual(sourceX, undefined, 'a mineral contact covers every sampled position through the bend');
        return [sourceX, thickness];
      });
    });
    assert.deepEqual(surfaces[0], surfaces[1]);
    assert.deepEqual(surfaces[0], surfaces[2]);
    const depths = surfaces[0].map(pair => pair[1]!);
    assert.ok(depths[0] > 0 && depths.some(n => n > 0 && n < depths[0]));
    assert.equal(depths.at(-1), 0);
  }
});

test('steep rock faces preserve stone scale along the path and both sides share the contact row', () => {
  const scene = render(false, 390, 844, 0, 300, 0, false, 0, x => 260 + Math.max(0, 320 - Math.abs(200 - x) * 28));
  const rows = calls(scene, 'groundMaterial').filter(d => d[1] === 28);
  assert.ok(rows.length > 0);
  assert.ok(scene.transforms.some(([cosine]) => cosine < .08), 'fixture includes a native-style near-vertical wall');
  for (const [cosine, sine, skew, upright] of scene.transforms) {
    assert.ok(Math.abs(Math.hypot(cosine, sine) - 1) < 1e-8, 'one source texel keeps its length on a sheer face');
    assert.ok(Math.abs(cosine * skew + sine * upright) < 1e-8);
    assert.ok(Math.abs(cosine * upright - sine * skew - 1) < 1e-8, 'the two axes form a pure rotation');
  }
  for (const row of rows) assert.ok(Math.abs(row[5] + scene.options.scale * .22) < 1e-8);
});

test('nine natural chapters have unique native shelf and geological bed exports; city keeps its viaduct', () => {
  const names = ['forest', 'canyon', 'alpine', 'coast', 'quarry', 'volcanic', 'autumn', 'glacier', 'dawn'];
  const data = names.map(name => readFileSync(new URL(`../src/scenery/environment-2026-11-25/${name}.png`, import.meta.url)));
  for (const png of data) {
    assert.equal(png.readUInt32BE(16), 768);
    assert.equal(png.readUInt32BE(20), 480);
    assert.equal(png[25], 3, 'delivery uses an indexed palette, preserving full RGB native masters');
    assert.ok(png.length < 300_000, 'each chapter streams its own indexed geological plate');
  }
  assert.equal(new Set(data.map(png => png.toString('base64'))).size, 9);
  const city = render(true, 1280, 720, 0, 200);
  assert.equal(city.clips.length, 1, 'only the city contact strokes are clipped below the solver edge');
  assert.equal(city.strokes.length, 3, 'city bay interiors receive no terrain fill');
  assert.ok(city.fills.some(([,y,,height]) => y === 200 && y + height === 720), 'viaduct posts reach the viewport bottom');
});

test('every chapter cycle advances at rest behind the near plane without moving its placement', () => {
  for (const theme of ['canyon', 'alpine', 'coast', 'quarry', 'volcanic', 'autumn', 'glacier', 'dawn']) {
    const scenes = [0, 100, 1600].map(time => render(false, 960, 540, 0, 350, time, false, 0, undefined, theme));
    const sprites = scenes.map(scene => scene.draws.filter(draw => draw.image === scene.art.atmosphere!.image));
    assert.ok(sprites[0].length > 0);
    assert.equal(sprites[0].length, sprites[1].length);
    for (let i = 0; i < sprites[0].length; i++) {
      assert.deepEqual(sprites[0][i].args.slice(4), sprites[1][i].args.slice(4));
      assert.notEqual(sprites[0][i].args[1], sprites[1][i].args[1], `${theme} advances without camera motion`);
      assert.deepEqual(sprites[0][i].args, sprites[2][i].args, `${theme} wraps at its native cycle length`);
    }
    for (const scene of scenes) {
      const near = scene.draws.findIndex(draw => draw.image === scene.art.near);
      assert.ok(scene.draws.slice(near).every(draw => draw.image !== scene.art.atmosphere!.image));
    }
  }
});


test('course 01 draws one world-anchored mountainside without the old cutaway or floating verge', () => {
  const ground = (x: number) => 500 - heightAt(tracks[0], x / 5) * 5;
  const first = render(false, 1280, 720, 0, 500, 0, true, 0, ground, undefined, 1);
  const moved = render(false, 1280, 720, 20, 470, 0, true, 0, ground, undefined, 1);
  const other = render(false, 1280, 720, 0, 500, 0, true, 0, ground, undefined, 2);
  const expected = [opening.left * 5, 500 - opening.top * 5,
    openingWidth * 5 / opening.pixelsPerUnit, openingHeight * 5 / opening.pixelsPerUnit];
  assert.deepEqual(calls(first, 'opening'), [expected]);
  assert.deepEqual(calls(moved, 'opening'), [[expected[0] - 100, expected[1] - 30, expected[2], expected[3]]]);
  assert.equal(first.clips.length, 0, 'no former cutaway masks the authored mountainside');
  assert.equal(calls(first, 'groundMaterial').length, 0, 'no duplicate tread is overlaid');
  assert.equal(first.draws.filter(d => d.image === first.art.cedar && d.args[1] === 440).length, 0,
    'old hilltop verge is not drawn over the benched path');
  assert.equal(calls(other, 'opening').length, 0);
  assert.deepEqual(other.clips[0].slice(0, 41), other.options.contour.map(p => [p.x, p.y]),
    'other forest courses retain their exact solver contour');
});

test('mountainside source centreline matches the native course through the finish', () => {
  const source = readFileSync(new URL('../assets-source/redesign/author-forest-mountainside.lua', import.meta.url), 'utf8');
  const line = source.match(/^local points=(.*)$/m)![1];
  const points = [...line.matchAll(/\{(-?[\d.]+),(-?[\d.]+)\}/g)].map(match => ({ x: Number(match[1]), y: Number(match[2]) }));
  assert.ok(points.at(-1)!.x > tracks[0].finishX, 'authored trail extends beyond the finish');
  assert.deepEqual(points, tracks[0].points.filter(point => point.x <= points.at(-1)!.x));
  const placement = source.match(/^local W,H,P,L,T=([^\n]+)/m)![1].split(',').map(Number);
  assert.deepEqual(placement, [openingWidth, openingHeight, opening.pixelsPerUnit, opening.left, opening.top],
    'source canvas and runtime world placement agree');
});

test('mountainside delivery uses the exact indexed export from its editable source', () => {
  assert.equal(openingPng[25], 3, 'foreground exports use an indexed palette');
  assert.deepEqual(openingPng, readFileSync(new URL('../assets-source/redesign/exports/forest-opening.png', import.meta.url)));
});

test('course 21 is solid cutaway without an artificial opening', () => {
  const ground = (x: number) => 100 - heightAt(tracks[20], x / 5) * 5;
  const scene = render(false, 1280, 720, 0, 100, 0, false, 0, ground, undefined, 21);
  assert.equal(scene.clips[0].length, 43);
});


test('city contact face remains visible across steep slopes and is clipped below the exact solver line', () => {
  for (const slope of [-12, -1.7, 0, 2.2, 12]) {
    const scene = render(true, 390, 844, 0, 400, 0, false, slope);
    const edge = scene.options.contour.map(p => [p.x, p.y]);
    assert.deepEqual(scene.clips[0].slice(0, 2), edge);
    const face = scene.strokes.find(s => s.color === '#c7c4ad');
    assert.ok(face && face.width >= 5, 'contact face keeps at least 2.5 pixels inward width');
    assert.deepEqual(face.path, edge, 'readability treatment cannot shift the collision silhouette');
    assert.ok(scene.strokes.every(s => s.width <= 12), 'near-vertical segments cannot create huge shear wedges');
    assert.equal(scene.strokes[0].color, '#111b30', 'dark backing separates road from neon facades');
  }
});


test('native weather cells drift in front of scenery without repeating the old patch animation', () => {
  const scene = render(false, 1280, 720, 0, 600, 500, false, 0, undefined, 'alpine', 21, undefined, true);
  const weather = scene.draws.filter(draw => draw.image === scene.art.life!.image);
  assert.ok(weather.length > 20);
  assert.ok(weather.every(draw => draw.args[2] === 16 && draw.args[3] === 16));
  const near = scene.draws.findIndex(draw => draw.image === scene.art.near);
  assert.ok(scene.draws.slice(0, near).every(draw => draw.image !== scene.art.life!.image));
  assert.equal(scene.draws.filter(draw => draw.image === scene.art.atmosphere!.image).length, 0);
});
