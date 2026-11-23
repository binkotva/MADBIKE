import { t } from './i18n.ts';
import { physicalKeyHint } from './physical-key.ts';
import { keyForAction, type ControlLayout } from './control-layout.ts';

export function logo(className = ''): string {
  return `<div class="brand ${className}" aria-label="Mad Bike">MAD BIKE</div>`;
}

export function button(label: string, action: string, primary = false): string {
  const role = primary ? 'primary' : ['levels', 'ranking', 'personal', 'riders', 'close-riders'].includes(action) ? 'utility' : 'secondary';
  return `<button class="control ${role}" data-action="${action}"><span>${label}</span></button>`;
}

/** Session progress and equip success do not imply durable retention. */
export function recordsWarning(persistent: boolean): string {
  return `<p class="records-retention" role="status" ${persistent ? 'hidden' : ''}>${t('records.storage_warning')}</p>`;
}

export function tutorialMarkup(layout: ControlLayout = 'classic'): string {
  const actions = [
    ['ArrowUp', 'controls.gas'], ['ArrowDown', 'controls.brake'],
    ['ArrowLeft', 'controls.back'], ['ArrowRight', 'controls.forward'],
  ] as const;
  const rows = actions.map(([action, label]) => `<div class="tutorial-row"><span class="tutorial-action">${t(label)}</span><div class="tutorial-keys">${physicalKeyHint(keyForAction(action, layout), 'tutorial')}</div></div>`);
  return `<h2 id="panel-title">${t('tutorial.title')}</h2><p class="tutorial-layout">${t(`layout.${layout}`)}</p><div class="tutorial-keyboard">${rows.join('')}</div>
    <div class="tutorial-touch"><p>${t('tutorial.touch_intro')}</p><p>${t('tutorial.brake')}</p></div>
    <div class="panel-actions">${button(t('tutorial.start'), 'begin', true)}</div>`;
}

/** The owner-approved decorative surface uses the equipped rider renderer. */
export function riderIllustration(className: string): string {
  return `<canvas class="${className}" data-decorative-rider width="1022" height="630" aria-hidden="true"></canvas>`;
}
