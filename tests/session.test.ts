import test from 'node:test';
import assert from 'node:assert/strict';
import { Session, formatTime } from '../src/session.ts';
import { Scheduler } from '../src/scheduler.ts';

const observation = (status: number, wheelContact = true) => ({ status, wheelContact });
function started(level = 0) {
  const session = new Session(100);
  session.selectLevel(level);
  return session;
}

test('selection freezes the initial simulation; only valid source indices start attempts', () => {
  const session = new Session(100);
  session.tick(observation(0));
  session.resume();
  assert.equal(session.simulating, false);
  for (const invalid of [-1, 100, 1.5, NaN]) session.selectLevel(invalid);
  assert.equal(session.hasAttempt, false);
  session.selectLevel(99);
  assert.equal(session.level, 99);
  assert.equal(session.simulating, true);
});

test('first wheel contact starts time once; airborne and reverse movement keep counting', () => {
  const session = started();
  for (let tick = 0; tick < 50; tick++) session.tick(observation(tick % 2 ? 4 : 0, false));
  assert.equal(session.elapsedMs, 0);
  assert.equal(session.phase, 'spawning');
  session.tick(observation(4, true));
  assert.equal(session.phase, 'running');
  assert.equal(session.elapsedMs, 0);
  session.tick(observation(4, false));
  session.tick(observation(0, false));
  assert.equal(session.elapsedMs, 40);
  session.tick(observation(4, true));
  assert.equal(session.elapsedMs, 60);
  session.retry();
  session.tick(observation(0, false));
  assert.equal(session.elapsedMs, 0);
  assert.equal(session.phase, 'spawning');
  assert.equal(formatTime(83450), '01:23.45');
});

test('both native crash statuses freeze the attempt without recording a finish', () => {
  for (const status of [3, 5]) {
    const session = started();
    session.tick(observation(0));
    session.tick(observation(status, true));
    session.tick(observation(1));
    session.present(2000);
    assert.equal(session.phase, 'crashed');
    assert.equal(session.results.size, 0);
    session.openLevels();
    session.resume();
    assert.equal(session.selecting, true);
    session.selectLevel(1);
    assert.equal(session.simulating, true);
  }
});

test('native finish correction and result deduplication survive pause and selector', () => {
  for (const status of [1, 2]) {
    const session = started();
    session.tick(observation(0));
    session.tick(observation(0));
    const result = session.tick(observation(status));
    assert.deepEqual(result, { level: 0, time: status === 2 ? 30 : 40 });
    session.present(400);
    session.togglePause();
    session.present(10000);
    session.retry();
    assert.equal(session.tick(observation(status)), undefined);
    session.openLevels();
    session.present(10000);
    session.resume();
    assert.equal(session.phase, 'finished');
    session.present(799);
    assert.equal(session.level, 0);
    session.present(1);
    assert.equal(session.level, 1);
    assert.equal(session.elapsedMs, 0);
    assert.equal(session.results.size, 1);
    session.tick(observation(0));
    session.retry();
    assert.equal(session.results.size, 1);
  }
});

test('menu return preserves attempt generation, time and explicit focus-loss pause', () => {
  const session = started(52);
  session.tick(observation(0));
  session.tick(observation(0));
  const generation = session.generation;
  session.openLevels();
  session.tick(observation(0));
  session.pauseForFocusLoss();
  session.resume();
  assert.equal(session.generation, generation);
  assert.equal(session.elapsedMs, 20);
  assert.equal(session.simulating, true);
  session.pauseForFocusLoss();
  session.tick(observation(0));
  assert.equal(session.elapsedMs, 20);
  session.resume();
  session.tick(observation(0));
  assert.equal(session.elapsedMs, 40);
});

test('100 source finishes reach results; replay and new selection clear only the current run', () => {
  const session = started();
  for (let index = 0; index < 100; index++) {
    assert.equal(session.level, index);
    session.tick(observation(0));
    session.tick(observation(1));
    session.present(1200);
  }
  assert.equal(session.phase, 'complete');
  assert.equal(session.results.size, 100);
  session.present(10000);
  session.retry();
  assert.equal(session.level, 99);
  session.replay();
  assert.equal(session.level, 0);
  assert.equal(session.results.size, 0);
  session.tick(observation(0));
  session.tick(observation(1));
  session.selectLevel(99);
  assert.equal(session.results.size, 0);
  session.tick(observation(0));
  session.tick(observation(1));
  session.present(1200);
  assert.equal(session.phase, 'complete');
  assert.deepEqual([...session.results], [[99, 20]]);
});

test('fixed cadence is render-rate independent; reset and stalls discard backlog', () => {
  const count = (frame: number) => {
    const scheduler = new Scheduler();
    let ticks = 0;
    for (let ms = 0; ms < 3000; ms += frame) scheduler.advance(frame, () => ticks++);
    return ticks;
  };
  assert.equal(count(10), 200);
  assert.equal(count(20), 200);
  const scheduler = new Scheduler();
  let ticks = 0;
  scheduler.advance(14, () => ticks++);
  scheduler.reset();
  scheduler.advance(1, () => ticks++);
  assert.equal(ticks, 0);
  scheduler.advance(10000, () => ticks++);
  assert.equal(ticks, 6);
});
