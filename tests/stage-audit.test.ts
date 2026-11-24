import test from 'node:test';
import assert from 'node:assert/strict';
import { auditBodies } from '../src/stage-audit.ts';
import { Physics } from '../src/physics.ts';
import { tireRadius } from '../src/art.ts';
import { heightAt } from '../src/tracks.ts';
import { archive, tracks } from './fixtures/courses.ts';

test('all 100 audit samples preserve solver state and course geometry; native starts and translated checkpoints are deterministic', () => {
  for (const track of tracks) {
    const physics = new Physics(archive, track);
    const initial = physics.bodies;
    const before = JSON.stringify({ points: track.points, spawn: track.spawn, bodies: initial });
    assert.deepEqual(auditBodies(track, initial, 'start'), initial);
    for (const position of ['middle', 'finish'] as const) {
      const translated = auditBodies(track, initial, position);
      const start = track.startX ?? track.spawn.x;
      const expectedX = position === 'middle' ? (start + track.finishX) / 2 : Math.max(start, track.finishX - 8);
      assert.equal(translated[0].x, expectedX);
      assert.deepEqual(translated, auditBodies(track, initial, position));
      for (let index = 0; index < initial.length; index++) {
        assert.equal(translated[index].angle, initial[index].angle);
        assert.ok(Math.abs((translated[index].x - translated[0].x) - (initial[index].x - initial[0].x)) < 1e-9);
        assert.ok(Math.abs((translated[index].y - translated[0].y) - (initial[index].y - initial[0].y)) < 1e-9);
      }
      for (const wheel of translated.slice(1, 3)) assert.ok(wheel.y + 1e-9 >= heightAt(track, wheel.x) + tireRadius);
    }
    assert.equal(JSON.stringify({ points: track.points, spawn: track.spawn, bodies: physics.bodies }), before);
  }
});
