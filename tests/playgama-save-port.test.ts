import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlaygamaSavePort } from '../src/playgama-save-port.ts';
import { PlaygamaStorage, PENDING_KEY } from '../src/playgama-storage.ts';
import { PROGRESS_KEY, parseProgress } from '../src/progress.ts';
import { Records } from '../src/records.ts';
import { KEY as TUTORIAL_KEY } from '../src/tutorial.ts';

function memory() {
  const data = new Map<string, string>();
  return { data, getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); } };
}

function fixture() {
  const local = memory();
  const state: Record<string, unknown> = {};
  let supported = true;
  let offline = false;
  let fallbackCalls = 0;
  let writes = 0;
  const sdk = {
    platformService: { getIsCloudSaveSupported: () => supported },
    cloudSaveApi: {
      async getState() {
        if (offline) throw new Error('offline');
        return { ...state };
      },
      async setItems(value: Record<string, unknown>) {
        if (offline) throw new Error('offline');
        writes++;
        Object.assign(state, value);
      },
    },
  };
  // Models Bridge 2.3.1's resolved fallback and cache without claiming a live-provider test.
  const fallback = {
    async get(keys: string[]) { fallbackCalls++; return keys.map(local.getItem); },
    async set(keys: string[], values: string[]) {
      fallbackCalls++;
      keys.forEach((key, index) => local.setItem(key, values[index]));
    },
  };
  return { local, state, sdk, port: () => createPlaygamaSavePort(sdk, fallback),
    supported: (value: boolean) => { supported = value; },
    offline: (value: boolean) => { offline = value; },
    fallbackCalls: () => fallbackCalls, writes: () => writes };
}

function progress(completed: number[], best: number) {
  return JSON.stringify({ version: 2, completed, times: { 'course:1': { 1: best } }, legacy: {} });
}

function blocked(): never { throw new Error('SecurityError'); }

test('native cloud restores a fresh runtime after all browser data is lost', async () => {
  const f = fixture();
  const first = await PlaygamaStorage.load(f.port(), () => f.local);
  const records = new Records(() => first);
  records.finish(1, 120);
  records.finish(2, 230);
  first.setItem(TUTORIAL_KEY, 'true');
  await first.flush();
  f.local.data.clear();
  const fresh = await PlaygamaStorage.load(f.port(), blocked);
  assert.equal(new Records(() => fresh).completed, 2);
  assert.equal(new Records(() => fresh).get(1), 120);
  assert.equal(fresh.getItem(TUTORIAL_KEY), 'true');
  assert.equal(fresh.persistent, true);
  assert.equal(f.fallbackCalls(), 0);
});

test('cloud rejection cannot be masked by a fallback that resolves successfully', async t => {
  t.mock.method(console, 'warn', () => {});
  const f = fixture();
  const storage = await PlaygamaStorage.load(f.port(), () => f.local);
  f.offline(true);
  new Records(() => storage).finish(1, 120);
  await storage.flush();
  assert.equal(storage.persistent, false);
  assert.ok(f.local.getItem(PENDING_KEY)?.includes(PROGRESS_KEY));
  assert.equal(f.writes(), 0);
  assert.equal(f.fallbackCalls(), 0);
  f.offline(false);
  await storage.flush();
  assert.equal(storage.persistent, true);
  assert.deepEqual(parseProgress(String(f.state[PROGRESS_KEY])).completed, [1]);
});

test('failed or malformed native load never creates a fresh writable campaign', async () => {
  for (const kind of ['offline', 'shape', 'value']) {
    const f = fixture();
    if (kind === 'offline') f.offline(true);
    if (kind === 'shape') f.sdk.cloudSaveApi.getState = async () => null;
    if (kind === 'value') f.state[PROGRESS_KEY] = {};
    await assert.rejects(PlaygamaStorage.load(f.port(), () => f.local));
    assert.equal(f.writes(), 0);
    assert.equal(f.fallbackCalls(), 0);
    assert.equal(f.local.getItem(PENDING_KEY), null);
  }
});

test('local-only mode preserves its journal across fresh runtimes and later cloud availability', async () => {
  const f = fixture();
  f.supported(false);
  const first = await PlaygamaStorage.load(f.port(), () => f.local);
  new Records(() => first).finish(1, 120);
  first.setItem(TUTORIAL_KEY, 'true');
  await first.flush();
  assert.equal(first.persistent, false);
  const fresh = await PlaygamaStorage.load(f.port(), () => f.local);
  assert.equal(new Records(() => fresh).completed, 1);
  assert.ok(f.local.getItem(PENDING_KEY)?.includes(PROGRESS_KEY));
  assert.equal(fresh.persistent, false);
  f.supported(true);
  f.state[PROGRESS_KEY] = progress([2, 3], 100);
  f.state[TUTORIAL_KEY] = 'true';
  f.state.unrelated = { retained: true };
  await fresh.flush();
  assert.equal(fresh.persistent, true);
  assert.deepEqual(parseProgress(String(f.state[PROGRESS_KEY])).completed, [1, 2, 3]);
  assert.equal(parseProgress(String(f.state[PROGRESS_KEY])).times['course:1'][1], 100);
  assert.deepEqual(f.state.unrelated, { retained: true });
  assert.equal(f.local.getItem(PENDING_KEY), '{}');
});

test('unknown capability and blocked local-only storage fail closed', async () => {
  const f = fixture();
  await assert.rejects(PlaygamaStorage.load(createPlaygamaSavePort({}, f.port()), blocked), /capability unavailable/);
  f.supported(false);
  await assert.rejects(PlaygamaStorage.load(f.port(), blocked), /local storage unavailable/);
  assert.equal(f.fallbackCalls(), 0);
  assert.equal(f.writes(), 0);
});

test('retry preserves remote tutorial completion and rejects explicit negative acknowledgement', async () => {
  const f = fixture();
  f.state[TUTORIAL_KEY] = 'true';
  await f.port().set([TUTORIAL_KEY], ['false']);
  assert.equal(f.state[TUTORIAL_KEY], 'true');
  f.sdk.cloudSaveApi.setItems = async () => false;
  await assert.rejects(f.port().set([TUTORIAL_KEY], ['true']), /not acknowledged/);
});

test('later capability failure reports unconfirmed status without crashing UI status reads', async () => {
  const f = fixture();
  const storage = await PlaygamaStorage.load(f.port(), () => f.local);
  f.sdk.platformService.getIsCloudSaveSupported = () => { throw new Error('unavailable'); };
  assert.equal(storage.persistent, false);
});

test('Bridge mock mode uses local storage without claiming cloud confirmation', async () => {
  const f = fixture();
  const port = createPlaygamaSavePort(null, f.port(), 'mock');
  f.supported(false);
  const first = await PlaygamaStorage.load(port, () => f.local);
  new Records(() => first).finish(1, 120);
  await first.flush();
  const fresh = await PlaygamaStorage.load(port, () => f.local);
  assert.equal(new Records(() => fresh).completed, 1);
  assert.equal(fresh.persistent, false);
  assert.equal(f.writes(), 0);
  assert.ok(f.local.getItem(PENDING_KEY)?.includes(PROGRESS_KEY));
  for (const platform of ['playgama', 'playgama_sandbox', 'standalone', undefined]) {
    assert.throws(() => createPlaygamaSavePort(null, f.port(), platform).mode, /capability unavailable/);
  }
});

// Native v1.js (2026-10-27) predates the optional capability getter in wrap.v1.js.
test('Playgama native v1 restores cloud progress without the optional capability getter', async () => {
  const f = fixture();
  const sdk = { platformService: { getLanguage: () => 'en' }, cloudSaveApi: f.sdk.cloudSaveApi };
  f.state[PROGRESS_KEY] = progress([1, 2], 120);
  const port = createPlaygamaSavePort(sdk, f.port(), 'playgama');
  const storage = await PlaygamaStorage.load(port, blocked);
  assert.equal(new Records(() => storage).completed, 2);
  assert.equal(storage.persistent, true);
  assert.equal(f.fallbackCalls(), 0);
  for (const platform of ['standalone', 'playgama_sandbox', undefined]) {
    assert.throws(() => createPlaygamaSavePort(sdk, f.port(), platform).mode, /capability unavailable/);
  }
  assert.throws(() => createPlaygamaSavePort({ platformService: {} }, f.port(), 'playgama').mode);
});

test('legacy native capability never masks failed reads or negative cloud acknowledgement', async t => {
  t.mock.method(console, 'warn', () => {});
  const f = fixture();
  const port = createPlaygamaSavePort({ platformService: {}, cloudSaveApi: f.sdk.cloudSaveApi }, f.port(), 'playgama');
  f.offline(true);
  await assert.rejects(PlaygamaStorage.load(port, () => f.local), /offline/);
  assert.equal(f.local.getItem(PENDING_KEY), null);
  assert.equal(f.writes(), 0);
  f.offline(false);
  const storage = await PlaygamaStorage.load(port, () => f.local);
  f.sdk.cloudSaveApi.setItems = async () => false;
  new Records(() => storage).finish(1, 120);
  await storage.flush();
  assert.equal(storage.persistent, false);
  assert.ok(f.local.getItem(PENDING_KEY)?.includes(PROGRESS_KEY));
  assert.equal(f.fallbackCalls(), 0);
});


test('QA simulated storage works without a native SDK and never confirms cloud delivery', async () => {
  const local = memory();
  const simulated = memory();
  simulated.setItem(PROGRESS_KEY, progress([1, 2], 120));
  const fallback = {
    async get(keys: string[]) { return keys.map(simulated.getItem); },
    async set(keys: string[], values: string[]) {
      keys.forEach((key, index) => simulated.setItem(key, values[index]));
    },
  };
  const port = createPlaygamaSavePort(null, fallback, 'qa_tool');
  const storage = await PlaygamaStorage.load(port, () => local);
  assert.equal(new Records(() => storage).completed, 2);
  new Records(() => storage).finish(3, 230);
  await storage.flush();
  assert.equal(storage.persistent, false);
  assert.ok(local.getItem(PENDING_KEY)?.includes(PROGRESS_KEY));
  const reloaded = await PlaygamaStorage.load(port, () => local);
  assert.equal(new Records(() => reloaded).completed, 3);
  await assert.rejects(PlaygamaStorage.load(port, blocked), /local storage unavailable/);
  for (const id of ['playgama', 'standalone', 'playgama_sandbox', 'unknown']) {
    assert.throws(() => createPlaygamaSavePort(null, fallback, id).mode, /capability unavailable/);
  }
});
