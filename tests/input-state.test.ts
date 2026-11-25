import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { ScriptTarget, transpileModule } from 'typescript';
import { InputState } from '../src/input-state.ts';
import { isDrivingKey } from '../src/control-layout.ts';
import { KeyboardContext } from '../src/keyboard-context.ts';
import { Session } from '../src/session.ts';
import { Scheduler } from '../src/scheduler.ts';
import { bindRideInput } from '../src/ride-input.ts';
import { publicPlatformTarget } from '../scripts/build-identity.mjs';

test('actual main keyboard router uses physical code and preserves UI, blur and modal gates', () => {
  const source = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
  const mount = source.slice(source.indexOf('function mountInput()'), source.indexOf('\nfunction showStartupFailure('));
  assert.ok(mount.startsWith('function mountInput()') && mount.endsWith('\n'));
  const policy = source.match(/^const hostOwnsEscape = .+;$/m)?.[0];
  assert.ok(policy, 'the production entry owns the target default, not a fixture');
  assert.match(source, /new ControlDialog\(game, controlPreferences, applyLayout, hostOwnsEscape\)/);
  assert.match(source, /new MusicCredits\(hostOwnsEscape\)/);
  const code = transpileModule(`${policy}\n${mount}\nmountInput();`.replace('import.meta.env.VITE_PLATFORM', 'target'), {
    compilerOptions: { target: ScriptTarget.ES2022 },
  }).outputText;
  for (const mode of ['stage', 'yandex', 'crazygames', 'playgama']) for (const layout of ['classic', 'alternative'] as const) {
    const hostOwnsEscape = mode === 'playgama';
    const listeners = new Map<string, ((event: object) => void)[]>();
    const documentListeners = new Map<string, ((event: object) => void)[]>();
    const effects: string[] = [];
    const noOp = () => {};
    const inertNode = { addEventListener: noOp, querySelectorAll: () => [] };
    class ElementFixture {
      ui: boolean;
      dataset: Record<string, string> = {};
      constructor(ui: boolean) { this.ui = ui; }
      closest() { return this.ui ? this : null; }
    }
    const input = new InputState();
    input.setLayout(layout);
    const session = new Session(100);
    session.selectLevel(0);
    const dialog = { open: false };
    const keyboard = new KeyboardContext(true);
    const actions: string[] = [];
    let canTouchDrive = () => false;
    let rankingVisible = false;
    const sandbox = {
      menu: { ...inertNode, querySelector: () => null },
      menuPage: 'tracks',
      Element: ElementFixture, HTMLInputElement: ElementFixture,
      target: publicPlatformTarget(mode),
      document: { ...inertNode, hidden: false,
        body: { classList: { toggle: () => effects.push('focus-cue'), remove: noOp } },
        addEventListener(type: string, handler: (event: object) => void) {
          documentListeners.set(type, [...documentListeners.get(type) ?? [], handler]);
        },
      },
      window: { addEventListener(type: string, handler: (event: object) => void) {
        listeners.set(type, [...listeners.get(type) ?? [], handler]);
      } },
      retry: inertNode, pause: inertNode, musicButton: inertNode, panel: inertNode,
      touch: null, overlay: { hidden: true }, musicCredits: null as { open: boolean } | null, controlDialog: dialog,
      riderOpen: false, keyboard, desktopControls: false, session, inputState: input, isDrivingKey,
      bindRideInput(...args: Parameters<typeof bindRideInput>) {
        canTouchDrive = args[3];
        bindRideInput(...args);
      },
      music: { activate: () => effects.push('music') }, advertising: { busy: false }, previousTime: 0,
      platform: { flushStorage: noOp }, performance: { now: () => 25000 }, invalidateScene: noOp,
      action: (value: string) => actions.push(value), paintInput: () => effects.push('paint'), updateMusic: noOp,
      clearInput: () => input.clear(),
    };
    runInNewContext(code, sandbox);
    assert.equal(canTouchDrive(), true, 'keyboard availability alone does not remove hybrid touch');
    sandbox.desktopControls = true;
    assert.equal(canTouchDrive(), false, 'hidden desktop controls cannot accept driving input');
    sandbox.desktopControls = false;
    session.suspensions.add('tutorial');
    assert.equal(canTouchDrive(), false);
    session.suspensions.delete('tutorial');
    const send = (type: string, overrides: Record<string, unknown> = {}) => {
      const event = { code: 'KeyW', key: 'ц', repeat: false, isTrusted: true,
        defaultPrevented: false, isComposing: false, altKey: false, ctrlKey: false, metaKey: false,
        target: new ElementFixture(false), preventDefault() { this.defaultPrevented = true; },
        stopPropagation() { assert.fail('window/document keyboard handlers must not stop propagation'); }, ...overrides };
      if (type === 'keydown' || type === 'keyup') {
        for (const listener of documentListeners.get(type) ?? []) listener(event);
      }
      for (const listener of listeners.get(type) ?? []) listener(event);
      return event;
    };
    const expected = layout === 'classic' ? { throttle: 1, lean: 0 } : { throttle: 0, lean: 1 };
    assert.equal(send('keydown').defaultPrevented, true);
    assert.deepEqual(input.sample(), expected, 'Cyrillic key does not change KeyW position');
    send('keydown', { code: 'ArrowUp', key: 'ArrowUp' });
    send('keyup');
    assert.deepEqual(input.sample(), expected);
    send('keyup', { code: 'ArrowUp' });
    for (const excluded of [{ ctrlKey: true }, { metaKey: true }, { altKey: true },
      { isComposing: true }, { defaultPrevented: true }, { target: new ElementFixture(true) }]) {
      send('keydown', excluded);
      assert.deepEqual(input.sample(), { throttle: 0, lean: 0 });
    }
    dialog.open = true;
    send('keydown');
    assert.deepEqual(input.sample(), { throttle: 0, lean: 0 });
    dialog.open = false;
    send('keydown');
    send('blur');
    assert.equal(session.paused, true);
    assert.deepEqual(input.sample(), { throttle: 0, lean: 0 });
    sandbox.document.hidden = true;
    for (const listener of documentListeners.get('visibilitychange') ?? []) listener({});
    assert.ok(session.suspensions.has('hidden'));
    sandbox.document.hidden = false;
    for (const listener of documentListeners.get('visibilitychange') ?? []) listener({});
    assert.equal(session.suspensions.has('hidden'), false);
    assert.equal(session.simulating, false, 'restoring a hidden tab preserves the focus-loss pause');
    assert.equal(sandbox.previousTime, 25000, 'background wall time cannot accumulate on restore');
    session.resume();
    send('keydown', { repeat: true });
    assert.deepEqual(input.sample(), { throttle: 0, lean: 0 });
    dialog.open = true;
    send('keyup', { ctrlKey: true, target: new ElementFixture(true) });
    dialog.open = false;
    send('keydown');
    assert.deepEqual(input.sample(), expected, 'modal/modified keyup still releases the latch');
    send('keydown', { code: 'KeyR' });
    send('keydown', { code: 'Escape' });
    assert.deepEqual(actions, hostOwnsEscape ? ['retry'] : ['retry', 'pause']);
    session.selecting = rankingVisible = true;
    sandbox.menuPage = 'ranking';
    const previousCount = actions.length;
    send('keydown', { code: 'Escape', key: 'Escape' });
    assert.deepEqual(actions.slice(previousCount), hostOwnsEscape ? [] : ['rank-back']);
    sandbox.menuPage = 'tracks';
    session.selecting = rankingVisible = false;
    if (!hostOwnsEscape) continue;
    for (const state of ['ride', 'pause', 'menu', 'riders', 'controls', 'credits', 'platform', 'ad']) {
      session.paused = state === 'pause';
      session.selecting = state === 'menu';
      sandbox.riderOpen = state === 'riders';
      dialog.open = state === 'controls';
      sandbox.musicCredits = state === 'credits' ? { open: true } : null;
      sandbox.advertising.busy = state === 'ad';
      if (state === 'platform') session.suspensions.add('platform');
      else session.suspensions.delete('platform');
      for (const key of [{ code: 'Escape', key: 'Escape' }, { code: '', key: 'Escape' }, { code: 'Escape', key: '' }]) {
        for (const repeat of [false, true]) {
          const previous = JSON.stringify({ actions, effects, input: input.sample(), session });
          for (const type of ['keydown', 'keyup']) {
            assert.equal(send(type, { ...key, repeat }).defaultPrevented, false, `${state} ${type}`);
          }
          assert.equal(JSON.stringify({ actions, effects, input: input.sample(), session }), previous,
            `host Escape has no game, music, focus-cue or release side effects in ${state}`);
        }
      }
    }
    dialog.open = false;
    for (const name of ['pause', 'resume', 'close-riders']) {
      const target = new ElementFixture(true);
      target.dataset.action = name;
      for (const listener of documentListeners.get('click') ?? []) listener({ target });
      assert.equal(actions.at(-1), name, 'visible actions remain wired');
    }
  }
});

test('physical WASD aliases mirror every arrow in both layouts without doubling actions', () => {
  const bindings = [
    ['ArrowUp', 'KeyW', { throttle: 1, lean: 0 }, { throttle: 0, lean: 1 }],
    ['ArrowDown', 'KeyS', { throttle: -1, lean: 0 }, { throttle: 0, lean: -1 }],
    ['ArrowLeft', 'KeyA', { throttle: 0, lean: -1 }, { throttle: -1, lean: 0 }],
    ['ArrowRight', 'KeyD', { throttle: 0, lean: 1 }, { throttle: 1, lean: 0 }],
  ] as const;
  for (const layout of ['classic', 'alternative'] as const) {
    for (const [arrow, alias, classic, alternative] of bindings) {
      const expected = layout === 'classic' ? classic : alternative;
      for (const released of [arrow, alias]) {
        const input = new InputState();
        input.setLayout(layout);
        input.keyDown(alias);
        assert.deepEqual(input.sample(), expected, `${layout} ${alias}`);
        input.keyDown(arrow);
        input.keyDown(alias, true);
        assert.deepEqual(input.sample(), expected);
        input.keyUp(released);
        input.keyUp(released);
        assert.deepEqual(input.sample(), expected, 'the other physical owner stays held');
        input.keyUp(released === arrow ? alias : arrow);
        assert.deepEqual(input.sample(), { throttle: 0, lean: 0 });
      }
    }
  }
});

test('Alternative maps only keyboard owners and preserves touch action feedback', () => {
  const input = new InputState();
  input.setLayout('alternative');
  input.keyDown('ArrowRight');
  input.keyDown('ArrowUp');
  assert.deepEqual(input.sample(), { throttle: 1, lean: 1 });
  assert.equal(input.pressed('ArrowUp'), true);
  input.pointerDown(8, 'ArrowLeft');
  assert.deepEqual(input.sample(), { throttle: 1, lean: 0 });
  input.keyUp('ArrowUp');
  assert.deepEqual(input.sample(), { throttle: 1, lean: -1 });
});

test('mixed aliases neutralize opposing axes and preserve independent touch owners', () => {
  for (const layout of ['classic', 'alternative'] as const) {
    const input = new InputState();
    input.setLayout(layout);
    input.keyDown('KeyW');
    input.keyDown('ArrowDown');
    input.keyDown('KeyA');
    input.keyDown('ArrowRight');
    assert.deepEqual(input.sample(), { throttle: 0, lean: 0 });
    input.pointerDown(1, 'ArrowUp');
    input.pointerDown(2, 'ArrowRight');
    input.keyUp('KeyW');
    input.keyUp('ArrowDown');
    input.keyUp('KeyA');
    input.keyUp('ArrowRight');
    assert.deepEqual(input.sample(), { throttle: 1, lean: 1 });
    input.keyDown(layout === 'classic' ? 'KeyS' : 'KeyA');
    assert.deepEqual(input.sample(), { throttle: 0, lean: 1 });
    input.pointerEnd(1);
    assert.deepEqual(input.sample(), { throttle: -1, lean: 1 });
  }
});

test('all held aliases require release after clear or layout switch; stale releases stay isolated', () => {
  for (const code of ['KeyW', 'KeyS', 'KeyA', 'KeyD']) {
    for (const boundary of ['clear', 'layout']) {
      const input = new InputState();
      input.keyDown(code);
      input.pointerDown(7, 'ArrowUp');
      if (boundary === 'layout') input.setLayout('alternative');
      else input.clear();
      input.keyDown(code, true);
      input.keyDown(code);
      input.pointerDown(7, 'ArrowUp');
      assert.deepEqual(input.sample(), { throttle: 0, lean: 0 });
      input.keyUp(code);
      input.keyDown(code, true);
      assert.deepEqual(input.sample(), { throttle: 0, lean: 0 });
      input.keyDown(code);
      assert.notDeepEqual(input.sample(), { throttle: 0, lean: 0 });
      input.clear();
      input.pointerDown(8, 'ArrowRight');
      input.keyUp(code);
      input.keyUp(code);
      input.pointerEnd(7);
      assert.deepEqual(input.sample(), { throttle: 0, lean: 1 });
    }
  }
});

test('a boundary requires release and fresh input, not autorepeat or an old contact', () => {
  const input = new InputState();
  input.keyDown('ArrowUp');
  input.pointerDown(2, 'ArrowRight');
  input.setLayout('alternative');
  input.keyDown('ArrowUp', true);
  input.keyDown('ArrowLeft', true);
  input.pointerDown(2, 'ArrowRight');
  assert.deepEqual(input.sample(), { throttle: 0, lean: 0 });
  input.keyUp('ArrowUp');
  input.pointerEnd(2);
  input.keyDown('ArrowUp');
  input.pointerDown(2, 'ArrowUp');
  assert.deepEqual(input.sample(), { throttle: 1, lean: 1 });
});

for (const lean of ['ArrowLeft', 'ArrowRight']) {
  for (const gasFirst of [true, false]) {
    test(`gas and ${lean}, gas first=${gasFirst}, independent releases`, () => {
      for (const releaseGasFirst of [true, false]) {
        const input = new InputState();
        const actions = gasFirst ? [[1, 'ArrowUp'], [2, lean]] : [[2, lean], [1, 'ArrowUp']];
        for (const [id, action] of actions) input.pointerDown(Number(id), String(action));
        const direction = lean === 'ArrowLeft' ? -1 : 1;
        assert.deepEqual(input.sample(), { throttle: 1, lean: direction });
        input.pointerEnd(releaseGasFirst ? 1 : 2);
        assert.deepEqual(input.sample(), releaseGasFirst ? { throttle: 0, lean: direction } : { throttle: 1, lean: 0 });
        input.pointerEnd(releaseGasFirst ? 2 : 1);
        assert.deepEqual(input.sample(), { throttle: 0, lean: 0 });
      }
    });
  }
}

test('two contacts and a keyboard hold share an action until the last owner releases', () => {
  const input = new InputState();
  input.pointerDown(4, 'ArrowUp');
  input.pointerDown(9, 'ArrowUp');
  input.keyDown('ArrowUp');
  input.pointerEnd(4);
  input.pointerEnd(4); // Cancellation followed by lost capture is idempotent.
  input.keyUp('ArrowUp');
  assert.equal(input.sample().throttle, 1);
  input.pointerEnd(9);
  assert.equal(input.sample().throttle, 0);
});

test('lifecycle clear removes every owner and late releases cannot affect a new attempt', () => {
  const input = new InputState();
  input.keyDown('ArrowLeft');
  input.pointerDown(1, 'ArrowUp');
  input.pointerDown(2, 'ArrowRight');
  input.clear();
  assert.deepEqual(input.sample(), { throttle: 0, lean: 0 });
  input.pointerDown(3, 'ArrowUp');
  input.pointerEnd(1);
  input.pointerEnd(2);
  input.keyUp('ArrowLeft');
  assert.deepEqual(input.sample(), { throttle: 1, lean: 0 });
});

test('keyboard chords and opposing directions retain existing axis behavior', () => {
  const input = new InputState();
  input.keyDown('ArrowUp'); input.keyDown('ArrowRight');
  assert.deepEqual(input.sample(), { throttle: 1, lean: 1 });
  input.keyDown('ArrowDown'); input.keyDown('ArrowLeft');
  assert.deepEqual(input.sample(), { throttle: 0, lean: 0 });
  input.keyUp('ArrowDown'); input.keyUp('ArrowRight');
  assert.deepEqual(input.sample(), { throttle: 1, lean: -1 });
});

test('clearing a ride discards pending transitions and the last simulated hold', () => {
  const input = new InputState();
  input.keyDown('ArrowRight', false, 8);
  input.pointerDown(3, 'ArrowUp', 21);
  assert.deepEqual(input.sampleAt(15), { throttle: 0, lean: 1 });
  input.clear();
  assert.deepEqual(input.sampleAt(30), { throttle: 0, lean: 0 });
  input.pointerEnd(3, 31);
  input.pointerDown(3, 'ArrowUp', 33);
  assert.deepEqual(input.sampleAt(45), { throttle: 1, lean: 0 });
});

test('the live frame consumes first-interval input from activation on select, begin, resume and retry', () => {
  const source = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
  // Exercise the production entry's clock boundaries and frame, with rendering and storage stubbed.
  const functions = ['action', 'transition', 'suspensionChanged', 'clearInput', 'frame'].map(name => {
    const start = source.indexOf(`function ${name}(`);
    return source.slice(start, source.indexOf('\n}', start) + 2);
  });
  const script = transpileModule(functions.join('\n'), { compilerOptions: { target: ScriptTarget.ES2022 } }).outputText;
  for (const activation of ['select', 'begin', 'resume', 'retry', 'platform']) {
    const session = new Session(1);
    const input = new InputState();
    const applied: number[] = [];
    const noop = () => {};
    const bodies = [{ x: 0, y: 0 }];
    const clock = { now: () => 1000 };
    const sandbox = {
      session, inputState: input, previousTime: 100, scheduler: new Scheduler(), performance: clock,
      advertising: { busy: false, transition: (f: () => void) => f(), observe: noop },
      musicCredits: undefined, controlDialog: undefined, riderOpen: false,
      motion: { rebase: noop, capture: noop, sample: () => ({ bodies }), frame: { bodies } },
      platform: { gameplay: noop }, renderer: { advance: noop, observe: noop },
      document: { hidden: false }, routeProgress: { setTrack: noop, update: noop },
      sceneRedraw: { shouldDraw: () => false }, tracks: [{}], replayInputs: '', MAX_REPLAY_STEPS: 100,
      physics: { step: (input: { lean: number }) => { applied.push(input.lean); return { wheelContact: false, status: 4 }; },
        bodies, core: {} },
      overlayKey: '', tutorial: { observe: noop }, encodeStep: () => '', paintInput: noop, refreshAttempt: noop,
      renderHud: noop, updateMusic: noop, requestAnimationFrame: noop,
    };
    runInNewContext(script, sandbox);
    if (activation !== 'select') session.selectLevel(0);
    if (activation === 'begin') session.suspensions.add('tutorial');
    if (activation === 'resume') session.paused = true;
    if (activation === 'platform') session.suspensions.add('platform');
    if (activation !== 'retry') {
      runInNewContext('frame(600)', sandbox);
      assert.deepEqual(applied, [], 'inactive time must not move the bike');
    }
    const activate = activation === 'select' ? 'transition(() => session.selectLevel(0))'
      : activation === 'platform' ? "session.suspensions.delete('platform'); suspensionChanged()"
      : `action('${activation}')`;
    runInNewContext(activate, sandbox);
    // A queued draw timestamp may precede the event that reactivated the simulation.
    runInNewContext('frame(996)', sandbox);
    input.keyDown('ArrowRight', false, 1012);
    input.keyUp('ArrowRight', 1018);
    runInNewContext('frame(1034)', sandbox);
    assert.deepEqual(applied, [1, 0], activation);
  }
});
