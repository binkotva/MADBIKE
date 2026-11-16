export type ControlLayout = 'classic' | 'alternative';
export type ArrowKey = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight';
export type DrivingKey = ArrowKey | 'KeyW' | 'KeyS' | 'KeyA' | 'KeyD';
export const CONTROL_LAYOUT_KEY = 'gravity:controls:layout:v1';
const arrowKeys: readonly ArrowKey[] = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
export const DRIVING_KEYS: readonly DrivingKey[] = [...arrowKeys, 'KeyW', 'KeyS', 'KeyA', 'KeyD'];
const directions: Record<DrivingKey, ArrowKey> = {
  ArrowUp: 'ArrowUp', ArrowDown: 'ArrowDown', ArrowLeft: 'ArrowLeft', ArrowRight: 'ArrowRight',
  KeyW: 'ArrowUp', KeyS: 'ArrowDown', KeyA: 'ArrowLeft', KeyD: 'ArrowRight',
};

export function parseControlLayout(value: unknown): ControlLayout | null {
  return value === 'classic' || value === 'alternative' ? value : null;
}

export function isDrivingKey(code: string): code is DrivingKey {
  return DRIVING_KEYS.some(key => key === code);
}

/** Values are the existing semantic touch tokens, not remapped touch contacts. */
const alternative: Record<ArrowKey, ArrowKey> = {
  ArrowRight: 'ArrowUp',
  ArrowLeft: 'ArrowDown',
  ArrowDown: 'ArrowLeft',
  ArrowUp: 'ArrowRight',
};

export function keyboardAction(code: DrivingKey, layout: ControlLayout): ArrowKey {
  const direction = directions[code];
  return layout === 'classic' ? direction : alternative[direction];
}

export function keyForAction(action: ArrowKey, layout: ControlLayout): ArrowKey {
  return arrowKeys.find(key => keyboardAction(key, layout) === action)!;
}

const glyphs: Record<ArrowKey, string> = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' };

export function keyAlias(key: ArrowKey): string {
  return DRIVING_KEYS.find(code => code.startsWith('Key') && directions[code] === key)!.slice(3);
}

export function layoutHintValues(layout: ControlLayout, language: 'ru' | 'en'): Record<string, string> {
  const pair = (action: ArrowKey) => {
    const key = keyForAction(action, layout);
    return `${glyphs[key]} ${language === 'ru' ? 'или' : 'or'} ${keyAlias(key)}`;
  };
  return {
    gas: pair('ArrowUp'),
    brake: pair('ArrowDown'),
    back: pair('ArrowLeft'),
    forward: pair('ArrowRight'),
  };
}
