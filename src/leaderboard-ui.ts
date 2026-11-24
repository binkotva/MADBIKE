import type { CampaignRanking } from './leaderboard.ts';
import { locale, t } from './i18n.ts';
import { courseName } from './course-names.ts';
import { formatTime } from './session.ts';
import { loadDecorativeCity } from './campaign-art.ts';
import { icon } from './controls.ts';
import { logo } from './ui.ts';
import './leaderboard.css';

export type RankingView = 'ranking' | 'personal';

export function showRanking(menu: HTMLElement, ranking: CampaignRanking, initialTrack: number): void {
  const ru = locale === 'ru';
  const node = document.createElement('section');
  node.className = 'campaign-ranking';
  node.innerHTML = `<div class="rank-scene" aria-hidden="true"></div><div class="rank-wrap">
    <header class="rank-mast">${logo('rank-brand')}
      <button class="control utility rank-back" data-action="rank-back">${icon('left')}<span>${t('action.back')}</span></button></header>
    <div class="rank-heading"><h2 class="rank-title" id="menu-title" tabindex="-1">${t('tracks.world')}</h2>
      <button class="rank-tracks" data-action="rank-tracks">${t('tracks.personal')}</button></div>
    <section class="rank-wall">
      <h3 class="rank-context"></h3>
        <div class="rank-columns"><span>${ru ? 'Место / Гонщик' : 'Place / Rider'}</span><span>${ru ? 'Время' : 'Time'}</span></div>
        <div class="rank-scroll"><div class="rank-state" role="status"></div><ol class="rank-rows"></ol></div>
        <footer class="rank-foot"><button class="rank-refresh" aria-label="${ru ? 'Обновить топ-10' : 'Refresh top 10'}">${icon('retry')}<span>${ru ? 'Обновить' : 'Refresh'}</span></button>
          <div class="rank-course-actions"><button class="control secondary rank-ride" data-level="${initialTrack - 1}"><span>${ru ? 'На старт' : 'Ride'}</span></button>
          <button class="control primary rank-next" data-level="${initialTrack}" ${initialTrack === 100 ? 'hidden' : ''}><span>${ru ? 'Дальше' : 'Next'}</span>${icon('right')}</button></div></footer>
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
  find('.rank-context').textContent = (ru ? 'Трасса ' : 'Track ') + String(initialTrack).padStart(2, '0') + ' · ' + courseName(initialTrack, locale);
  let request = 0;
  const load = async (retryPending = false) => {
    const version = ++request;
    const id = initialTrack;
    list.replaceChildren();
    list.setAttribute('aria-busy', 'true');
    refresh.disabled = true;
    status.hidden = false;
    status.textContent = ru ? 'Загрузка результатов…' : 'Loading results…';
    try {
      const rows = await ranking.rows(id, { retryPending });
      if (version !== request || !node.isConnected) return;
      const submission = ranking.submissionState(id);
      status.hidden = rows.length > 0 && submission !== 'pending';
      status.textContent = submission === 'pending'
        ? (ru ? 'Твой результат ещё не отправлен. Нажми «Обновить», чтобы повторить отправку.' : 'Your result has not been sent yet. Select Refresh to retry sending it.')
        : rows.length ? '' : submission === 'confirmed'
          ? (ru ? 'Твой результат подтверждён. Таблица ещё обновляется — попробуй обновить её.' : 'Your result is confirmed. The table is still updating — try refreshing it.')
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
      status.textContent = ru ? 'Не удалось загрузить результаты трассы. Попробуй обновить таблицу.' : 'Could not load the times for this track. Refresh to try again.';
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
