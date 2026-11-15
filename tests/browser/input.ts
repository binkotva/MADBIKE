import '../../src/style.css';
import { InputState } from '../../src/input-state.ts';
import { bindRideInput } from '../../src/ride-input.ts';
import { drivingInputs, rideButton } from '../../src/controls.ts';

const root = document.querySelector<HTMLElement>('.touch-controls')!;
const input = new InputState();
const axes = document.querySelector<HTMLOutputElement>('#axes')!;
const trace = document.querySelector<HTMLElement>('#trace')!;
const result = document.querySelector<HTMLElement>('#result')!;
const events: string[] = [];
function paint(): void {
  axes.textContent = JSON.stringify(input.sample());
  for (const button of root.querySelectorAll<HTMLButtonElement>('[data-input]')) {
    const direction = button.dataset.input!;
    button.dataset.active = String(input.pressed(`Arrow${direction[0].toUpperCase()}${direction.slice(1)}`));
  }
}
for (const group of root.querySelectorAll<HTMLElement>('[data-input-group]')) {
  const offset = group.dataset.inputGroup === 'lean' ? 0 : 2;
  group.innerHTML = drivingInputs.slice(offset, offset + 2).map(rideButton).join('');
}
bindRideInput(root, window, input, () => true, paint);
for (const type of ['pointerdown', 'pointerup', 'pointercancel', 'gotpointercapture', 'lostpointercapture']) {
  window.addEventListener(type, event => {
    if (!(event instanceof PointerEvent) || !event.isTrusted) return;
    const target = event.target instanceof Element ? event.target : null;
    events.push(`${type} id=${event.pointerId} kind=${event.pointerType} trusted=${event.isTrusted} target=${target?.tagName} capture=${target?.hasPointerCapture(event.pointerId)} axes=${JSON.stringify(input.sample())}`);
    trace.textContent = events.slice(-12).join('\n');
  });
}
window.addEventListener('keydown', event => { input.keyDown(event.code); paint(); });
window.addEventListener('keyup', event => { input.keyUp(event.code); paint(); });
window.addEventListener('blur', () => { input.clear(); paint(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { input.clear(); paint(); } });
document.querySelector('#clear')!.addEventListener('click', () => { input.clear(); paint(); });
paint();

// Synthetic cases model capture explicitly; untrusted events cannot create native capture.
const sandbox = document.createElement('section');
sandbox.hidden = true;
sandbox.innerHTML = drivingInputs.map(rideButton).join('');
document.body.append(sandbox);
const syntheticInput = new InputState();
let enabled = true;
const captured = new Map<number, Element>();
for (const button of sandbox.querySelectorAll<HTMLButtonElement>('button')) {
  button.setPointerCapture = id => { captured.set(id, button); };
  button.hasPointerCapture = id => captured.get(id) === button;
}
bindRideInput(sandbox, window, syntheticInput, () => enabled, () => {});
function button(direction: string): HTMLButtonElement {
  const element = sandbox.querySelector<HTMLButtonElement>(`[data-input="${direction}"]`);
  if (!element) throw new Error(`Missing ${direction}`);
  return element;
}
function send(target: EventTarget, type: string, id: number): void {
  target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: id, pointerType: 'touch', buttons: type === 'pointerdown' ? 1 : 0 }));
}
function expect(throttle: number, lean: number): void {
  const actual = syntheticInput.sample();
  if (actual.throttle !== throttle || actual.lean !== lean) {
    throw new Error(`Expected ${throttle}/${lean}; received ${actual.throttle}/${actual.lean}`);
  }
}
document.querySelector('#run')!.addEventListener('click', () => {
  const outcomes: string[] = [];
  function check(name: string, run: () => void): void {
    syntheticInput.clear(); captured.clear(); enabled = true;
    try { run(); outcomes.push(`PASS ${name}`); }
    catch (error) { outcomes.push(`FAIL ${name}: ${String(error)}`); }
  }
  for (const direction of ['left', 'right']) {
    const lean = direction === 'left' ? -1 : 1;
    for (const gasFirst of [true, false]) {
      for (const gasReleasedFirst of [true, false]) {
        for (const end of ['pointerup', 'pointercancel']) {
          check(`${direction} gasFirst=${gasFirst} releaseGasFirst=${gasReleasedFirst} ${end}`, () => {
            const down = gasFirst ? [[button('up'), 1], [button(direction), 2]] as const : [[button(direction), 2], [button('up'), 1]] as const;
            for (const [target, id] of down) send(target, 'pointerdown', id);
            expect(1, lean);
            send(window, end, gasReleasedFirst ? 1 : 2);
            expect(gasReleasedFirst ? 0 : 1, gasReleasedFirst ? lean : 0);
            send(window, end, gasReleasedFirst ? 2 : 1);
            expect(0, 0);
          });
        }
      }
    }
  }
  check('two contacts on gas survive until last release', () => {
    send(button('up'), 'pointerdown', 1); send(button('up'), 'pointerdown', 2);
    send(window, 'pointercancel', 1); expect(1, 0); send(window, 'pointerup', 2); expect(0, 0);
  });
  check('capture transfer from artwork preserves both held actions', () => {
    send(button('up'), 'pointerdown', 1);
    const artwork = button('right').querySelector('span')!;
    send(artwork, 'pointerdown', 2);
    send(artwork, 'lostpointercapture', 2);
    expect(1, 1);
  });
  check('genuine capture loss ends only that contact', () => {
    send(button('up'), 'pointerdown', 1); send(button('left'), 'pointerdown', 2);
    captured.delete(2); send(button('left'), 'lostpointercapture', 2); expect(1, 0);
  });
  check('reset ignores late releases and preserves a new contact', () => {
    send(button('up'), 'pointerdown', 1); send(button('left'), 'pointerdown', 2);
    syntheticInput.clear(); expect(0, 0); send(button('right'), 'pointerdown', 3);
    send(window, 'pointerup', 1); send(window, 'pointercancel', 2); expect(0, 1);
  });
  check('suspended gameplay ignores new contact', () => {
    enabled = false; send(button('up'), 'pointerdown', 1); expect(0, 0);
  });
  check('keyboard and pointer have independent lifetimes', () => {
    syntheticInput.keyDown('ArrowUp'); send(button('up'), 'pointerdown', 1);
    send(window, 'pointerup', 1); expect(1, 0); syntheticInput.keyUp('ArrowUp'); expect(0, 0);
  });
  const failures = outcomes.filter(outcome => outcome.startsWith('FAIL')).length;
  result.textContent = `Synthetic DOM events; modeled capture; not physical iPhone verification.\n${outcomes.length - failures} PASS / ${failures} FAIL\n${outcomes.join('\n')}`;
  syntheticInput.clear(); captured.clear();
});
