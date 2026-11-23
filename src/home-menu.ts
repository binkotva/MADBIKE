import { drawRiderPreview } from './campaign-art.ts';
import type { RigArt } from './art.ts';
import { locale, t } from './i18n.ts';
import type { Records } from './records.ts';
import { formatTime } from './session.ts';
import './home-menu.css';

const paths = {
  tracks: 'M2 12h4l2-6h4l2-3h5 M15 3h4v4 M3 16h15',
  rider: 'M3 12V9l3-5h8l4 4v4l-5 4H7z M11 7h6l-2 4h-5z',
  ranking: 'M6 3h8v4c0 4-2 6-4 6s-4-2-4-6z M6 5H2v3l4 2 M14 5h4v3l-4 2 M10 13v3 M6 17h8',
  arrow: 'M3 10h13 M11 4l6 6-6 6',
  back: 'M17 10H4 M9 4l-6 6 6 6',
  keys: 'M2 5h16v11H2z M5 8h1m2 0h1m2 0h1m2 0h1 M5 12h2m2 0h6',
  clock: 'M8 2h4 M10 3v2 M10 6a6 6 0 1 0 .01 0 M10 8v4l3 1',
  flag: 'M4 18V3h6l2 2h5v7h-6l-2-2H4',
  edit: 'M3 17l1-5L14 2l4 4L8 16z M12 5l3 3',
  refresh: 'M16 8a6 6 0 1 0 0 6 M16 3v5h-5',
  weight: 'M3 5h14 M6 9h11 M9 13h8 M12 17h5',
  music: 'M8 14V4l8-2v10 M4 14h4v3H4z M12 12h4v3h-4z',
} as const;

export function hubIcon(name: keyof typeof paths): string {
  return `<svg class="hub-icon" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="${paths[name]}" /></svg>`;
}

export function showHome(menu: HTMLElement, records: Records, options: {
  nextId: number; nextName: string; canResume: boolean; keyboard: boolean; riderArt?: RigArt;
  lastFinish?: {id: number; time: number};
}): void {
  const ru = locale === 'ru';
  const { nextId, nextName, canResume, keyboard, lastFinish } = options;
  const two = (value: number) => String(value).padStart(2, '0');
  const nav = (key: 'tracks' | 'rider' | 'ranking', action: string, title: string, detail: string) =>
    `<button class="hub-nav" data-action="${action}"><span class="hub-sign">${hubIcon(key)}</span>
      <span class="hub-destination"><strong>${title}</strong><small>${detail}</small></span><span class="hub-go" aria-hidden="true">›</span></button>`;
  const home = document.createElement('section');
  home.className = 'paddock-home';
  const personal = records.campaignBest();
  const names = ['forest', 'canyon', 'alpine', 'coast', 'quarry', 'volcanic', 'autumn', 'dusk', 'glacier', 'dawn'];
  const scene = names[Math.min(9, Math.floor((nextId - 1) / 10))] ?? 'forest';
  home.style.setProperty('--hub-scene', `url("./art/pixel-v6/environments/${scene}-background.png")`);
  home.innerHTML = `<div class="hub-wrap">
    <header class="hub-mast"><div class="hub-wordmark"><i aria-hidden="true"></i>MAD BIKE</div><h2 id="menu-title" tabindex="-1">${ru ? 'Главное меню' : 'Main menu'}</h2></header>
    <div class="hub-grid">
      <article class="hub-poster">
        <div class="hub-landscape">
          <div class="hub-raceplate"><small>${ru ? 'ТРАССА' : 'TRACK'}</small><strong>${two(nextId)}</strong></div>
          <canvas class="hub-bike" width="340" height="240" aria-hidden="true"></canvas>
          <div class="hub-trestle" aria-hidden="true"></div>
        </div>
        <div class="hub-launch"><small>${canResume ? (ru ? 'Заезд на паузе' : 'Paused ride') : (ru ? 'Следующий старт' : 'Next start')}</small>
          <h3 class="hub-track-name"></h3>
          <button class="hub-start" data-action="home-continue">${canResume ? t('action.resume') : (ru ? 'На старт' : 'Race')}${hubIcon('arrow')}</button></div>
      </article>
      <div class="hub-dock">
        <div class="hub-summary"><span>${hubIcon(lastFinish ? 'flag' : 'clock')}${lastFinish ? (ru ? 'Финиш' : 'Finish') + ' · ' + two(lastFinish.id) : (ru ? 'Личное время' : 'Personal time')}</span>
          <strong>${lastFinish ? formatTime(lastFinish.time) : personal.count ? formatTime(personal.total) : '—'}</strong></div>
        <nav class="hub-navlist" aria-label="${ru ? 'Разделы игры' : 'Game sections'}">
          ${nav('tracks','home-tracks',ru ? 'Трассы' : 'Tracks', ru ? `Пройдено ${records.completed} из 100` : `${records.completed} of 100 cleared`)}
          ${nav('rider','riders',ru ? 'Гонщик' : 'Rider',ru ? 'Выбрать экипировку' : 'Choose your gear')}
          ${nav('ranking','ranking',ru ? 'Рейтинг' : 'Leaderboard',ru ? 'Личные рекорды и топ-10' : 'Personal bests & world top 10')}
        </nav>
      </div>
    </div>
    <footer class="hub-footer"><div>
      ${keyboard ? `<button data-action="keyboard">${hubIcon('keys')}${ru ? 'Управление' : 'Controls'}</button>` : ''}
      <button data-action="credits">${hubIcon('music')}${t('music.credits')}</button></div>
      <p role="status" data-progress-retention ${records.persistent ? 'hidden' : ''}>${t('tracks.storage_warning')}</p>
    </footer>
  </div>`;
  home.querySelector('.hub-track-name')!.textContent = nextName;
  menu.replaceChildren(home);
  if (options.riderArt) drawRiderPreview(home.querySelector('canvas')!, options.riderArt);
}
