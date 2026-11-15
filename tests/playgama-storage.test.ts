import test from 'node:test';
import assert from 'node:assert/strict';
import { PlaygamaStorage, PENDING_KEY, type PlaygamaStoragePort } from '../src/playgama-storage.ts';
import { PROGRESS_KEY, parseProgress } from '../src/progress.ts';
import { Records, RECORDS_KEY, RIDERS_KEY } from '../src/records.ts';
import { PREFERENCE_KEY, VOLUME_KEY } from '../src/music.ts';
import { KEY as TUTORIAL_KEY, LEGACY_KEY } from '../src/tutorial.ts';

function memory() {
  const data = new Map<string, string>();
  return { data, getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); } };
}
function host() {
  const store = memory();
  const writes: string[][] = [];
  const sdk: PlaygamaStoragePort = {
    async get(keys, parse) {
      assert.equal(parse, false);
      return keys.map(store.getItem);
    },
    async set(keys, values) {
      writes.push([...keys]);
      keys.forEach((key, index) => store.setItem(key, values[index]));
    },
  };
  return { store, sdk, writes };
}
function blocked(): never { throw new Error('SecurityError'); }
function progress(completed: number[], time: number) {
  return JSON.stringify({ version: 2, completed, times: { 'course:1': { 1: time } }, legacy: {} });
}

test('finish survives a fresh SDK/Records session without direct localStorage', async () => {
  const remote = host();
  const storage = await PlaygamaStorage.load(remote.sdk, blocked);
  const records = new Records(() => storage);
  records.finish(1, 12340);
  records.finish(2, 11110);
  await storage.flush();
  const next = await PlaygamaStorage.load(remote.sdk, blocked);
  const reopened = new Records(() => next);
  assert.equal(reopened.completed, 2);
  assert.equal(reopened.canPlay(3), true);
  assert.equal(reopened.get(1), 12340);
  assert.equal(next.persistent, true);
});

test('migration unions completions and keeps faster versioned and legacy times', async () => {
  const remote = host();
  const local = memory();
  remote.store.setItem(PROGRESS_KEY, progress([1, 2], 200));
  local.setItem(PROGRESS_KEY, progress([1, 3], 100));
  local.setItem(RECORDS_KEY, '{"4":300}');
  local.setItem(VOLUME_KEY, '35');
  local.setItem(PREFERENCE_KEY, 'false');
  local.setItem(TUTORIAL_KEY, 'true');
  local.setItem(RIDERS_KEY, '{"selected":0,"granted":[],"unseen":[]}');
  const original = local.getItem(PROGRESS_KEY);
  const storage = await PlaygamaStorage.load(remote.sdk, () => local);
  const merged = parseProgress(storage.getItem(PROGRESS_KEY));
  assert.deepEqual(merged.completed, [1, 2, 3, 4]);
  assert.equal(merged.times['course:1'][1], 100);
  assert.equal(merged.legacy[4], 300);
  assert.equal(storage.getItem(VOLUME_KEY), '35');
  assert.equal(storage.getItem(PREFERENCE_KEY), 'false');
  assert.equal(storage.getItem(TUTORIAL_KEY), 'true');
  assert.equal(storage.getItem(RIDERS_KEY), local.getItem(RIDERS_KEY));
  assert.equal(local.getItem(PROGRESS_KEY), original);
  assert.equal(remote.store.getItem(PROGRESS_KEY), storage.getItem(PROGRESS_KEY));
});

test('capture old browser data before the SDK removes its local shadows', async () => {
  const remote = host();
  const local = memory();
  local.setItem(PROGRESS_KEY, progress([1, 2, 3], 100));
  const read = remote.sdk.get;
  remote.sdk.get = async (keys, parse) => {
    local.data.delete(PROGRESS_KEY);
    return read(keys, parse);
  };
  const storage = await PlaygamaStorage.load(remote.sdk, () => local);
  assert.equal(new Records(() => storage).completed, 3);
});

test('immediate refresh recovers pending progress even before the first SDK write resolves', async () => {
  const remote = host();
  const local = memory();
  const storage = await PlaygamaStorage.load(remote.sdk, () => local);
  const write = remote.sdk.set;
  remote.sdk.set = () => new Promise<void>(() => {});
  const records = new Records(() => storage);
  records.finish(1, 120);
  records.finish(2, 230);
  assert.equal(storage.persistent, false);
  assert.ok(local.getItem(PENDING_KEY)?.includes(PROGRESS_KEY));
  // Simulate the old page being discarded and a fresh SDK/page starting.
  remote.sdk.set = write;
  const next = await PlaygamaStorage.load(remote.sdk, () => local);
  const reopened = new Records(() => next);
  assert.equal(reopened.completed, 2);
  assert.equal(reopened.get(2), 230);
  assert.equal(next.persistent, true);
  assert.equal(local.getItem(PENDING_KEY), '{}');
});

test('serialized writes retain a newer finish arriving during an older request', async () => {
  const remote = host();
  const storage = await PlaygamaStorage.load(remote.sdk, blocked);
  const write = remote.sdk.set;
  let release: () => void = () => {};
  let calls = 0;
  remote.sdk.set = async (keys, values) => {
    if (++calls === 1) await new Promise<void>(resolve => { release = resolve; });
    await write(keys, values);
  };
  const records = new Records(() => storage);
  records.finish(1, 120);
  records.finish(2, 230);
  records.finish(3, 340);
  release();
  await storage.flush();
  assert.equal(calls, 2);
  assert.deepEqual(parseProgress(remote.store.getItem(PROGRESS_KEY)).completed, [1, 2, 3]);
});

test('failed writes retain the latest value and retry on explicit lifecycle flush', async t => {
  t.mock.method(console, 'warn', () => {});
  const remote = host();
  const local = memory();
  const storage = await PlaygamaStorage.load(remote.sdk, () => local);
  const write = remote.sdk.set;
  remote.sdk.set = async () => { throw new Error('offline'); };
  new Records(() => storage).finish(1, 120);
  await storage.flush();
  assert.equal(storage.persistent, false);
  assert.ok(local.getItem(PENDING_KEY)?.includes(PROGRESS_KEY));
  remote.sdk.set = write;
  await storage.flush();
  assert.equal(storage.persistent, true);
  assert.deepEqual(parseProgress(remote.store.getItem(PROGRESS_KEY)).completed, [1]);
});

test('read rejection, malformed response and corrupt remote progress never write a fresh save', async () => {
  for (const kind of ['reject', 'shape', 'progress']) {
    const remote = host();
    if (kind === 'reject') remote.sdk.get = async () => { throw new Error('offline'); };
    if (kind === 'shape') remote.sdk.get = async () => [];
    if (kind === 'progress') remote.store.setItem(PROGRESS_KEY, '{broken');
    await assert.rejects(PlaygamaStorage.load(remote.sdk, blocked));
    assert.equal(remote.writes.length, 0);
  }
});

test('local quota failure does not disable working SDK persistence', async () => {
  const remote = host();
  const storage = await PlaygamaStorage.load(remote.sdk, () => ({
    getItem() { return null; }, setItem() { throw new Error('QuotaExceededError'); },
  }));
  new Records(() => storage).finish(1, 120);
  await storage.flush();
  assert.equal(storage.persistent, true);
  assert.deepEqual(parseProgress(remote.store.getItem(PROGRESS_KEY)).completed, [1]);
});

test('acknowledged SDK preferences win over old local values; pending changes recover', async () => {
  const remote = host();
  const local = memory();
  remote.store.setItem(VOLUME_KEY, '70');
  local.setItem(VOLUME_KEY, '20');
  let storage = await PlaygamaStorage.load(remote.sdk, () => local);
  assert.equal(storage.getItem(VOLUME_KEY), '70');
  local.setItem(PENDING_KEY, JSON.stringify({ [VOLUME_KEY]: '45' }));
  storage = await PlaygamaStorage.load(remote.sdk, () => local);
  assert.equal(storage.getItem(VOLUME_KEY), '45');
  assert.equal(remote.store.getItem(VOLUME_KEY), '45');
});


test('a finish in the completion microtask cannot get stranded behind a settled write', async () => {
  const remote = host();
  const storage = await PlaygamaStorage.load(remote.sdk, blocked);
  const records = new Records(() => storage);
  records.finish(1, 120);
  queueMicrotask(() => records.finish(2, 230));
  await storage.flush();
  assert.deepEqual(parseProgress(remote.store.getItem(PROGRESS_KEY)).completed, [1, 2]);
  assert.equal(storage.persistent, true);
});

test('corrupt pending progress is preserved and prevents a fresh writable campaign', async () => {
  const remote = host();
  const local = memory();
  const raw = JSON.stringify({ [PROGRESS_KEY]: '{broken' });
  local.setItem(PENDING_KEY, raw);
  await assert.rejects(PlaygamaStorage.load(remote.sdk, () => local));
  assert.equal(local.getItem(PENDING_KEY), raw);
  assert.equal(remote.writes.length, 0);
});

test('v2 tutorial survives SDK reload and a stale false journal without overwriting v1', async () => {
  const remote = host();
  remote.store.setItem(TUTORIAL_KEY, 'true');
  remote.store.setItem(LEGACY_KEY, 'true');
  const local = memory();
  local.setItem(TUTORIAL_KEY, 'false');
  local.setItem(PENDING_KEY, JSON.stringify({ [TUTORIAL_KEY]: 'false' }));
  const storage = await PlaygamaStorage.load(remote.sdk, () => local);
  assert.equal(storage.getItem(TUTORIAL_KEY), 'true');
  assert.equal(storage.getItem(LEGACY_KEY), 'true');
  await storage.flush();
  const reloaded = await PlaygamaStorage.load(remote.sdk, blocked);
  assert.equal(reloaded.getItem(TUTORIAL_KEY), 'true');
  assert.equal(reloaded.getItem(LEGACY_KEY), 'true');
});

test('unconfirmed local fallback keeps the recovery journal and never claims persistence', async () => {
  const remote = host();
  const local = memory();
  remote.sdk.set = async () => false;
  const storage = await PlaygamaStorage.load(remote.sdk, () => local);
  new Records(() => storage).finish(1, 120);
  await storage.flush();
  assert.equal(storage.persistent, false);
  assert.ok(local.getItem(PENDING_KEY)?.includes(PROGRESS_KEY));
});
