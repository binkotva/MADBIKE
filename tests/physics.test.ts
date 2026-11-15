import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { Physics, NEUTRAL } from '../src/physics.ts';
import { loadSourceTracks, PACK_HASH } from '../src/tracks.ts';
import { GamePhysics } from '../src/vendor/GamePhysics.ts';
import { LevelLoader } from '../src/vendor/LevelLoader.ts';
import { FileStream } from '../src/vendor/utils/FileStream.ts';
import { Session } from '../src/session.ts';

const bytes = readFileSync(new URL('../src/vendor/assets/gd-pro-100.mrg', import.meta.url));
const archive = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
const tracks = loadSourceTracks(archive);
const research = JSON.parse(readFileSync(new URL('./fixtures/native-contours.json', import.meta.url), 'utf8'));

test('selected archive and all 100 decoded native contours match the preserved research', () => {
  assert.equal(createHash('sha256').update(bytes).digest('hex'), PACK_HASH);
  assert.equal(tracks.length, 100);
  for (const track of tracks) {
    const expected = research.tracks[track.id - 1];
    assert.equal(track.name, expected.name);
    assert.equal(['Easy', 'Medium', 'Hard'][track.group], expected.group);
    assert.equal(track.index + 1, expected.group_index);
    assert.deepEqual(track.points, expected.loaded_points_raw_units.map(([x, y]: number[]) => ({ x: x / 4, y: y / 4 })));
    assert.equal(track.finishX, expected.loaded_points_raw_units[expected.finish_flag_index][0] / 4);
    const physics = new Physics(archive, track);
    assert.equal(physics.core.prototypeMode, false);
    assert.ok(physics.bodies.every(body => Number.isFinite(body.x) && Number.isFinite(body.y)));
  }
});

test('invalid native indices cannot silently wrap to a different source track', () => {
  assert.throws(() => new Physics(archive, { ...tracks[0], index: 20 }), /identity mismatch/);
  assert.throws(() => new Physics(archive, { ...tracks[0], name: 'replacement' }), /identity mismatch/);
});

test('all source tracks reset deterministically under native input and expose a read-only pose cue', () => {
  for (const track of tracks) {
    const first = new Physics(archive, track);
    const second = new Physics(archive, track);
    for (let tick = 0; tick < 120; tick++) {
      const input = tick < 20 ? NEUTRAL : { throttle: 1, lean: tick % 40 < 20 ? -1 : 1 };
      const a = first.step(input);
      const b = second.step(input);
      assert.deepEqual(a, b, `level ${track.id}, tick ${tick}`);
      assert.deepEqual(first.bodies, second.bodies);
      assert.ok(first.core.riderPose >= -1 && first.core.riderPose <= 1);
      if ([1, 2, 3, 5].includes(a.status)) break;
    }
  }
});


test('native wheel contact starts session time before the source start line on track 49', () => {
  const physics = new Physics(archive, tracks[48]);
  const session = new Session(100);
  session.selectLevel(48);
  let contactTick = -1;
  for (let tick = 0; tick < 250; tick++) {
    const observation = physics.step(NEUTRAL);
    session.tick(observation);
    if (observation.wheelContact && contactTick === -1) {
      contactTick = tick;
      assert.equal(observation.status, 4, 'native gate is still closed at touchdown');
      assert.equal(session.phase, 'running');
      assert.equal(session.elapsedMs, 0);
    }
    if (contactTick === -1) assert.equal(session.elapsedMs, 0);
    if (contactTick !== -1 && tick === contactTick + 5) {
      assert.equal(session.elapsedMs, 100);
      break;
    }
  }
  assert.ok(contactTick > 0, 'actual solver reaches first contact');
});


test('authoritative course adapter preserves native source solver trajectories', () => {
  for (const index of [0, 20, 48, 50, 99]) {
    const track = tracks[index];
    const loader = new LevelLoader(new FileStream(archive));
    loader.loadLevel(track.group, track.index);
    const original = new GamePhysics(loader);
    original.setMode(1);
    original.syncRenderStateFromSimulation();
    const adapted = new Physics(archive, track);
    for (let tick = 0; tick < 200; tick++) {
      const input = tick < 40 ? NEUTRAL : { throttle: 1, lean: 1 };
      original.setInputDirection(input.throttle, input.lean);
      const status = original.updatePhysics();
      original.syncRenderStateFromSimulation();
      assert.equal(adapted.step(input).status, status);
      assert.deepEqual(adapted.bodies, original.bikeParts.map(part => {
        const state = part.motoComponents[5];
        return { x: state.xF16 / 65536, y: state.yF16 / 65536 - 2, angle: state.angleF16 / 65536 };
      }));
      if ([1, 2, 3, 5].includes(status)) break;
    }
  }
});
