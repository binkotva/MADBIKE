import type { CampaignRanking } from './leaderboard.ts';
import { normalizeNickname } from './leaderboard-name.ts';
import { locale } from './i18n.ts';

const pencil = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M10 2h2v2h2v2h-2V4h-2zm-1 2 3 3-7 7H2v-3z"/></svg>';

export function riderNameplate(): string {
  const ru = locale === 'ru';
  return `<button class="rider-nameplate" type="button" aria-haspopup="dialog" disabled>
    <span><small>${ru ? 'Имя гонщика' : 'Rider name'}</small><b class="rider-name">…</b></span>${pencil}</button>`;
}

/** Both screens edit the same public identity, from the nameplate itself. */
export function bindRiderName(root: HTMLElement, ranking: CampaignRanking, onSaved?: (name: string) => void): void {
  const ru = locale === 'ru';
  const editLabel = ru ? 'Изменить ник гонщика' : 'Edit rider name';
  const button = root.querySelector<HTMLButtonElement>('.rider-nameplate')!;
  const name = button.querySelector<HTMLElement>('.rider-name')!;
  let currentName: string | undefined;
  const showName = (value: string) => {
    currentName = value;
    name.textContent = value;
    button.title = editLabel;
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-label', editLabel + ' · ' + value);
  };
  const loadName = async () => {
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    try {
      const value = await ranking.nickname();
      if (!button.isConnected) return;
      if (value) showName(value);
      else name.textContent = ru ? 'Гость · повторить' : 'Guest · retry';
    } catch {
      name.textContent = ru ? 'Имя недоступно · повторить' : 'Name unavailable · retry';
    } finally {
      button.disabled = false;
      button.setAttribute('aria-busy', 'false');
      if (!currentName) {
        button.removeAttribute('aria-haspopup');
        button.setAttribute('aria-label', ru ? 'Повторить загрузку имени гонщика' : 'Retry loading rider name');
      }
    }
  };
  void loadName();

  button.onclick = () => {
    if (!currentName) { void loadName(); return; }
    const dialog = document.createElement('dialog');
    dialog.className = 'rider-name-dialog';
    dialog.setAttribute('aria-labelledby', 'rider-name-title');
    dialog.innerHTML = `<form class="rank-form"><label id="rider-name-title" for="rank-nickname">${ru ? 'Имя гонщика' : 'Rider name'}</label>
      <input id="rank-nickname" name="nickname" type="text" maxlength="36" autocomplete="off" autocapitalize="off" spellcheck="false" aria-describedby="rank-name-help rank-name-note">
      <small id="rank-name-help">${ru ? 'Это имя увидят другие гонщики. 2–18 знаков: буквы, цифры, пробел, дефис или _.' : 'Other riders see this name. 2–18 characters: letters, numbers, spaces, hyphens or _.'}</small>
      <p id="rank-name-note" role="status"></p><div>
      <button type="submit">${ru ? 'Сохранить' : 'Save'}</button><button class="rank-cancel" type="button">${ru ? 'Отмена' : 'Cancel'}</button></div></form>`;
    root.append(dialog);
    const form = dialog.querySelector('form')!;
    const input = form.querySelector('input')!;
    const status = form.querySelector('[role="status"]')!;
    const submit = form.querySelector<HTMLButtonElement>('[type="submit"]')!;
    const cancel = form.querySelector<HTMLButtonElement>('.rank-cancel')!;
    const close = () => dialog.close();
    dialog.onclose = () => {
      dialog.remove();
      if (button.isConnected) button.focus({ preventScroll: true });
    };
    dialog.oncancel = event => { if (submit.disabled) event.preventDefault(); };
    // Preserve native dialog Escape/Tab handling without also navigating the game.
    dialog.onkeydown = event => event.stopPropagation();
    cancel.onclick = close;
    input.value = currentName;
    form.onsubmit = async event => {
      event.preventDefault();
      if (submit.disabled) return;
      const value = normalizeNickname(input.value);
      if (!value) {
        input.setAttribute('aria-invalid', 'true');
        status.textContent = ru ? 'Проверь длину и символы имени.' : 'Check the name length and characters.';
        input.focus();
        return;
      }
      if (value === name.textContent) { close(); return; }
      input.removeAttribute('aria-invalid');
      input.readOnly = true;
      submit.disabled = cancel.disabled = true;
      status.textContent = ru ? 'Сохраняем…' : 'Saving…';
      try {
        await ranking.rename(value);
        showName(value);
        onSaved?.(value);
        close();
      } catch {
        status.textContent = ru ? 'Имя не сохранено. Проверь соединение и попробуй ещё раз.' : 'Name not saved. Check your connection and try again.';
        input.focus();
      } finally {
        input.readOnly = false;
        submit.disabled = cancel.disabled = false;
      }
    };
    dialog.showModal();
    input.focus();
    input.select();
  };
}
