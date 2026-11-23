import type { CampaignRanking } from './leaderboard.ts';
import { normalizeNickname } from './leaderboard-name.ts';
import type { Records } from './records.ts';
import { locale, t } from './i18n.ts';
import { courseName } from './course-names.ts';
import { formatTime } from './session.ts';
import './leaderboard.css';

const paths = {
  rider: 'M3 12V9l3-5h8l4 4v4l-5 4H7z M11 7h6l-2 4h-5z',
  ranking: 'M6 3h8v4c0 4-2 6-4 6s-4-2-4-6z M6 5H2v3l4 2 M14 5h4v3l-4 2 M10 13v3 M6 17h8',
  arrow: 'M3 10h13 M11 4l6 6-6 6',
  back: 'M17 10H4 M9 4l-6 6 6 6',
  clock: 'M8 2h4 M10 3v2 M10 6a6 6 0 1 0 .01 0 M10 8v4l3 1',
  edit: 'M3 17l1-5L14 2l4 4L8 16z M12 5l3 3',
  refresh: 'M16 8a6 6 0 1 0 0 6 M16 3v5h-5',
} as const;

function hubIcon(name: keyof typeof paths): string {
  return `<svg class="hub-icon" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="${paths[name]}" /></svg>`;
}

export type RankingView = 'ranking' | 'personal' | 'nickname';

export function showRanking(menu: HTMLElement, ranking: CampaignRanking, records: Records, view: RankingView): void {
  const ru = locale === 'ru';
  const personal = records.campaignBest();
  const node = document.createElement('section');
  node.className = 'campaign-ranking';
  node.dataset.view = view;
  node.innerHTML = `<div class="rank-wrap">
    <header class="rank-mast"><div class="hub-wordmark">MAD BIKE</div>
      <button class="rank-secondary" data-action="rank-back">${hubIcon('back')}${t('action.back')}</button></header>
    <h2 class="rank-title" id="menu-title" tabindex="-1">${ru ? 'Рейтинг' : 'Leaderboard'}</h2>
    <div class="rank-grid"><aside class="rank-pass">
      <div class="rank-pass-top">${hubIcon('rider')}<span>${ru ? 'Карточка гонщика' : 'Rider licence'}</span></div>
      <div class="rank-profile"><small>${ru ? 'Публичный ник' : 'Public nickname'}</small>
        <div class="rank-name"><b></b><button class="rank-edit" type="button" aria-expanded="false" aria-label="${ru ? 'Изменить ник' : 'Edit nickname'}" disabled>${hubIcon('edit')}</button></div>
        <form class="rank-form" hidden><label for="rank-nickname">${ru ? 'Новый ник' : 'New nickname'}</label>
          <input id="rank-nickname" name="nickname" type="text" maxlength="36" autocapitalize="off" autocomplete="off" spellcheck="false" aria-describedby="rank-name-note" />
          <div><button type="submit">${ru ? 'Сохранить' : 'Save'}</button><button type="button" class="rank-cancel">${ru ? 'Отмена' : 'Cancel'}</button></div></form>
        <p class="rank-name-note" id="rank-name-note" role="status"></p>
      </div>
      <div class="rank-split"><small>${ru ? 'Сумма лучших времён' : 'Sum of personal bests'}</small><output>${personal.count ? formatTime(personal.total) : '—'}</output></div>
      <div class="rank-mileage"><b>${ru ? 'Трассы' : 'Tracks'}</b><span>${personal.count} / 100</span>
        <progress max="100" value="${personal.count}" aria-label="${ru ? 'Трассы с рекордом' : 'Tracks with records'}"></progress>
        <small class="rank-verified"></small></div>
    </aside>
    <section class="rank-wall"><div class="rank-tabs" role="group" aria-label="${ru ? 'Таблица результатов' : 'Results table'}">
      <button class="rank-world-tab" aria-pressed="true">${hubIcon('ranking')}${ru ? 'Мировой топ-10' : 'World top 10'}</button>
      <button class="rank-personal-tab" aria-pressed="false">${hubIcon('clock')}${ru ? 'Мои трассы' : 'My tracks'}</button></div>
      <div class="rank-world">
        <div class="rank-columns"><span>${ru ? 'Место / Гонщик' : 'Place / Rider'}</span><span>${ru ? 'Время' : 'Time'}</span></div>
        <div class="rank-state" role="status"></div><ol class="rank-rows"></ol>
        <div class="rank-foot"><p>${ru ? 'Место определяет сумма лучших времён на всех 100 трассах.' : 'The fastest total across all 100 tracks wins.'}</p>
          <button class="rank-refresh" aria-label="${ru ? 'Обновить рейтинг' : 'Refresh ranking'}">${hubIcon('refresh')}</button></div>
      </div>
      <div class="rank-personal" hidden><div class="rank-columns"><span>${ru ? 'Трасса' : 'Track'}</span><span>${ru ? 'Рекорд' : 'Best'}</span></div><ol class="rank-times"></ol></div>
    </section></div>
  </div>`;
  menu.replaceChildren(node);
  const find = <T extends HTMLElement>(selector: string) => node.querySelector<T>(selector)!;
  const verified = find('.rank-verified');
  const update = () => {
    verified.textContent = (ru ? 'Проверено для рейтинга' : 'Verified for ranking') + ' · ' + ranking.verified + ' / 100'
      + (ranking.temporaryProofs ? (ru ? ' · Есть повторы в очереди в этой вкладке.' : ' · Replays queued in this tab.') : '');
  };
  update();
  const status = find('.rank-state');
  const list = find('ol.rank-rows');
  const refresh = find<HTMLButtonElement>('.rank-refresh');
  const name = find('.rank-name b');
  const edit = find<HTMLButtonElement>('.rank-edit');
  const form = find<HTMLFormElement>('.rank-form');
  const input = find<HTMLInputElement>('#rank-nickname');
  const note = find('.rank-name-note');
  const unavailable = ru ? 'Недоступно' : 'Unavailable';
  name.textContent = '…';
  void ranking.nickname().then(value => {
    name.textContent = value ?? unavailable;
    edit.disabled = !value;
    if (value && view === 'nickname' && node.isConnected) setEditing(true);
  }).catch(() => { name.textContent = unavailable; });
  const setEditing = (open: boolean) => {
    form.hidden = !open;
    edit.setAttribute('aria-expanded', String(open));
    if (open) {
      input.value = name.textContent ?? '';
      note.textContent = ru ? '2–18 знаков: буквы, цифры, пробел, дефис или _.' : '2–18 characters: letters, digits, spaces, hyphens or _.';
      input.focus(); input.select();
    } else { note.textContent = ''; edit.focus(); }
  };
  edit.onclick = () => setEditing(form.hidden);
  find('.rank-cancel').onclick = () => setEditing(false);
  form.onkeydown = event => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setEditing(false); }
  };
  form.onsubmit = async event => {
    event.preventDefault();
    if (input.disabled) return;
    const value = normalizeNickname(input.value);
    if (!value) {
      note.textContent = ru ? 'Введите ник из 2–18 букв, цифр, пробелов, дефисов или _.' : 'Use 2–18 letters, digits, spaces, hyphens or _.';
      input.focus(); return;
    }
    const controls = [...form.querySelectorAll('button,input'), edit] as (HTMLButtonElement | HTMLInputElement)[];
    controls.forEach(control => { control.disabled = true; });
    note.textContent = ru ? 'Сохранение…' : 'Saving…';
    try {
      await ranking.rename(value);
      name.textContent = value;
      const own = list.querySelector('.rank-own .rank-row-name');
      if (own) own.textContent = value;
      controls.forEach(control => { control.disabled = false; });
      setEditing(false);
      note.textContent = ru ? 'Ник сохранён.' : 'Nickname saved.';
    } catch {
      note.textContent = ru ? 'Не удалось сохранить ник. Попробуйте ещё раз.' : 'Could not save the name. Try again.';
    } finally { controls.forEach(control => { control.disabled = false; }); }
  };
  const load = async () => {
    refresh.disabled = true; status.hidden = false; status.textContent = ru ? 'Загрузка результатов…' : 'Loading results…';
    try {
      const rows = await ranking.rows();
      list.replaceChildren();
      status.hidden = rows.length > 0;
      status.textContent = rows.length ? '' : (ru ? 'Пока никто не финишировал на всех 100 трассах.' : 'No rider has finished all 100 tracks yet.');
      rows.forEach((row, index) => {
        const line = document.createElement('li');
        line.className = row.own ? 'rank-line rank-own' : 'rank-line';
        line.innerHTML = `<span class="rank-position">${String(index + 1).padStart(2,'0')}</span><b class="rank-row-name"></b>
          ${row.own ? `<small>${ru ? 'Вы' : 'You'}</small>` : ''}<time>${formatTime(row.total)}</time>`;
        line.querySelector('b')!.textContent = row.nickname ?? '';
        list.append(line);
      });
    } catch {
      status.textContent = ru ? 'Не удалось загрузить рейтинг. Попробуйте обновить таблицу.' : 'Ranking unavailable. Refresh to try again.';
    } finally { refresh.disabled = false; update(); }
  };
  refresh.onclick = () => void load();
  void load();

  const times = find('.rank-times');
  for (let id = 1; id <= 100; id++) {
    const best = records.get(id);
    if (best === undefined) continue;
    const line = document.createElement('li');
    line.innerHTML = `<button class="rank-track" data-level="${id - 1}"><span class="rank-position">${String(id).padStart(2,'0')}</span>
      <b class="rank-row-name"></b><time>${formatTime(best)}</time>${hubIcon('arrow')}</button>`;
    line.querySelector('b')!.textContent = courseName(id, locale);
    times.append(line);
  }
  if (!times.children.length) {
    const empty = document.createElement('li');
    empty.className = 'rank-state';
    empty.textContent = ru ? 'Завершите трассу, чтобы увидеть свой первый рекорд.' : 'Finish a track to set your first personal best.';
    times.append(empty);
  }
  const world = find('.rank-world');
  const local = find('.rank-personal');
  const worldTab = find<HTMLButtonElement>('.rank-world-tab');
  const localTab = find<HTMLButtonElement>('.rank-personal-tab');
  const choose = (personalTab: boolean) => {
    world.hidden = personalTab; local.hidden = !personalTab;
    worldTab.setAttribute('aria-pressed', String(!personalTab)); localTab.setAttribute('aria-pressed', String(personalTab));
  };
  choose(view === 'personal');
  worldTab.onclick = () => choose(false);
  localTab.onclick = () => choose(true);
  find('#menu-title').focus({preventScroll:true});
}
