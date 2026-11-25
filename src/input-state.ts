import { NEUTRAL, type Controls } from './physics.ts';
import { isDrivingKey, keyboardAction, type ControlLayout } from './control-layout.ts';

/** Each physical contact owns its action until that contact ends. */
export class InputState {
  private keys = new Set<string>();
  private contacts = new Map<number, string>();
  private blockedKeys = new Set<string>();
  private blockedContacts = new Set<number>();
  private layout: ControlLayout = 'classic';
  private changes: { timeMs: number; controls: Controls }[] = [];
  private simulated: Controls = NEUTRAL;

  setLayout(layout: ControlLayout): void {
    this.clear();
    this.layout = layout;
  }

  blockKey(code: string): void {
    if (this.keys.delete(code)) this.record(performance.now());
    this.blockedKeys.add(code);
  }

  keyDown(code: string, repeat = false, timeMs = performance.now()): void {
    if (!isDrivingKey(code) || this.blockedKeys.has(code) || (repeat && !this.keys.has(code))) return;
    this.keys.add(code);
    this.record(timeMs);
  }

  keyUp(code: string, timeMs = performance.now()): void {
    if (this.keys.delete(code)) this.record(timeMs);
    this.blockedKeys.delete(code);
  }

  pointerDown(id: number, code: string, timeMs = performance.now()): void {
    if (this.blockedContacts.has(id)) return;
    this.contacts.set(id, code);
    this.record(timeMs);
  }

  pointerEnd(id: number, timeMs = performance.now()): void {
    if (this.contacts.delete(id)) this.record(timeMs);
    this.blockedContacts.delete(id);
  }

  keyPressed(code: string): boolean {
    return this.keys.has(code);
  }

  pressed(code: string): boolean {
    for (const key of this.keys) {
      if (isDrivingKey(key) && keyboardAction(key, this.layout) === code) return true;
    }
    return [...this.contacts.values()].includes(code);
  }

  sample(): Controls {
    return {
      throttle: Number(this.pressed('ArrowUp')) - Number(this.pressed('ArrowDown')),
      lean: Number(this.pressed('ArrowRight')) - Number(this.pressed('ArrowLeft')),
    };
  }

  // DOM events arrive between draws. Each fixed step consumes only the changes due by its clock.
  sampleAt(timeMs: number): Controls {
    while (this.changes.length && this.changes[0].timeMs <= timeMs) {
      this.simulated = this.changes[0].controls;
      this.changes.shift();
    }
    return this.simulated;
  }

  private record(timeMs: number): void {
    const controls = this.sample();
    const latest = this.changes.at(-1);
    const previous = latest?.controls ?? this.simulated;
    if (controls.throttle === previous.throttle && controls.lean === previous.lean) return;
    // Preserve delivery order if events from different devices have overlapping timestamps.
    this.changes.push({ timeMs: Math.max(timeMs, latest?.timeMs ?? timeMs), controls });
  }

  clear(): void {
    for (const code of this.keys) this.blockedKeys.add(code);
    for (const id of this.contacts.keys()) this.blockedContacts.add(id);
    this.keys.clear();
    this.contacts.clear();
    this.changes.length = 0;
    this.simulated = NEUTRAL;
  }
}
