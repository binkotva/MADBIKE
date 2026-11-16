import { t } from './i18n.ts';
import { physicalKeyHint } from './physical-key.ts';
import { keyForAction, type ControlLayout, type ArrowKey } from './control-layout.ts';

export function logo(className = ''): string {
  return `<div class="brand ${className}" aria-label="Mad Bike">MAD BIKE</div>`;
}

export function button(label: string, action: string, primary = false): string {
  const role = primary ? 'primary' : ['levels', 'riders', 'close-riders'].includes(action) ? 'utility' : 'secondary';
  return `<button class="control ${role}" data-action="${action}"><span>${label}</span></button>`;
}

export function tutorialMarkup(layout: ControlLayout = 'classic'): string {
  const key = (action: ArrowKey) => physicalKeyHint(keyForAction(action, layout));
  const rows = [
    `<div class="tutorial-keys">${key('ArrowUp')}</div><span>${t('controls.gas')}</span>`,
    `<div class="tutorial-keys">${key('ArrowDown')}</div><span>${t('controls.brake')}</span>`,
    `<div class="tutorial-keys">${key('ArrowLeft')}${key('ArrowRight')}</div><span>${t('controls.lean_group')}</span>`,
  ];
  return `<h2 id="panel-title">${t('tutorial.title')}</h2><div class="tutorial-keyboard">${rows.map(row => `<div class="tutorial-row">${row}</div>`).join('')}</div>
    <div class="tutorial-touch"><p>${t('tutorial.touch_intro')}</p><p>${t('tutorial.brake')}</p></div>
    <div class="panel-actions">${button(t('tutorial.start'), 'begin', true)}</div>`;
}

/** The owner-approved decorative surface uses the equipped rider renderer. */
export function riderIllustration(className: string): string {
  return `<canvas class="${className}" data-decorative-rider width="1022" height="630" aria-hidden="true"></canvas>`;
}
