import { t } from './i18n.ts';
import { logo, recordsWarning } from './ui.ts';
import { icon } from './controls.ts';
import { lockedArt, type CampaignArt } from './campaign-art.ts';
import { LOOKS, isLookId, type LookId, type Records } from './records.ts';
import type { Art } from './art.ts';
import { LoadingRider, startRiderScene } from './loading-rider.ts';

export class RiderMenu {
  private readonly root: HTMLElement;
  private readonly records: Records;
  private readonly art: CampaignArt;
  private readonly equip: (art: Art) => void;
  private preview: LookId = 0;
  private animation: LoadingRider | undefined;

  constructor(root: HTMLElement, records: Records, art: CampaignArt, equip: (art: Art) => void) {
    this.root = root;
    this.records = records;
    this.art = art;
    this.equip = equip;
    root.addEventListener('click', event => {
      if (!(event.target instanceof Element)) return;
      const button = event.target.closest<HTMLButtonElement>('[data-look]');
      if (!button) return;
      const id = Number(button.dataset.look);
      if (!isLookId(id)) return;
      this.preview = id;
      const rider = art.riders.get(id);
      if (rider && records.choose(id)) this.equip(rider);
      this.render();
    });
  }

  show(): void {
    this.preview = this.records.selected;
    this.root.hidden = false;
    this.render();
    this.root.querySelector<HTMLElement>('#rider-title')?.focus();
  }

  hide(): void {
    this.animation?.stop();
    this.animation = undefined;
    this.root.hidden = true;
  }

  private render(): void {
    this.animation?.stop();
    this.animation = undefined;
    const look = LOOKS.find(item => item.id === this.preview);
    const art = this.art.riders.get(this.preview);
    if (!look || !art) return;
    const unlocked = this.records.unlocked(look.id);
    const rows = LOOKS.map(item => {
      const chosen = item.id === this.records.selected;
      const available = this.records.unlocked(item.id);
      const tag = chosen ? 'div' : 'button';
      const state = chosen ? t('looks.selected') : available ? t('looks.select') : t('looks.lock_short', { threshold: item.id });
      const stateIcon = chosen ? icon('check') : available ? icon('retry') : `${icon('lock')}<span>${item.id}</span>`;
      return `<${tag} class="rider-option ${chosen ? 'chosen' : ''} ${available ? '' : 'locked'} ${item.id === this.preview ? 'previewed' : ''}"
        data-look-id="${item.id}" ${chosen ? 'aria-current="true" tabindex="-1"' : `data-look="${item.id}"`}>
        <span class="rider-option-name">${t(`look.${item.id}`)}${this.records.isUnseen(item.id) ? ' •' : ''}</span>
        <span class="sr-only">${state}</span><span class="rider-option-state" aria-hidden="true">${stateIcon}</span></${tag}>`;
    }).join('');
    this.root.innerHTML = `${logo('rider-brand')}<p class="tagline">${t('brand.tagline')}</p><div class="rider-heading"><h2 id="rider-title" tabindex="-1">${t('looks.title')}</h2>
      <button class="control utility back" data-action="close-riders" aria-label="${t('action.back')}">${icon('left')}</button></div>
      <div class="rider-content"><div class="rider-preview"><canvas id="rider-preview" width="1200" height="740" aria-label="${t('a11y.look_preview', { lookName: t(`look.${look.id}`), lookState: unlocked ? t('looks.selected') : t('looks.lock_short', { threshold: look.id }) })}"></canvas>
      <div class="rider-selection"><p>${unlocked ? t('looks.selection', { lookName: t(`look.${look.id}`) }) : t('looks.lock_detail', { threshold: look.id })}</p></div></div>
      <div class="rider-options"><p class="rider-progress">${t('tracks.progress', { completed: this.records.completed })}</p>
      ${recordsWarning(this.records.persistent)}<div class="rider-list">${rows}</div></div></div>`;
    const canvas = this.root.querySelector<HTMLCanvasElement>('#rider-preview');
    if (canvas) {
      this.animation = startRiderScene(this.root, canvas, unlocked ? art : lockedArt(art));
      // Clear only the reward actually presented, never every reward on menu entry.
      if (unlocked) this.records.markSeen(look.id);
    }
    const warning = this.root.querySelector<HTMLElement>('.records-retention');
    if (warning) warning.hidden = this.records.persistent;
    this.root.querySelector<HTMLElement>(`[data-look-id="${this.preview}"]`)?.focus({ preventScroll: true });
  }
}
