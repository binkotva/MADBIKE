import test from 'node:test';
import { readFileSync } from 'node:fs';
import { Session, FINISH_HOLD_MS } from '../src/session.ts';
const recipes: { id: number; hash: string; wait: number; on: number; off: number; lo: number; lean: number }[] = JSON.parse(readFileSync(new URL('./fixtures/campaign-replays.json', import.meta.url), 'utf8'));
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { Physics, NEUTRAL } from '../src/physics.ts';
import { courseIdentity } from '../src/campaign.ts';
import { loadSourceTracks, PACK_HASH, ORIGINAL_HASH, EASIEST_HASH } from '../src/tracks.ts';
import { GamePhysics } from '../src/vendor/GamePhysics.ts';
import { LevelLoader } from '../src/vendor/LevelLoader.ts';
import { FileStream } from '../src/vendor/utils/FileStream.ts';
import { archive, original, easiest, tracks } from './fixtures/courses.ts';

test('all preserved source archives match the declared provenance', () => {
  for (const [bytes, hash] of [[archive, PACK_HASH], [original, ORIGINAL_HASH], [easiest, EASIEST_HASH]] as const) {
    assert.equal(createHash('sha256').update(new Uint8Array(bytes)).digest('hex'), hash);
  }
});

test('all 100 positions retain exact source terrain, spawn and flags with unique source identities', async () => {
  assert.equal(tracks.length, 100);
  const identities = new Set<string>();
  for (const [position, track] of tracks.entries()) {
    assert.equal(track.id, position + 1);
    assert.ok(track.sourceArchive);
    const loader = new LevelLoader(new FileStream(track.sourceArchive));
    assert.equal(loader.levelNames[track.group][track.index], track.name);
    loader.loadLevel(track.group, track.index);
    const level = loader.gameLevel!;
    assert.deepEqual(track.points, level.pointPositions.slice(0, level.pointsCount).map(([x, y]) => ({ x: x / 32768, y: y / 32768 })));
    assert.deepEqual(track.spawn, { x: loader.getStartPosX() / 65536, y: loader.getStartPosY() / 65536 });
    assert.equal(track.startX, loader.getStartX() / 65536);
    assert.equal(track.finishX, loader.getFinishX() / 65536);
    assert.ok(track.spawn.x >= track.points[0].x && track.spawn.x < track.finishX);
    assert.ok(track.finishX <= track.points.at(-1)!.x && track.finishX > track.startX!);
    for (const [i, point] of track.points.entries()) {
      assert.ok(Number.isFinite(point.x) && Number.isFinite(point.y));
      if (i) assert.ok(point.x > track.points[i - 1].x);
    }
    const identity = await courseIdentity(track);
    identities.add(identity);
    assert.equal(await courseIdentity({ ...track, id: 101 }), identity, 'position is not source identity');
    assert.notEqual(await courseIdentity({ ...track, finishX: track.finishX + 1 }), identity);
  }
  assert.equal(identities.size, 100);
});

test('every selected course preserves original loader trajectories and reset behavior', () => {
  for (const track of tracks) {
    const loader = new LevelLoader(new FileStream(track.sourceArchive!));
    loader.loadLevel(track.group, track.index);
    const native = new GamePhysics(loader);
    native.setMode(1);
    native.setMotoLeague(0);
    native.syncRenderStateFromSimulation();
    // The native loader owns static collision bounds. Run each solver separately
    // so one simulation cannot change the other simulation's collision window.
    const expectedSteps = [];
    for (let tick = 0; tick < 250; tick++) {
      const input = tick < 20 ? NEUTRAL : { throttle: tick % 60 < 40 ? 1 : 0, lean: tick % 80 < 40 ? 1 : -1 };
      native.setInputDirection(input.throttle, input.lean);
      const status = native.updatePhysics();
      native.syncRenderStateFromSimulation();
      const bodies = native.bikeParts.map(part => {
        const state = part.motoComponents[5];
        return { x: state.xF16 / 65536, y: state.yF16 / 65536 - 2, angle: state.angleF16 / 65536 };
      });
      expectedSteps.push({ input, status, bodies });
      if ([1, 2, 3, 5].includes(status)) break;
    }
    const adapted = new Physics(archive, track);
    for (const [tick, expected] of expectedSteps.entries()) {
      const context = `course ${track.id} (${track.name}), tick ${tick}`;
      assert.equal(adapted.step(expected.input).status, expected.status, context);
      assert.deepEqual(adapted.bodies, expected.bodies, context);
    }
    assert.deepEqual(new Physics(archive, track).bodies, new Physics(archive, track).bodies);
  }
});

// Recipes are controls found against the unchanged native solver, not geometry edits.
async function finishRecipe(id: number, wait: number, on: number, off: number, lo: number, lean: number): Promise<void> {
  const track = tracks[id - 1];
  const physics = new Physics(archive, track);
  const session = new Session(tracks.length);
  session.selectLevel(id - 1);
  let contact = -1;
  let finishes = 0;
  for (let tick = 0; tick < 6000 && session.simulating; tick++) {
    const elapsed = tick - contact - wait;
    const gas = elapsed % (on + off) < on;
    const controls = contact < 0 || elapsed < 0 ? NEUTRAL
      : { throttle: gas ? 1 : 0, lean: gas ? lean : lo };
    const observation = physics.step(controls);
    if (observation.wheelContact && contact < 0) contact = tick;
    if (session.tick(observation)) finishes++;
  }
  assert.equal(session.phase, 'finished', `course ${id}: wait=${wait}, on=${on}, off=${off}`);
  assert.equal(finishes, 1);
  assert.ok(contact >= 0 && session.elapsedMs > 0);
  session.present(FINISH_HOLD_MS);
  assert.equal(session.level, id);
  assert.equal(session.phase, 'spawning');
}

test('the four retained classic replay fixtures still finish at their current positions', async () => {
  const identities = await Promise.all(tracks.map(courseIdentity));
  const retained = recipes.filter(recipe => identities.includes(recipe.hash));
  assert.equal(retained.length, 4);
  for (const recipe of retained) {
    const id = identities.indexOf(recipe.hash) + 1;
    await finishRecipe(id, recipe.wait, recipe.on, recipe.off, recipe.lo, recipe.lean);
  }
});

test('Intro tolerates delayed input and varied throttle/release durations without assistance', async () => {
  // New riders can use throttle alone, hold it or coast, and wait at the start.
  for (const wait of [0, 10, 20, 40, 80]) {
    for (const on of [15, 20]) {
      for (const off of [0, 10, 20]) await finishRecipe(1, wait, on, off, 0, 0);
    }
  }
});


test('classic campaign is all original Easy/Medium/Hard records followed by unchanged PRO positions 31–100', () => {
  const expected = [...loadSourceTracks(original, ORIGINAL_HASH), ...loadSourceTracks(archive).slice(30)];
  assert.deepEqual(tracks.map(track => [track.sourceHash, track.group, track.index]),
    expected.map(track => [track.sourceHash, track.group, track.index]));
  assert.deepEqual(tracks.slice(0, 30).map(track => track.group), [
    ...Array(10).fill(0), ...Array(10).fill(1), ...Array(10).fill(2),
  ]);
});
