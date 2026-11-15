import test from 'node:test';
import assert from 'node:assert/strict';
import { Records, RECORDS_KEY, RIDERS_KEY } from '../src/records.ts';
import { Session } from '../src/session.ts';

function memory(initial: string | null = null) {
  const values = new Map<string, string>();
  if (initial !== null) values.set(RECORDS_KEY, initial);
  return {
    getItem(key: string) { return values.get(key) ?? null; },
    setItem(key: string, next: string) { values.set(key, next); },
  };
}

test('bests survive reload, slower finishes and invalid values', () => {
  const storage = memory();
  const records = new Records(() => storage);
  records.finish(100, 12340);
  records.finish(100, 15000);
  records.finish(100, 12340);
  records.finish(100, 12300);
  for (const time of [-10, NaN, Infinity, 12.5, 11]) records.finish(100, time);
  for (const id of [0, 101, 1.5, NaN]) records.finish(id, 100);
  assert.equal(new Records(() => storage).get(100), 12300);
  assert.equal(records.get(1), undefined);
});

test('distinct completions grant each reward once and preserve manual choice across reload', () => {
  const storage = memory();
  const records = new Records(() => storage);
  for (let id = 1; id <= 100; id++) {
    const earned = records.finish(id, 100);
    assert.deepEqual(earned, id % 25 === 0 ? [id] : []);
    assert.deepEqual(records.finish(id, 90), []);
    assert.equal(records.completed, id);
  }
  assert.equal(records.selected, 100);
  records.markSeen(25);
  records.choose(0);
  const restored = new Records(() => storage);
  assert.equal(restored.selected, 0);
  assert.equal(restored.isUnseen(25), false);
  assert.equal(restored.isUnseen(50), true);
  assert.equal(restored.isUnseen(75), true);
  assert.equal(restored.isUnseen(100), true);
});

test('legacy records migrate rewards once; locked choices and corrupt cosmetic saves stay protected', () => {
  const storage = memory(JSON.stringify(Object.fromEntries(Array.from({ length: 25 }, (_, i) => [i + 1, 100]))));
  const migrated = new Records(() => storage);
  assert.equal(migrated.selected, 25);
  assert.equal(migrated.choose(50), false);
  migrated.choose(0);
  assert.equal(new Records(() => storage).selected, 0);
  storage.setItem(RIDERS_KEY, '{broken');
  const corrupt = new Records(() => storage);
  corrupt.choose(0);
  corrupt.finish(26, 100);
  assert.equal(storage.getItem(RIDERS_KEY), '{broken');
  assert.equal(new Records(() => storage).get(26), 100);
});

test('saved fields are validated without inventing completed levels', () => {
  const storage = memory('{"1":100,"2":"200","3":-10,"4":11,"5":null,"01":50,"101":20}');
  const records = new Records(() => storage);
  assert.equal(records.get(1), undefined);
  assert.equal(records.getLegacy(1), 100);
  for (const id of [2, 3, 4, 5, 101]) assert.equal(records.get(id), undefined);
});

test('unreadable data is preserved; storage denial and quota failure retain in-memory play', () => {
  for (const raw of ['{broken', 'null', '[]']) {
    const storage = memory(raw);
    const records = new Records(() => storage);
    records.finish(1, 100);
    assert.equal(records.persistent, false);
    assert.equal(records.get(1), 100);
    assert.equal(storage.getItem(RECORDS_KEY), raw);
  }
  const denied = new Records(() => { throw new Error('SecurityError'); });
  denied.finish(1, 100);
  assert.equal(denied.get(1), 100);
  assert.equal(denied.persistent, false);
  const quota = new Records(() => ({ getItem: () => '{"1":200}', setItem: () => { throw new Error('QuotaExceededError'); } }));
  quota.finish(1, 100);
  assert.equal(quota.persistent, false);
  assert.equal(quota.get(1), 100);
});

function assertAllTracksPlayable(records: Records): void {
  for (let id = 1; id <= 100; id++) assert.equal(records.canPlay(id), true, `track=${id}`);
  for (const id of [0, 101, -1, 1.5, NaN, Infinity, -Infinity]) {
    assert.equal(records.canPlay(id), false, `invalid track=${id}`);
  }
}

test('fresh access and selection of every valid track create no progress or rewards', () => {
  const storage = memory();
  let writes = 0;
  const records = new Records(() => ({
    getItem: storage.getItem,
    setItem(key, value) { writes++; storage.setItem(key, value); },
  }));
  const session = new Session(100);
  assertAllTracksPlayable(records);
  for (let id = 1; id <= 100; id++) {
    session.selectLevel(id - 1);
    assert.equal(session.level, id - 1);
    assert.equal(records.hasCompleted(id), false);
    assert.equal(records.get(id), undefined);
  }
  assert.equal(records.completed, 0);
  assert.equal(records.selected, 0);
  for (const id of [25, 50, 75, 100] as const) {
    assert.equal(records.unlocked(id), false);
    assert.equal(records.isUnseen(id), false);
    assert.equal(records.choose(id), false);
  }
  assert.equal(writes, 0);
  assertAllTracksPlayable(new Records(() => storage));
});

test('partial and nonsequential saves retain real results and open access after reload', () => {
  for (const finished of [[1, 2], [100, 49, 3]]) {
    const storage = memory();
    const records = new Records(() => storage);
    for (const id of finished) records.finish(id, id * 100);
    const restored = new Records(() => storage);
    assertAllTracksPlayable(restored);
    assert.equal(restored.completed, finished.length);
    for (let id = 1; id <= 100; id++) {
      assert.equal(restored.hasCompleted(id), finished.includes(id));
      assert.equal(restored.get(id), finished.includes(id) ? id * 100 : undefined);
    }
    assert.equal(restored.unlocked(25), false);
  }
});

test('legacy nonsequential records survive without backfilling unfinished tracks', () => {
  const raw = '{"1":100,"3":200,"49":300}';
  const storage = memory(raw);
  const records = new Records(() => storage);
  assertAllTracksPlayable(records);
  assert.equal(records.completed, 3);
  assert.equal(storage.getItem(RECORDS_KEY), raw);
  records.finish(100, 100);
  const restored = new Records(() => storage);
  assertAllTracksPlayable(restored);
  assert.equal(restored.completed, 4);
  assert.equal(restored.hasCompleted(2), false);
  assert.equal(restored.get(49), undefined);
  assert.equal(restored.getLegacy(49), 300);
  assert.equal(restored.get(100), 100);
  assert.equal(restored.unlocked(25), false);
});

test('invalid, unreadable and unavailable saves never gate access or invent completion', () => {
  const invalid = new Records(() => memory('{"1":"100","2":100}'));
  assertAllTracksPlayable(invalid);
  assert.equal(invalid.completed, 1);
  assert.equal(invalid.hasCompleted(1), false);
  const corruptStorage = memory('{broken');
  const corrupt = new Records(() => corruptStorage);
  const denied = new Records(() => { throw new Error('SecurityError'); });
  const quota = new Records(() => ({
    getItem: () => null,
    setItem: () => { throw new Error('QuotaExceededError'); },
  }));
  for (const records of [corrupt, denied, quota]) {
    assertAllTracksPlayable(records);
    assert.equal(records.completed, 0);
    records.finish(100, 11);
    assert.equal(records.completed, 0);
    records.finish(100, 100);
    assert.equal(records.completed, 1);
    assert.equal(records.get(100), 100);
    assert.equal(records.hasCompleted(99), false);
    assert.equal(records.unlocked(25), false);
    assert.equal(records.persistent, false);
    assertAllTracksPlayable(records);
  }
  assert.equal(corruptStorage.getItem(RECORDS_KEY), '{broken');
});

test('late-track crash and retry credit nothing; finish credits only the chosen track', () => {
  for (const id of [50, 100]) {
    const storage = memory();
    const records = new Records(() => storage);
    const session = new Session(100);
    assert.equal(records.canPlay(id), true);
    session.selectLevel(id - 1);
    assert.equal(session.tick({ status: 3, wheelContact: true }), undefined);
    assert.equal(records.completed, 0);
    session.retry();
    assert.equal(records.completed, 0);
    session.tick({ status: 0, wheelContact: true });
    const finish = session.tick({ status: 1, wheelContact: true });
    assert.ok(finish);
    assert.deepEqual(records.finish(finish.level + 1, finish.time), []);
    assert.equal(records.completed, 1);
    assert.equal(records.hasCompleted(id), true);
    assert.equal(records.hasCompleted(id - 1), false);
    assert.equal(records.unlocked(25), false);
    session.present(1200);
    assert.equal(session.level, id === 100 ? 99 : 50);
    assert.equal(session.phase, id === 100 ? 'complete' : 'spawning');
    assert.equal(session.results.size, 1);
    session.next();
    assert.equal(session.level, id === 100 ? 99 : 50);
    const restored = new Records(() => storage);
    assert.equal(restored.completed, 1);
    assertAllTracksPlayable(restored);
  }
});

test('reverse-order finishes reward distinct counts at 25/50/75/100, never track numbers', () => {
  const records = new Records(() => memory());
  for (let id = 100; id >= 1; id--) {
    const completed = 101 - id;
    assert.deepEqual(records.finish(id, 100), completed % 25 === 0 ? [completed] : []);
    assert.deepEqual(records.finish(id, 90), []);
    assert.equal(records.completed, completed);
    for (const milestone of [25, 50, 75, 100] as const) {
      assert.equal(records.unlocked(milestone), completed >= milestone);
    }
  }
});
