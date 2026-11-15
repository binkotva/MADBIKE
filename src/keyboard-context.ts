import { isDrivingKey } from './control-layout.ts';
import type { Session } from './session.ts';
import type { InputState } from './input-state.ts';

export type KeyboardSignals = {
  maxTouchPoints: number | undefined;
  fine: boolean;
  hover: boolean;
  coarse: boolean;
};
export type DrivingEvent = Pick<KeyboardEvent,
  'code' | 'repeat' | 'isComposing' | 'defaultPrevented' | 'ctrlKey' | 'altKey' | 'metaKey' | 'isTrusted'>;

export function desktopKeyboard(signals: KeyboardSignals): boolean {
  return signals.maxTouchPoints === 0 && signals.fine && signals.hover && !signals.coarse;
}

export function eligibleDrivingEvent(event: DrivingEvent, uiOwned: boolean): boolean {
  return isDrivingKey(event.code) && event.isTrusted && !event.repeat && !event.isComposing
    && !event.defaultPrevented && !event.ctrlKey && !event.altKey && !event.metaKey && !uiOwned;
}

/** Availability is sticky for this opening, not an exclusive input device mode. */
export class KeyboardContext {
  enabled: boolean;

  constructor(enabled: boolean) {
    this.enabled = enabled;
  }

  promote(event: DrivingEvent, uiOwned: boolean, session: Session, input: InputState): boolean {
    if (this.enabled || !session.simulating || !eligibleDrivingEvent(event, uiOwned)) return false;
    this.enabled = true;
    session.paused = true;
    input.clear();
    input.blockKey(event.code);
    return true;
  }
}
