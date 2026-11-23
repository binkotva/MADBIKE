import { t } from './i18n.ts';
import arrowLeft from '../public/art/pixel-v6/ui/icon-left.png?inline';
import arrowRight from '../public/art/pixel-v6/ui/icon-right.png?inline';

export function icon(name: string, cls = '') {
  if (['left', 'right', 'lock', 'check'].includes(name)) {
    const source = name === 'left' ? arrowLeft : name === 'right' ? arrowRight : `${import.meta.env.BASE_URL}art/pixel-v6/ui/icon-${name}.png`;
    return `<img class="icon pixel-icon ${cls}" src="${source}" alt="" aria-hidden="true">`;
  }
  const arrows: Record<string, number> = { up: 0, right: 90, down: 180, left: 270 };
  const path = name in arrows ? `<path transform="rotate(${arrows[name]} 12 12)" d="M12 20V4M5 11l7-7 7 7"/>` : ({
    music: '<path d="M9 18V6l11-2v12M9 9l11-2"/><ellipse cx="6" cy="18" rx="3" ry="2"/><ellipse cx="17" cy="16" rx="3" ry="2"/>',
    pause: '<path d="M8 5v14M16 5v14"/>',
    check: '<path d="M5 12l4 4L19 6"/>',
    lock: '<rect x="6" y="10" width="12" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/>',
    retry: '<path d="M4 10a8 8 0 1 1 1 7M4 4v6h6"/>'
  } as Record<string, string>)[name];
  return `<svg class="icon ${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${path}</svg>`;
}
export const drivingInputs = [
  { key: 'left', name: 'controls.back', art: 'grip-left' },
  { key: 'right', name: 'controls.forward', art: 'grip-right' },
  { key: 'down', name: 'controls.brake', art: 'pedal-brake' },
  { key: 'up', name: 'controls.gas', art: 'pedal-gas' },
] as const;

export function rideButton(input: typeof drivingInputs[number]): string {
  return `<button class="ride-control ${input.art}" data-input="${input.key}" aria-label="${t(input.name)}" aria-pressed="false"><span class="mechanical-art" aria-hidden="true"></span></button>`;
}
