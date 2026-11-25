import test from 'node:test';
import assert from 'node:assert/strict';
import { atmosphereParticles } from '../src/environment-life.ts';
import type { EnvironmentOptions } from '../src/art.ts';

const view: EnvironmentOptions = {
  w: 1280, h: 720, scale: 8, camera: 0, scene: 2, trackId: 21,
  terrainOriginX: 200, terrainOriginY: 500, contourDistance: 0,
  contour: [{ x: 0, y: 600 }, { x: 1280, y: 600 }], ground: () => 600,
};

test('alpine snowfall travels down through both depth planes and leaves the landing edge clear', () => {
  const initial = atmosphereParticles('alpine', view, 0);
  const later = atmosphereParticles('alpine', view, 1000);
  assert.ok(initial.length >= 20 && initial.length < 120);
  const speeds = new Set<number>();
  for (const particle of initial) {
    assert.ok(particle.y + particle.size < 600 - 4);
    const next = later.find(candidate => candidate.id === particle.id);
    if (!next) continue;
    assert.ok(next.y > particle.y, 'snow falls instead of flashing in a stationary patch');
    speeds.add(Math.round(next.y - particle.y));
  }
  assert.ok(speeds.size >= 2, 'depth layers have different fall speeds');
  assert.ok(initial.some(particle => particle.y < 120));
  assert.ok(initial.some(particle => particle.y > 400));
});

test('camera travel translates the same particles continuously instead of reseeding their positions', () => {
  const initial = atmosphereParticles('alpine', view, 400);
  const moved = atmosphereParticles('alpine', { ...view, terrainOriginX: 120, camera: 10 }, 400);
  let shared = 0;
  for (const particle of initial) {
    const next = moved.find(candidate => candidate.id === particle.id);
    if (!next) continue;
    shared++;
    assert.ok(next.x < particle.x);
    assert.ok(Math.abs(next.y - particle.y) < .001);
    assert.equal(next.frame, particle.frame);
  }
  assert.ok(shared > initial.length * .7);
  assert.deepEqual(initial, atmosphereParticles('alpine', view, 400), 'paused active time gives the same frame');
});

test('snow remains sparse on a phone and never draws through a steep landing face', () => {
  const options = { ...view, w: 390, h: 844, scale: 390 / 56,
    ground: (x: number) => 500 - x * .6 };
  const particles = atmosphereParticles('alpine', options, 2300);
  assert.ok(particles.length > 5 && particles.length < 70);
  for (const particle of particles) {
    assert.ok(particle.y + particle.size < options.ground(particle.x + particle.size / 2) - 4);
  }
});

test('alpine native snow cores remain visible on a phone without filling the viewport', () => {
  for (const [w, h, scale] of [[390, 844, 390 / 56], [1280, 720, 1280 / 112]]) {
    const particles = atmosphereParticles('alpine', { ...view, w, h, scale }, 2300);
    const clearAir = particles.filter(p => p.y < 400 && p.y > 0);
    const far = clearAir.filter(p => p.column === 0);
    const near = clearAir.filter(p => p.column === 1);
    assert.ok(far.length && near.length);
    // The native cells have a one-texel distant core and a two-texel near core.
    assert.ok(far.every(p => p.size / 16 >= 1 && p.opacity >= .75));
    assert.ok(near.every(p => p.size / 8 >= 2 && p.opacity >= .9));
    if (w === 390) {
      assert.ok(far.every(p => p.size / 16 <= 2));
      assert.ok(near.every(p => p.size / 8 <= 3.5));
    }
    const coreArea = particles.reduce((area, p) => area + (p.size / (p.column === 0 ? 16 : 8)) ** 2, 0);
    assert.ok(coreArea / (w * h) < .002, 'larger cores still leave more than 99.8% of the viewport clear');
  }
});

test('chapter particles preserve distinct directions and native motifs instead of universal snowfall', () => {
  for (const [theme, column, direction] of [
    ['forest', 5, -1], ['canyon', 3, 0], ['quarry', 3, 0], ['volcanic', 4, -1],
    ['autumn', 2, 1], ['glacier', 0, 1], ['dawn', 5, -1],
  ] as const) {
    const initial = atmosphereParticles(theme, view, 2000).filter(p => p.column === column);
    const later = atmosphereParticles(theme, view, 2500);
    assert.ok(initial.length > 0, `${theme} has visible ${column} motifs`);
    const particle = initial.find(p => later.some(next => next.id === p.id));
    assert.ok(particle);
    const next = later.find(next => next.id === particle.id)!;
    assert.ok(next.x !== particle.x || next.y !== particle.y);
    if (direction) assert.equal(Math.sign(next.y - particle.y), direction);
    assert.ok(initial.length < 100);
  }
});

test('coastal gulls cross in a brief flock with quiet gaps between events', () => {
  const counts = Array.from({ length: 32 }, (_, time) => atmosphereParticles('coast', view, time * 1000)
    .filter(p => p.column === 7).length);
  assert.ok(counts.some(count => count > 0));
  assert.ok(counts.some(count => count === 0));
  assert.ok(Math.max(...counts) <= 3);
});

test('autumn has calm intervals between leaf gusts without reseeding their positions', () => {
  const frames = Array.from({ length: 36 }, (_, time) => atmosphereParticles('autumn', view, time * 1000));
  assert.ok(frames.some(frame => frame.length > 0));
  assert.ok(frames.filter(frame => frame.length === 0).length >= 12);
  const before = atmosphereParticles('autumn', view, 1500);
  const after = atmosphereParticles('autumn', view, 1600);
  for (const leaf of before) {
    const next = after.find(candidate => candidate.id === leaf.id);
    if (next) assert.ok(Math.abs(next.x - leaf.x) < 2 && Math.abs(next.y - leaf.y) < 2);
  }
});
