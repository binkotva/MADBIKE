import { locale, t } from './i18n.ts';

/** Attribution stays inside the game even when a host forbids popup windows. */
export class MusicCredits {
  private readonly dialog = document.createElement('dialog');
  private readonly content = document.createElement('div');
  private readonly status = document.createElement('p');
  private readonly hostGame: HTMLElement | null;
  private previousInert: boolean | undefined;
  private loaded = false;
  private loading = false;
  private onClose: (() => void) | undefined;

  constructor(hostOwnsEscape = false) {
    this.hostGame = hostOwnsEscape ? document.querySelector<HTMLElement>('.game') : null;
    if (hostOwnsEscape && !this.hostGame) throw new Error('Missing game surface');
    this.dialog.className = 'credits-dialog';
    this.dialog.setAttribute('aria-labelledby', 'credits-title');
    if (this.hostGame) {
      this.dialog.setAttribute('closedby', 'none');
      this.dialog.setAttribute('aria-modal', 'true');
    }
    const header = document.createElement('header');
    const title = document.createElement('h2');
    title.id = 'credits-title';
    title.textContent = t('credits.title');
    const back = this.makeButton(t('action.back'), () => this.dialog.close());
    back.className = 'credits-back';
    header.append(title, back);
    this.status.setAttribute('role', 'status');
    this.content.className = 'credits-content';
    const body = document.createElement('div');
    body.className = 'credits-body';
    body.tabIndex = 0;
    body.append(this.status, this.content);
    this.dialog.append(header, body);
    this.dialog.addEventListener('keydown', event => {
      if (this.hostGame && (event.code === 'Escape' || event.key === 'Escape')) return;
      event.stopPropagation();
      if (this.hostGame && event.code === 'Tab') {
        const nodes = [...this.dialog.querySelectorAll<HTMLElement>(
          'button:not(:disabled), a[href], input:not(:disabled), [tabindex="0"]')];
        const index = nodes.indexOf(document.activeElement as HTMLElement);
        const destination = event.shiftKey ? (index <= 0 ? nodes.at(-1) : nodes[index - 1]) : nodes[(index + 1) % nodes.length];
        event.preventDefault();
        destination?.focus({ preventScroll: true });
      }
    });
    this.dialog.addEventListener('close', () => {
      this.restoreGame();
      this.onClose?.();
      this.onClose = undefined;
    });
    document.body.append(this.dialog);
  }

  get open(): boolean {
    return this.dialog.open;
  }

  show(onClose: () => void): void {
    if (this.open || (this.hostGame && this.onClose)) return;
    this.onClose = onClose;
    if (this.hostGame) {
      this.previousInert = this.hostGame.inert;
      this.hostGame.inert = true;
      try {
        // Non-modal show also avoids native Escape closing on engines without closedby.
        // The existing full-screen surface, inert background and Tab loop own modality.
        this.dialog.show();
      } catch (error) {
        this.restoreGame();
        this.onClose = undefined;
        throw error;
      }
    } else this.dialog.showModal();
    if (!this.loaded && !this.loading) void this.load();
  }

  private restoreGame(): void {
    if (this.hostGame && this.previousInert !== undefined) {
      this.hostGame.inert = this.previousInert;
      this.previousInert = undefined;
    }
  }

  private makeButton(label: string, action: () => void): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'control';
    button.textContent = label;
    button.addEventListener('click', action);
    return button;
  }

  private async load(): Promise<void> {
    this.loading = true;
    this.status.hidden = false;
    this.status.textContent = t('credits.loading');
    if (this.content.contains(document.activeElement)) {
      this.dialog.querySelector<HTMLButtonElement>('header button')?.focus();
    }
    this.content.replaceChildren();
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}music-credits.html`);
      if (!response.ok) throw new Error(`Credits HTTP ${response.status}`);
      const parsed = new DOMParser().parseFromString(await response.text(), 'text/html');
      const main = parsed.querySelector('main');
      if (!main?.querySelector('article')) throw new Error('Missing credits content');
      main.querySelector('h1')?.remove();
      main.querySelector('a[href="./"]')?.closest('p')?.remove();
      // This is the same authored attribution file shipped with every build.
      this.content.append(...Array.from(main.children));
      for (const link of this.content.querySelectorAll<HTMLAnchorElement>('a[href]')) {
        this.prepareLink(link);
      }
      this.localizeContent();
      this.loaded = true;
      this.status.hidden = true;
    } catch {
      this.status.textContent = t('credits.load_failed');
      this.content.replaceChildren(this.makeButton(t('credits.retry'), () => {
        if (!this.loading) void this.load();
      }));
    } finally {
      this.loading = false;
    }
  }

  private localizeContent(): void {
    const intro = this.content.querySelector(':scope > p');
    const provider = intro?.querySelector('a');
    if (intro && provider) {
      intro.replaceChildren(t('credits.intro_before'), provider, t('credits.intro_after'));
      const hint = document.createElement('p');
      hint.textContent = t('credits.link_hint');
      intro.after(hint);
    }
    for (const article of this.content.querySelectorAll('article')) {
      const links = article.querySelector('p');
      for (const node of links?.childNodes ?? []) {
        if (node.nodeType === Node.TEXT_NODE) node.textContent = '';
      }
      for (const link of article.querySelectorAll('a')) {
        if (link.textContent === 'Artist / Автор') link.textContent = t('credits.artist');
        if (link.textContent === 'Source / Источник') link.textContent = t('credits.source');
      }
      const changes = article.querySelector('p:last-child');
      // Translate only the known authored note; preserve any future custom notes.
      const original = 'Transcoded from MP3 to AAC-LC at 128000 bit/s with Apple afconvert. No trimming or normalization. Runtime volume and 300 ms location fade-out.';
      if (locale === 'ru' && changes?.textContent === original) {
        changes.textContent = t('credits.modifications');
      }
    }
  }

  private prepareLink(link: HTMLAnchorElement): void {
    const url = link.getAttribute('href') ?? '';
    if (!url.startsWith('https://')) {
      link.removeAttribute('href');
      return;
    }
    link.removeAttribute('target');
    link.addEventListener('click', event => {
      event.preventDefault();
      this.revealAddress(link, url);
    });
    link.addEventListener('auxclick', event => event.preventDefault());
  }

  private revealAddress(link: HTMLAnchorElement, url: string): void {
    this.content.querySelector('.source-url')?.remove();
    const row = document.createElement('div');
    row.className = 'source-url';
    const address = document.createElement('input');
    address.type = 'text';
    address.readOnly = true;
    address.value = url;
    address.setAttribute('aria-label', t('credits.address'));
    const status = document.createElement('span');
    status.setAttribute('role', 'status');
    const copy = this.makeButton(t('credits.copy'), () => {
      void this.copyAddress(address, status);
    });
    copy.className = 'credits-copy';
    row.append(address, copy, status);
    link.closest('p')?.after(row);
    address.focus();
    address.select();
  }

  private async copyAddress(address: HTMLInputElement, status: HTMLElement): Promise<void> {
    try {
      await navigator.clipboard.writeText(address.value);
      status.textContent = t('credits.copied');
    } catch {
      // Clipboard permission can also be denied by the embedding platform.
      status.textContent = t('credits.select_copy');
      if (this.open && address.isConnected) {
        address.focus();
        address.select();
      }
    }
  }
}
