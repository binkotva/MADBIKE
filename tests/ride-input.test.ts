import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { InputState } from '../src/input-state.ts';
import { bindRideInput } from '../src/ride-input.ts';

// Minimal bubbling DOM boundary; native WebKit gesture behavior is a device check.
class Control {
  dataset: { input: string };
  captured = new Set<number>();
  failCapture = false;
  constructor(direction: string) { this.dataset = { input: direction }; }
  closest() { return this; }
  hasPointerCapture(id: number) { return this.captured.has(id); }
  setPointerCapture(id: number) {
    if (this.failCapture) throw new DOMException('Pointer is no longer active', 'NotFoundError');
    this.captured.add(id);
  }
}
class Surface {
  handlers = new Map<string, Array<(event: Event) => void>>();
  addEventListener(type: string, handler: (event: Event) => void) {
    const list = this.handlers.get(type) ?? [];
    list.push(handler);
    this.handlers.set(type, list);
  }
  send(type: string, target: unknown, pointerId = 1) {
    const event = new Event(type, { cancelable: true });
    Object.defineProperties(event, { target: { value: target }, pointerId: { value: pointerId } });
    for (const handler of this.handlers.get(type) ?? []) handler(event);
    return event;
  }
}
function fixture(t: TestContext) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'Element');
  Object.defineProperty(globalThis, 'Element', { value: Control, configurable: true });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'Element', original);
    else Reflect.deleteProperty(globalThis, 'Element');
  });
  const root = new Surface();
  const events = new Surface();
  const input = new InputState();
  let enabled = true;
  bindRideInput(root as unknown as HTMLElement, events as unknown as Window, input, () => enabled, () => {});
  return { root, events, input, suspend: () => { enabled = false; input.clear(); } };
}

test('capture rejection does not drop a second held direction or throw', t => {
  const { root, events, input } = fixture(t);
  const gas = new Control('up');
  const lean = new Control('left');
  lean.failCapture = true;
  root.send('pointerdown', gas, 1);
  assert.doesNotThrow(() => root.send('pointerdown', lean, 2));
  assert.deepEqual(input.sample(), { throttle: 1, lean: -1 });
  events.send('pointerup', lean, 2);
  assert.deepEqual(input.sample(), { throttle: 1, lean: 0 });
  events.send('pointerup', gas, 1);
  assert.deepEqual(input.sample(), { throttle: 0, lean: 0 });
});

test('both press/release orders, cancellation and capture loss preserve the other finger', t => {
  const { root, events, input } = fixture(t);
  for (const direction of ['left', 'right']) {
    for (const gasFirst of [true, false]) {
      for (const releaseGasFirst of [true, false]) {
        for (const ending of ['pointerup', 'pointercancel', 'lostpointercapture']) {
          const gas = new Control('up');
          const lean = new Control(direction);
          const contacts = [[gas, 1], [lean, 2]] as const;
          for (const [target, id] of gasFirst ? contacts : [...contacts].reverse()) root.send('pointerdown', target, id);
          const value = direction === 'left' ? -1 : 1;
          assert.deepEqual(input.sample(), { throttle: 1, lean: value });
          const end = (control: Control, id: number) => {
            control.captured.delete(id);
            (ending === 'lostpointercapture' ? root : events).send(ending, control, id);
          };
          if (releaseGasFirst) end(gas, 1); else end(lean, 2);
          assert.deepEqual(input.sample(), { throttle: releaseGasFirst ? 0 : 1, lean: releaseGasFirst ? value : 0 });
          if (releaseGasFirst) end(lean, 2); else end(gas, 1);
          assert.deepEqual(input.sample(), { throttle: 0, lean: 0 });
        }
      }
    }
  }
});

test('implicit capture transfer, suspended input and late release preserve reset boundaries', t => {
  const { root, events, input, suspend } = fixture(t);
  const gas = new Control('up');
  root.send('pointerdown', gas, 1);
  root.send('lostpointercapture', gas, 1);
  assert.equal(input.sample().throttle, 1);
  input.keyDown('ArrowRight');
  suspend();
  root.send('pointerdown', gas, 2);
  events.send('pointerup', gas, 1);
  assert.deepEqual(input.sample(), { throttle: 0, lean: 0 });
});

test('native touch selection, callout and dragging are suppressed only on ride buttons', t => {
  const { root } = fixture(t);
  const gas = new Control('up');
  for (const type of ['touchstart', 'contextmenu', 'selectstart', 'dragstart']) {
    assert.equal(root.send(type, gas).defaultPrevented, true, type);
    assert.equal(root.send(type, {}).defaultPrevented, false, type + ' outside controls');
  }
});
