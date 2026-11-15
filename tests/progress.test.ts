import test from 'node:test';
import assert from 'node:assert/strict';
import { Records, RECORDS_KEY, RIDERS_KEY } from '../src/records.ts';
import { PROGRESS_KEY, parseProgress, mergeProgress } from '../src/progress.ts';
import { MIGRATION_KEY, migrateLocalSave } from '../src/cloud-storage.ts';
import { courseIdentity } from '../src/campaign.ts';
import { PREFERENCE_KEY, VOLUME_KEY } from '../src/music.ts';
import type { Track } from '../src/tracks.ts';

function memory(entries: Record<string, string> = {}) {
  const data = new Map(Object.entries(entries));
  return { data, getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); } };
}
const first: Track = { id: 1, group: 0, index: 0, name: 'fixture', startX: 0, finishX: 20,
  spawn: { x: 0, y: 6 }, points: [{ x: -10, y: 0 }, { x: 0, y: 0 }, { x: 20, y: 0 }, { x: 30, y: 0 }] };
const second: Track = { ...first, id: 2, index: 1 };

function save(completed: number[], times: Record<string, Record<string, number>>, legacy = {}) {
  return JSON.stringify({ version: 2, completed, times, legacy });
}

test('legacy credit, selected skin and archive survive migration and replay without duplicate rewards', async () => {
  const legacy = JSON.stringify(Object.fromEntries(Array.from({ length: 25 }, (_, i) => [i + 1, 100])));
  const storage = memory({ [RECORDS_KEY]: legacy,
    [RIDERS_KEY]: JSON.stringify({ selected: 0, granted: [25], unseen: [] }) });
  const records = new Records(() => storage);
  await records.useCourses([first, second]);
  assert.equal(records.completed, 25);
  assert.equal(records.canPlay(26), true);
  assert.equal(records.selected, 0);
  assert.equal(records.get(1), undefined);
  assert.equal(records.getLegacy(1), 100);
  assert.deepEqual(records.finish(1, 200), []);
  assert.equal(records.completed, 25);
  assert.equal(storage.getItem(RECORDS_KEY), legacy);
  const restored = new Records(() => storage);
  await restored.useCourses([first, second]);
  assert.equal(restored.get(1), 200);
  assert.equal(restored.get(2), undefined);
  assert.equal(restored.selected, 0);
  assert.equal(restored.isUnseen(25), false);
});

test('only the edited geometry loses comparable time; credit and every version remain available', async () => {
  const storage = memory();
  const records = new Records(() => storage);
  await records.useCourses([first, second]);
  records.finish(1, 100); records.finish(2, 200);
  const changed = { ...first, spawn: { x: 0, y: 7 } };
  await records.useCourses([changed, second]);
  assert.equal(records.get(1), undefined);
  assert.equal(records.get(2), 200);
  assert.equal(records.completed, 2);
  assert.equal(records.canPlay(3), true);
  records.finish(1, 300);
  const restored = new Records(() => storage);
  await restored.useCourses([first, second]);
  assert.equal(restored.get(1), 100);
  await restored.useCourses([changed, second]);
  assert.equal(restored.get(1), 300);
  assert.equal(restored.completed, 2);
});

test('cloud migration merges only matching course versions, retries safely and ignores the old marker', async () => {
  const a = await courseIdentity(first);
  const b = await courseIdentity({ ...first, finishX: 21 });
  const local = memory({ [PROGRESS_KEY]: save([1, 49], { [a]: { 1: 100 }, [b]: { 1: 300 } }),
    [RECORDS_KEY]: '{"49":100}' });
  const cloud = memory({ [PROGRESS_KEY]: save([1, 2], { [a]: { 1: 200, 2: 400 } }),
    [`${RECORDS_KEY}:crazygames-migrated`]: 'true' });
  const original = [...local.data];
  assert.throws(() => migrateLocalSave({ getItem: cloud.getItem, setItem(key, value) {
    if (key === MIGRATION_KEY) throw new Error('offline');
    cloud.setItem(key, value);
  } }, () => local), /offline/);
  assert.equal(cloud.getItem(MIGRATION_KEY), null);
  migrateLocalSave(cloud, () => local);
  const migrated = [...cloud.data];
  migrateLocalSave(cloud, () => local);
  assert.deepEqual([...cloud.data], migrated);
  assert.deepEqual([...local.data], original);
  const progress = parseProgress(cloud.getItem(PROGRESS_KEY));
  assert.deepEqual(progress.completed, [1, 2, 49]);
  assert.deepEqual(progress.times[a], { 1: 100, 2: 400 });
  assert.deepEqual(progress.times[b], { 1: 300 });
  assert.equal(progress.legacy[49], 100);
  const records = new Records(() => cloud);
  assert.equal(records.canPlay(3), true);
  assert.equal(records.canPlay(4), true);
});

test('malformed new cloud progress is preserved before any write', () => {
  const cloud = memory({ [PROGRESS_KEY]: '{broken', [RECORDS_KEY]: '{"1":100}' });
  const original = [...cloud.data];
  assert.throws(() => migrateLocalSave(cloud, () => memory({ [RECORDS_KEY]: '{"2":200}' })));
  assert.deepEqual([...cloud.data], original);
});

test('version keys cannot mutate inherited built-ins during merge', () => {
  const incoming = parseProgress(save([], { constructor: { 1: 100 }, toString: { 2: 200 } }));
  const merged = mergeProgress(parseProgress(null), incoming);
  assert.deepEqual(merged.times.constructor, { 1: 100 });
  assert.deepEqual(merged.times.toString, { 2: 200 });
  assert.equal(Object.hasOwn(Object, '1'), false);
  assert.equal(Object.hasOwn(Object.prototype.toString, '2'), false);
  assert.deepEqual(mergeProgress(merged, incoming), merged);
});


test('reordering follows source times without copying a best to a different course or losing credit', async () => {
  const storage = memory();
  const records = new Records(() => storage);
  await records.useCourses([first, second]);
  records.finish(1, 100);
  await records.useCourses([{ ...second, id: 1 }, { ...first, id: 2 }]);
  assert.equal(records.get(1), undefined);
  assert.equal(records.get(2), 100);
  assert.equal(records.hasCompleted(1), true);
  assert.equal(records.hasCompleted(2), false);
  records.finish(2, 200);
  assert.equal(records.get(2), 100);
  assert.equal(records.hasCompleted(2), true);
  assert.equal(records.completed, 2);
  const restored = new Records(() => storage);
  await restored.useCourses([{ ...second, id: 1 }, { ...first, id: 2 }]);
  assert.equal(restored.get(1), undefined);
  assert.equal(restored.get(2), 100);
  assert.equal(restored.canPlay(3), true);
});


test('actual old campaign migrates to all 30 originals without losing credit, bests, settings or milestone ownership', async () => {
  const { archive, original, easiest, tracks } = await import('./fixtures/courses.ts');
  const { loadSourceTracks, ORIGINAL_HASH, EASIEST_HASH } = await import('../src/tracks.ts');
  const classic = loadSourceTracks(original, ORIGINAL_HASH);
  const easy = loadSourceTracks(easiest, EASIEST_HASH);
  const previous = [classic[0], easy[4], classic[1], easy[3], classic[3], easy[12],
    easy[7], easy[10], easy[9], classic[4], easy[11], easy[13], ...loadSourceTracks(archive).slice(12)]
    .map((track, index) => ({ ...track, id: index + 1 }));
  const oldIds = await Promise.all(previous.map(courseIdentity));
  const currentIds = await Promise.all(tracks.map(courseIdentity));

  for (const milestone of [25, 50, 75, 100] as const) {
    const storage = memory({ [PREFERENCE_KEY]: 'false', [VOLUME_KEY]: '37' });
    const before = new Records(() => storage);
    await before.useCourses(previous);
    for (let id = 1; id <= milestone; id++) before.finish(id, id * 100);
    before.choose(0);
    for (const reward of [25, 50, 75, 100] as const) before.markSeen(reward);
    const saved = storage.getItem(PROGRESS_KEY);
    const riders = storage.getItem(RIDERS_KEY);
    const originalEntries = [...storage.data];

    for (let reload = 0; reload < 3; reload++) {
      const after = new Records(() => storage);
      await after.useCourses(tracks);
      assert.equal(after.completed, milestone);
      assert.equal(after.selected, 0);
      for (let id = 1; id <= 100; id++) {
        assert.equal(after.hasCompleted(id), id <= milestone);
        assert.equal(after.canPlay(id), true);
        const oldIndex = oldIds.indexOf(currentIds[id - 1]);
        const expected = oldIndex >= 0 && oldIndex < milestone ? (oldIndex + 1) * 100 : undefined;
        assert.equal(after.get(id), expected, `milestone ${milestone}, position ${id}`);
      }
      assert.deepEqual([...storage.data], originalEntries, 'hydration is idempotent and does not edit old saves');
    }

    const after = new Records(() => storage);
    await after.useCourses(tracks);
    assert.deepEqual(after.finish(3, 4320), [], 'new Slope at a credited position grants no duplicate reward');
    assert.equal(after.completed, milestone);
    assert.equal(storage.getItem(RIDERS_KEY), riders);
    const oldProgress = parseProgress(saved);
    const currentProgress = parseProgress(storage.getItem(PROGRESS_KEY));
    for (const [identity, times] of Object.entries(oldProgress.times)) {
      assert.deepEqual(currentProgress.times[identity], times, 'archived and moved source times remain intact');
    }
    const merged = mergeProgress(oldProgress, currentProgress);
    assert.deepEqual(mergeProgress(merged, oldProgress), merged, 'stale cloud data cannot undo new credit or times');
    assert.deepEqual(mergeProgress(merged, currentProgress), merged, 'repeated cloud merge is idempotent');
    storage.setItem(PROGRESS_KEY, JSON.stringify(merged));
    const restored = new Records(() => storage);
    await restored.useCourses(tracks);
    assert.equal(restored.get(2), 300, 'Shorty carries its old position-3 time');
    assert.equal(restored.get(3), 4320, 'Slope owns only its new time');
    assert.equal(restored.completed, milestone);
    assert.equal(storage.getItem(PREFERENCE_KEY), 'false');
    assert.equal(storage.getItem(VOLUME_KEY), '37');
  }
});
