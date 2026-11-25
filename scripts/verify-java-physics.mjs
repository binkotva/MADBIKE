import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Physics } from '../src/physics.ts';
import { loadTracks } from '../src/tracks.ts';
import { LevelLoader } from '../src/vendor/LevelLoader.ts';

// The field order and integer encoding come from Wheelie's Java Harness.state().
function stateHash(core) {
  const words = [];
  for (const part of core.bikeParts) {
    words.push(part.collisionRadiusF16, part.collisionShapeIndex, part.inverseMassF16, part.angularForceFactorF16);
    for (const state of part.motoComponents.slice(0, 5)) {
      words.push(state.xF16, state.yF16, state.angleF16, state.velocityXF16, state.velocityYF16,
        state.angularVelocityF16, state.forceXF16, state.forceYF16, state.torqueF16);
    }
  }
  words.push(core.index01, core.index10, core.collisionBodyIndex, core.wheelTorqueF16,
    core.collisionNormalXF16, core.collisionNormalYF16, core.riderPoseBlendF16, core.rotationSpeedF16,
    core.isCrashed, core.isRiderDown, core.finishTriggerLatched, core.isTrackFinished, core.isGenerateInputAI,
    core.isInputAcceleration, core.isInputBreak, core.isInputBack, core.isInputForward,
    LevelLoader.visibleStartPointIndex, LevelLoader.visibleEndPointIndex,
    core.levelLoader.collisionNormalXF16, core.levelLoader.collisionNormalYF16);
  let hash = 0x811c9dc5;
  for (const word of words) {
    assert.ok(Number.isInteger(word) || typeof word === 'boolean', 'missing or invalid state field');
    for (let shift = 0; shift < 32; shift += 8) {
      hash = Math.imul(hash ^ ((word >>> shift) & 255), 16777619);
    }
  }
  return hash;
}

function archive(name) {
  const file = new URL('../src/vendor/assets/' + name, import.meta.url);
  return Uint8Array.from(readFileSync(file)).buffer;
}

assert.ok(process.argv[2], 'Pass the path to the pinned original.jsonl from the physics research note.');
const fixture = readFileSync(process.argv[2]);
assert.equal(createHash('sha256').update(fixture).digest('hex'),
  '1526cbb1e53a19dd415df56aad3d5dc2bcc3fa30bf62cc96dc8a626867f45396', 'wrong Java fixture');
const pro = archive('gd-pro-100.mrg');
const originalCourses = loadTracks(pro, archive('levels.mrg')).slice(0, 30);
const scenarios = fixture.toString().trim().split('\n').map(line => JSON.parse(line))
  .filter(scenario => scenario.league === 0 && scenario.kind !== 'demo');
let totalTicks = 0;
let checkpoints = 0;
for (const scenario of scenarios) {
  const course = originalCourses.find(track => track.group === scenario.level && track.index === scenario.track);
  assert.ok(course, 'missing original campaign course');
  const physics = new Physics(pro, course);
  const statuses = scenario.statuses.flatMap(([status, length]) => Array(length).fill(status));
  let tick = 0;
  for (const [throttle, lean, hold] of scenario.inputs) {
    for (let i = 0; i < hold; i++) {
      const status = physics.step({ throttle, lean }).status;
      tick++;
      const where = `${course.name}, ${scenario.kind}, step ${tick}`;
      assert.equal(status, statuses[tick - 1], where);
      if (tick % 128 === 0) {
        assert.equal(stateHash(physics.core), scenario.checkpoints[tick / 128 - 1], where);
        checkpoints++;
      }
    }
  }
  assert.equal(tick, scenario.ticks);
  assert.equal(stateHash(physics.core), scenario.final, course.name + ' final state');
  totalTicks += tick;
}
console.log(`${scenarios.length} Java runs matched across ${totalTicks} ticks and ${checkpoints} intermediate checkpoints.`);
