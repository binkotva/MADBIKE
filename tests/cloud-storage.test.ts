import test from 'node:test';
import assert from 'node:assert/strict';
import { migrateLocalSave, MIGRATION_KEY } from '../src/cloud-storage.ts';
import { Records, RECORDS_KEY, RIDERS_KEY } from '../src/records.ts';
import { KEY as TUTORIAL_KEY, Tutorial } from '../src/tutorial.ts';
import { PREFERENCE_KEY } from '../src/music.ts';

function store(entries: Record<string, string> = {}) {
  const data = new Map(Object.entries(entries));
  return { data, getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); } };
}

test('one-time migration preserves both sets of bests, cloud preferences and original local data', () => {
  const local = store({ [RECORDS_KEY]: JSON.stringify({ 1: 120, 2: 200, 49: 100, 0: 10, 3: 101 }),
    [TUTORIAL_KEY]: 'true', [PREFERENCE_KEY]: 'false' });
  const original = [...local.data];
  const cloud = store({ [RECORDS_KEY]: JSON.stringify({ 1: 100, 2: 300, 4: 500 }), [PREFERENCE_KEY]: 'true' });
  migrateLocalSave(cloud, () => local);
  const records = new Records(() => cloud);
  assert.equal(records.completed, 4);
  assert.equal(records.getLegacy(1), 100);
  assert.equal(records.getLegacy(2), 200);
  assert.equal(records.getLegacy(4), 500);
  assert.equal(records.getLegacy(49), 100);
  assert.equal(records.canPlay(4), true);
  assert.equal(new Tutorial(() => cloud).needed, false);
  assert.equal(cloud.getItem(PREFERENCE_KEY), 'true');
  assert.deepEqual([...local.data], original);
  local.setItem(RECORDS_KEY, JSON.stringify({ 3: 10 }));
  migrateLocalSave(cloud, () => local);
  assert.equal(new Records(() => cloud).get(3), undefined);
});

test('selected skin migrates before Records reads and grants rewards', () => {
  const local = store({ [RECORDS_KEY]: JSON.stringify(Object.fromEntries(Array.from({ length: 50 }, (_, i) => [i + 1, 100]))),
    [RIDERS_KEY]: JSON.stringify({ selected: 25, granted: [25, 50], unseen: [] }) });
  const cloud = store();
  migrateLocalSave(cloud, () => local);
  assert.equal(new Records(() => cloud).selected, 25);
  new Records(() => cloud).finish(51, 200);
  assert.equal(new Records(() => cloud).get(51), 200);
  assert.equal(new Records(() => local).get(51), undefined);
});

test('unreadable cloud saves and SDK read failure are never overwritten', () => {
  const local = store({ [RECORDS_KEY]: '{"1":100}' });
  const cloud = store({ [RECORDS_KEY]: '{broken' });
  assert.throws(() => migrateLocalSave(cloud, () => local));
  assert.equal(cloud.getItem(RECORDS_KEY), '{broken');
  assert.equal(cloud.getItem(MIGRATION_KEY), null);
  assert.throws(() => migrateLocalSave({ getItem() { throw new Error('offline'); },
    setItem() { assert.fail('Must not overwrite an unreadable cloud save'); } }, () => local));
});

test('malformed or inaccessible local saves cannot erase cloud progress', () => {
  const cloud = store({ [RECORDS_KEY]: '{"1":100}' });
  migrateLocalSave(cloud, () => { throw new Error('denied'); });
  assert.equal(new Records(() => cloud).getLegacy(1), 100);
  migrateLocalSave(cloud, () => store({ [RECORDS_KEY]: '[]' }));
  assert.equal(new Records(() => cloud).getLegacy(1), 100);
});

test('partial SDK write failure is retried without losing records or migration data', () => {
  const cloud = store();
  const local = store({ [RECORDS_KEY]: '{"1":100}', [TUTORIAL_KEY]: 'true' });
  assert.throws(() => migrateLocalSave({ getItem: cloud.getItem, setItem(key, value) {
    if (key === TUTORIAL_KEY) throw new Error('dataLimitExcedeed');
    cloud.setItem(key, value);
  } }, () => local));
  assert.equal(cloud.getItem(MIGRATION_KEY), null);
  migrateLocalSave(cloud, () => local);
  assert.equal(cloud.getItem(MIGRATION_KEY), 'true');
  assert.equal(new Records(() => cloud).completed, 1);
});

test('legacy later-track completion retains one credit while all tracks remain accessible', () => {
  const records = new Records(() => store({ [RECORDS_KEY]: '{"49":100}' }));
  assert.equal(records.completed, 1);
  assert.equal(records.getLegacy(1), undefined);
  assert.equal(records.canPlay(2), true);
});


test('malformed legacy preferences remain local and cannot poison the SDK store', () => {
  const local = store({ [RIDERS_KEY]: '{broken', [PREFERENCE_KEY]: 'unexpected', [TUTORIAL_KEY]: 'yes' });
  const cloud = store();
  migrateLocalSave(cloud, () => local);
  assert.equal(cloud.getItem(RIDERS_KEY), null);
  assert.equal(cloud.getItem(PREFERENCE_KEY), null);
  assert.equal(cloud.getItem(TUTORIAL_KEY), null);
  assert.equal(local.getItem(RIDERS_KEY), '{broken');
});
