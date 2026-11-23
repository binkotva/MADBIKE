import test from 'node:test';
import assert from 'node:assert/strict';
import { CONTROL_LAYOUT_KEY as KEY, parseControlLayout } from '../src/control-layout.ts';
import { ControlPreferences, controlsRecoveryStorage } from '../src/control-preferences.ts';
import { KeyboardContext, desktopKeyboard, type DrivingEvent } from '../src/keyboard-context.ts';
import { InputState } from '../src/input-state.ts';
import { Session } from '../src/session.ts';
import { PlaygamaStorage, PENDING_KEY } from '../src/playgama-storage.ts';

function memory(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const writes: [string, string][] = [];
  return { data, writes, getItem: (key: string) => data.get(key) ?? null,
    setItem(key: string, value: string) { writes.push([key, value]); data.set(key, value); } };
}
const arrow: DrivingEvent = { code: 'ArrowUp', repeat: false, isComposing: false,
  defaultPrevented: false, ctrlKey: false, altKey: false, metaKey: false, isTrusted: true };

test('strict preference hydration creates no default; failed explicit switch remains active', () => {
  for (const value of [null, undefined, 0, {}, [], 'Classic', 'true', '"classic"']) {
    assert.equal(parseControlLayout(value), null);
  }
  const store = memory();
  const prefs = new ControlPreferences(store);
  assert.equal(prefs.active, null);
  assert.equal(store.writes.length, 0);
  prefs.apply('classic');
  assert.equal(new ControlPreferences(store).active, 'classic');
  store.setItem = () => { throw new Error('quota'); };
  prefs.apply('alternative');
  assert.equal(prefs.active, 'alternative');
  assert.equal(prefs.warning, true);
  assert.equal(new ControlPreferences(store).active, 'classic');
});

test('portal can offer a driving layout before the player chooses a preference', () => {
  const store = memory();
  const prefs = new ControlPreferences(store, 'classic');
  prefs.activate();
  assert.equal(prefs.active, 'classic');
  assert.deepEqual(store.writes, []);
  store.data.set(KEY, 'alternative');
  prefs.activate();
  assert.equal(prefs.active, 'alternative');
});

test('same-value Apply retries and clears only preference write failure', () => {
  const store = memory();
  const write = store.setItem;
  store.setItem = () => { throw new Error('quota'); };
  const prefs = new ControlPreferences(store);
  prefs.apply('alternative');
  store.setItem = write;
  prefs.apply('alternative');
  assert.equal(prefs.warning, false);
  assert.equal(store.getItem(KEY), 'alternative');
});

test('unreadable preference storage is not an absent writable preference', () => {
  assert.throws(() => new ControlPreferences({ getItem() { throw new Error('read'); }, setItem() {} }));
});

test('controls-only recovery defers backfill and respects newer authority', () => {
  const local = memory({ [KEY]: 'alternative' });
  const cloud = memory({ [KEY]: 'invalid', unrelated: 'untouched' });
  const recovered = controlsRecoveryStorage(cloud, () => local);
  const prefs = new ControlPreferences(recovered);
  assert.equal(prefs.active, 'alternative');
  assert.equal(cloud.writes.length, 0);
  cloud.setItem(KEY, 'classic');
  prefs.activate();
  assert.equal(prefs.active, 'classic');
  assert.equal(cloud.getItem('unrelated'), 'untouched');
  prefs.apply('alternative');
  prefs.activate();
  assert.equal(prefs.active, 'alternative');
});

test('controls backfill failure preserves recovered choice and warning without legacy mutation', () => {
  const local = memory({ [KEY]: 'alternative' });
  const cloud = memory();
  cloud.setItem = () => { throw new Error('offline'); };
  const prefs = new ControlPreferences(controlsRecoveryStorage(cloud, () => local));
  prefs.activate();
  assert.equal(prefs.active, 'alternative');
  assert.equal(prefs.warning, true);
  assert.equal(local.writes.length, 0);
});

test('r14 desktop heuristic is conservative, independent of viewport or saved layout', () => {
  const base = { maxTouchPoints: 0, fine: true, hover: true, coarse: false };
  assert.equal(desktopKeyboard(base), true);
  for (const delta of [{ maxTouchPoints: 1 }, { maxTouchPoints: undefined }, { fine: false }, { hover: false }, { coarse: true }]) {
    assert.equal(desktopKeyboard({ ...base, ...delta }), false);
  }
});

for (const code of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyS', 'KeyA', 'KeyD']) {
  test(`r14 ${code} establishes one retained manual Pause with neutral trigger`, () => {
    const session = new Session(100);
    session.selectLevel(4);
    session.elapsedMs = 12340;
    const generation = session.generation;
    const input = new InputState();
    input.pointerDown(1, 'ArrowUp');
    const context = new KeyboardContext(false);
    const event = { ...arrow, code, key: 'ц' };
    assert.equal(context.promote(event, false, session, input), true);
    assert.equal(session.paused, true);
    assert.equal(session.elapsedMs, 12340);
    assert.equal(session.generation, generation);
    assert.equal(session.level, 4);
    assert.deepEqual(input.sample(), { throttle: 0, lean: 0 });
    session.suspensions.add('platform');
    session.resume();
    assert.equal(session.simulating, false);
    session.suspensions.delete('platform');
    input.keyDown(code, true);
    assert.deepEqual(input.sample(), { throttle: 0, lean: 0 });
    input.keyUp(code);
    input.keyDown(code);
    assert.notDeepEqual(input.sample(), { throttle: 0, lean: 0 });
    assert.equal(context.promote(event, false, session, input), false);
    assert.equal(session.paused, false);
  });
}

test('r14 excludes UI intent, handled/repeat/shortcut/composition/preboot and suspension contexts', () => {
  for (const code of ['ArrowUp', 'KeyW', 'KeyS', 'KeyA', 'KeyD']) {
    const event = { ...arrow, code };
    for (const delta of [{ repeat: true }, { isComposing: true }, { defaultPrevented: true },
      { ctrlKey: true }, { altKey: true }, { metaKey: true }, { isTrusted: false }, { code: 'Tab' }]) {
      const session = new Session(100);
      session.selectLevel(0);
      assert.equal(new KeyboardContext(false).promote({ ...event, ...delta }, false, session, new InputState()), false);
    }
    for (const state of ['menu', 'pause', 'tutorial', 'platform', 'widget']) {
      const session = new Session(100);
      if (state !== 'menu') session.selectLevel(0);
      if (state === 'pause') session.paused = true;
      if (state === 'tutorial' || state === 'platform') session.suspensions.add(state);
      assert.equal(new KeyboardContext(false).promote(event, state === 'widget', session, new InputState()), false);
    }
  }
});

test('Playgama isolates malformed controls, defers new backfill but replays explicit journal', async () => {
  for (const malformed of ['invalid', 42, { layout: 'classic' }]) {
    const local = memory({ [KEY]: 'alternative' });
    const remote = new Map<string, unknown>([[KEY, malformed]]);
    const writes: string[][] = [];
    const sdk = { async get(keys: string[]) { return keys.map(key => remote.get(key) ?? null); },
      async set(keys: string[], values: string[]) { writes.push(keys); keys.forEach((key, i) => remote.set(key, values[i])); } };
    const storage = await PlaygamaStorage.load(sdk, () => local);
    assert.equal(storage.getItem(KEY), 'alternative');
    assert.equal(writes.flat().includes(KEY), false);
    storage.activateControls();
    await storage.flush();
    assert.equal(remote.get(KEY), 'alternative');
    local.setItem(PENDING_KEY, JSON.stringify({ [KEY]: 'classic' }));
    const next = await PlaygamaStorage.load(sdk, () => local);
    assert.equal(next.getItem(KEY), 'classic');
    assert.equal(remote.get(KEY), 'classic');
  }
});

test('Playgama old async completion never replaces a newer explicit preference; failed retry is durable', async () => {
  const local = memory(); const remote = memory();
  let release: (() => void) | undefined;
  let fail = false;
  const sdk = { async get(keys: string[]) { return keys.map(remote.getItem); },
    async set(keys: string[], values: string[]) {
      if (!release) await new Promise<void>(resolve => { release = resolve; });
      if (fail) return false as const;
      keys.forEach((key, i) => remote.setItem(key, values[i]));
    } };
  const storage = await PlaygamaStorage.load(sdk, () => local);
  const prefs = new ControlPreferences(storage);
  prefs.apply('classic'); prefs.apply('alternative');
  assert.equal(prefs.warning, true);
  release?.(); await storage.flush();
  assert.equal(prefs.active, 'alternative'); assert.equal(remote.getItem(KEY), 'alternative');
  fail = true; prefs.apply('classic'); await storage.flush();
  assert.equal(prefs.warning, true);
  assert.equal(JSON.parse(local.getItem(PENDING_KEY)!)[KEY], 'classic');
  fail = false; prefs.apply('classic'); await storage.flush();
  assert.equal(prefs.warning, false); assert.equal(remote.getItem(KEY), 'classic');
});
