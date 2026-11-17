import { t } from './i18n.ts';
import { physicalKeyHint } from './physical-key.ts';
import { keyForAction, parseControlLayout, type ControlLayout } from './control-layout.ts';
import type { ControlPreferences } from './control-preferences.ts';

const choices: readonly ControlLayout[] = ['classic', 'alternative'];
const actions = [
  ['ArrowUp', 'controls.gas'], ['ArrowDown', 'controls.brake'],
  ['ArrowLeft', 'controls.back'], ['ArrowRight', 'controls.forward'],
] as const;

export class ControlDialog {
  private readonly root = document.createElement('section');
  private readonly game: HTMLElement;
  private readonly preferences: ControlPreferences;
  private readonly apply: (layout: ControlLayout) => void;
  private readonly hostOwnsEscape: boolean;
  private returned: () => void = () => {};
  private draft: ControlLayout | null = null;
  private firstChoice = true;
  private previousInert = false;
  private viewKey = '';

  constructor(game: HTMLElement, preferences: ControlPreferences, apply: (layout: ControlLayout) => void, hostOwnsEscape = false) {
    this.game = game;
    this.preferences = preferences;
    this.apply = apply;
    this.hostOwnsEscape = hostOwnsEscape;
    this.root.className = 'control-dialog';
    this.root.hidden = true;
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-labelledby', 'controls-title');
    document.body.append(this.root);
    this.root.addEventListener('click', event => {
      if (!(event.target instanceof Element)) return;
      const button = event.target.closest<HTMLButtonElement>('button');
      if (!button || button.disabled) return;
      const layout = parseControlLayout(button.dataset.layout);
      if (layout) {
        this.draft = layout;
        this.update();
        button.focus({ preventScroll: true });
      } else if (button.dataset.controlsAction === 'back') {
        this.close();
      } else if (button.dataset.controlsAction === 'apply' && this.draft) {
        this.apply(this.draft);
        if (this.firstChoice) this.close();
        else this.update(); // Keep Apply and its focus alive; no caller navigation.
      }
    });
    this.root.addEventListener('keydown', event => this.keydown(event));
  }

  get open(): boolean { return !this.root.hidden; }

  show(firstChoice: boolean, returned: () => void): void {
    if (this.open) return;
    this.firstChoice = firstChoice;
    this.draft = firstChoice ? null : this.preferences.active;
    this.returned = returned;
    this.previousInert = this.game.inert;
    this.game.inert = true;
    this.root.dataset.mode = firstChoice ? 'choose' : 'settings';
    this.root.innerHTML = `<div class="controls-surface">
      <h2 id="controls-title" tabindex="-1">${t(firstChoice ? 'layout.choose' : 'layout.title')}</h2>
      ${firstChoice ? '' : '<p class="controls-active" aria-live="polite"><span class="active-name"></span><span class="draft-summary"></span></p>'}
      <div class="layout-options" role="radiogroup" aria-labelledby="controls-title">${choices.map(layout =>
        `<button class="layout-option" type="button" role="radio" data-layout="${layout}" aria-checked="false" tabindex="-1">
        <span class="layout-name"><span class="layout-radio" aria-hidden="true"></span>${t(`layout.${layout}`)}</span>
        ${actions.map(([action, label]) => `<span class="layout-row">${physicalKeyHint(keyForAction(action, layout))}<span>${t(label)}</span></span>`).join('')}
        </button>`).join('')}</div>
      ${firstChoice ? `<p class="controls-location">${t('layout.location')}</p>` : ''}
      <p class="controls-touch">${t('layout.touch')}</p>
      ${firstChoice ? '' : '<p class="controls-status" role="status"></p>'}
      <p class="controls-warning" role="status" hidden></p>
      <div class="controls-actions">${firstChoice ? '' : `<button data-controls-action="back">${t('action.back')}</button>`}
      <button data-controls-action="apply">${t(firstChoice ? 'layout.confirm' : 'layout.apply')}</button></div>
    </div>`;
    this.root.hidden = false;
    this.viewKey = '';
    this.update();
    this.root.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
  }

  update(): void {
    if (!this.open) return;
    const key = `${this.firstChoice}:${this.draft}:${this.preferences.active}:${this.preferences.warning}`;
    if (key === this.viewKey) return;
    this.viewKey = key;
    const unapplied = this.draft !== this.preferences.active;
    this.root.dataset.draft = String(!this.firstChoice && unapplied);
    this.root.dataset.warning = String(this.preferences.warning && !!this.preferences.active);
    for (const option of this.root.querySelectorAll<HTMLButtonElement>('[data-layout]')) {
      option.setAttribute('aria-checked', String(option.dataset.layout === this.draft));
      option.tabIndex = option.dataset.layout === (this.draft ?? 'classic') ? 0 : -1;
    }
    const apply = this.root.querySelector<HTMLButtonElement>('[data-controls-action="apply"]');
    if (apply) apply.disabled = !this.draft;
    const active = this.root.querySelector('.active-name');
    if (active && this.preferences.active) active.textContent = t('layout.active', {
      name: t(`layout.${this.preferences.active}`),
    });
    const status = this.root.querySelector('.controls-status');
    if (status) status.textContent = t(unapplied ? 'layout.draft' : 'layout.session');
    const summary = this.root.querySelector('.draft-summary');
    if (summary) summary.textContent = unapplied ? ` · ${t('layout.draft_short')}` : '';
    const warning = this.root.querySelector<HTMLElement>('.controls-warning');
    if (warning) {
      warning.hidden = !this.preferences.warning || !this.preferences.active;
      warning.textContent = warning.hidden ? '' : t('layout.warning');
    }
  }

  private close(): void {
    this.root.hidden = true;
    this.game.inert = this.previousInert;
    this.draft = null;
    this.returned();
  }

  private keydown(event: KeyboardEvent): void {
    if (this.hostOwnsEscape && (event.code === 'Escape' || event.key === 'Escape')) return;
    // Other dialog keys must not reach gameplay shortcuts.
    event.stopPropagation();
    if (event.code === 'Escape') {
      event.preventDefault();
      if (!this.firstChoice && !event.repeat) this.close();
      return;
    }
    const target = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('[data-layout]') : null;
    if (target && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) {
      event.preventDefault();
      if (event.repeat || event.isComposing || event.altKey || event.metaKey || event.ctrlKey) return;
      this.draft = target.dataset.layout === 'classic' ? 'alternative' : 'classic';
      this.update();
      this.root.querySelector<HTMLElement>(`[data-layout="${this.draft}"]`)?.focus({ preventScroll: true });
    } else if ((event.code === 'Enter' || event.code === 'Space') && event.repeat) {
      event.preventDefault();
    } else if (event.code === 'Tab') {
      const nodes = [...this.root.querySelectorAll<HTMLElement>('button:not(:disabled):not([tabindex="-1"])')];
      const index = nodes.indexOf(document.activeElement as HTMLElement);
      const destination = event.shiftKey ? (index <= 0 ? nodes.at(-1) : nodes[index - 1]) : nodes[(index + 1) % nodes.length];
      event.preventDefault();
      destination?.focus({ preventScroll: true });
    }
  }
}
