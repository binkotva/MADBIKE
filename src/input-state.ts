import type { Controls } from './physics.ts';
import { isDrivingKey, keyboardAction, type ControlLayout } from './control-layout.ts';

/** Each physical contact owns its action until that contact ends. */
export class InputState {
  private keys = new Set<string>();
  private contacts = new Map<number, string>();
  private blockedKeys = new Set<string>();
  private blockedContacts = new Set<number>();
  private layout: ControlLayout = 'classic';

  setLayout(layout: ControlLayout): void {
    this.clear();
    this.layout = layout;
  }

  blockKey(code: string): void {
    this.keys.delete(code);
    this.blockedKeys.add(code);
  }

  keyDown(code: string, repeat = false): void {
    if (!isDrivingKey(code) || this.blockedKeys.has(code) || (repeat && !this.keys.has(code))) return;
    this.keys.add(code);
  }

  keyUp(code: string): void {
    this.keys.delete(code);
    this.blockedKeys.delete(code);
  }

  pointerDown(id: number, code: string): void {
    if (!this.blockedContacts.has(id)) this.contacts.set(id, code);
  }

  pointerEnd(id: number): void {
    this.contacts.delete(id);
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

  clear(): void {
    for (const code of this.keys) this.blockedKeys.add(code);
    for (const id of this.contacts.keys()) this.blockedContacts.add(id);
    this.keys.clear();
    this.contacts.clear();
  }
}
