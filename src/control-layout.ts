export type ControlLayout = 'classic' | 'alternative';
export type DrivingKey = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight';
export const CONTROL_LAYOUT_KEY = 'gravity:controls:layout:v1';
export const DRIVING_KEYS: readonly DrivingKey[] = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

export function parseControlLayout(value: unknown): ControlLayout | null {
  return value === 'classic' || value === 'alternative' ? value : null;
}

export function isDrivingKey(code: string): code is DrivingKey {
  return DRIVING_KEYS.some(key => key === code);
}

/** Values are the existing semantic touch tokens, not remapped touch contacts. */
const alternative: Record<DrivingKey, DrivingKey> = {
  ArrowRight: 'ArrowUp',
  ArrowLeft: 'ArrowDown',
  ArrowDown: 'ArrowLeft',
  ArrowUp: 'ArrowRight',
};

export function keyboardAction(code: DrivingKey, layout: ControlLayout): DrivingKey {
  return layout === 'classic' ? code : alternative[code];
}

export function keyForAction(action: DrivingKey, layout: ControlLayout): DrivingKey {
  return DRIVING_KEYS.find(key => keyboardAction(key, layout) === action)!;
}

const glyphs: Record<DrivingKey, string> = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' };

export function layoutHintValues(layout: ControlLayout): Record<string, string> {
  return {
    gas: glyphs[keyForAction('ArrowUp', layout)],
    brake: glyphs[keyForAction('ArrowDown', layout)],
    back: glyphs[keyForAction('ArrowLeft', layout)],
    forward: glyphs[keyForAction('ArrowRight', layout)],
  };
}
