import type { CampaignRanking } from './leaderboard.ts';
import { locale, t } from './i18n.ts';
import { courseName } from './course-names.ts';
import { formatTime } from './session.ts';
import { loadDecorativeCity } from './campaign-art.ts';
import { icon } from './controls.ts';
import './leaderboard.css';

export type RankingView = 'ranking';

export function showRanking(menu: HTMLElement, ranking: CampaignRanking, initialTrack: number, personalBest?: number, returnToFinish = false): void {
  const ru = locale === 'ru';
  const node = document.createElement('section');
  node.className = 'campaign-ranking';
  node.innerHTML = `<div class="rank-scene" aria-hidden="true"></div><div class="rank-wrap">
    <nav class="rank-navigation"><button class="rank-tracks" data-action="${returnToFinish ? 'rank-back' : 'rank-tracks'}">${icon('left')}<span>${returnToFinish ? (ru ? 'Результат заезда' : 'Race result') : (ru ? 'Все трассы' : 'All tracks')}</span></button></nav>
    <h2 class="rank-title" id="menu-title" tabindex="-1"><select id="ranking-course" aria-label="${ru ? 'Сменить трассу' : 'Change track'}"></select></h2>
    <div class="rank-start"><p class="rank-personal"><span>${ru ? 'Личный рекорд' : 'Personal best'}</span><time>${personalBest === undefined ? '—' : formatTime(personalBest)}</time></p>
      <button class="control primary rank-ride" data-level="${initialTrack - 1}"><span>${ru ? 'На старт' : 'Ride'} · ${String(initialTrack).padStart(2, '0')}</span>${icon('right')}</button></div>
    <section class="rank-wall" aria-labelledby="rank-table-title">
      <div class="rank-table-heading"><h3 id="rank-table-title">${t('tracks.world')}</h3><span>${ru ? 'Подтверждённые заезды' : 'Confirmed races'}</span></div>
      <div class="rank-columns"><span>${ru ? 'Место / Гонщик' : 'Place / Rider'}</span><span>${ru ? 'Время' : 'Time'}</span></div>
      <div class="rank-scroll"><div class="rank-state" role="status"></div><ol class="rank-rows"></ol></div>
      <button class="rank-refresh" hidden>${icon('retry')}<span>${ru ? 'Повторить' : 'Retry'}</span></button>
    </section>
  </div>`;
  menu.replaceChildren(node);
  const find = <T extends HTMLElement>(selector: string) => node.querySelector<T>(selector)!;
  const scene = find('.rank-scene');
  void loadDecorativeCity().then(city => {
    if (city) scene.style.backgroundImage = `url("${city.road.src}"), url("${city.background.src}")`;
  });

  const status = find('.rank-state');
  const list = find('.rank-rows');
  const refresh = find<HTMLButtonElement>('.rank-refresh');
  const picker = find<HTMLSelectElement>('#ranking-course');
  for (let track = 1; track <= 100; track++) {
    const option = document.createElement('option');
    option.value = String(track);
    option.textContent = (ru ? 'Трасса ' : 'Track ') + String(track).padStart(2, '0') + ' · ' + courseName(track, locale);
    option.selected = track === initialTrack;
    picker.append(option);
  }
  find('.rank-ride').setAttribute('aria-label', (ru ? 'На старт · Трасса ' : 'Ride · Track ') + initialTrack + ' · ' + courseName(initialTrack, locale));
  let request = 0;
  const load = async (retryPending = false) => {
    const version = ++request;
    const id = initialTrack;
    list.replaceChildren();
    list.setAttribute('aria-busy', 'true');
    refresh.disabled = true;
    refresh.hidden = true;
    status.hidden = false;
    status.textContent = ru ? 'Загрузка результатов…' : 'Loading results…';
    try {
      const rows = await ranking.rows(id, { retryPending });
      if (version !== request || !node.isConnected) return;
      const submission = ranking.submissionState(id);
      refresh.hidden = submission !== 'pending' && !(submission === 'confirmed' && rows.length === 0);
      status.hidden = rows.length > 0 && submission !== 'pending';
      status.textContent = submission === 'pending'
        ? (ru ? 'Твой результат ещё не отправлен. Нажми «Повторить», чтобы повторить отправку.' : 'Your result has not been sent yet. Select Retry to retry sending it.')
        : rows.length ? '' : submission === 'confirmed'
          ? (ru ? 'Твой результат подтверждён. Таблица ещё обновляется — повтори загрузку.' : 'Your result is confirmed. The table is still updating — retry loading it.')
          : (ru ? 'Пока нет результатов. Финишируй на этой трассе — одного заезда достаточно.' : 'No times yet. Finish this track — one completed run is enough.');
      rows.forEach((row, index) => {
        const line = document.createElement('li');
        line.className = row.own ? 'rank-line rank-own' : 'rank-line';
        line.innerHTML = `<span class="rank-position">${String(index + 1).padStart(2, '0')}</span><b class="rank-row-name"></b>
          ${row.own ? `<small>${ru ? 'Ты' : 'You'}</small>` : ''}<time>${formatTime(row.time)}</time>`;
        line.querySelector('b')!.textContent = row.nickname ?? '';
        list.append(line);
      });
    } catch {
      if (version !== request || !node.isConnected) return;
      refresh.hidden = false;
      status.textContent = ru ? 'Не удалось загрузить результаты трассы. Повтори загрузку.' : 'Could not load the times for this track. Select Retry to try again.';
    } finally {
      if (version === request) {
        refresh.disabled = false;
        list.setAttribute('aria-busy', 'false');
      }
    }
  };
  refresh.onclick = () => void load(true);
  void load();
  find('#menu-title').focus({ preventScroll: true });
}
