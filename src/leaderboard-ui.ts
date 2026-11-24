import type { Records } from './records.ts';
import type { CampaignRanking } from './leaderboard.ts';
import { locale, t } from './i18n.ts';
import { courseName } from './course-names.ts';
import { formatTime } from './session.ts';
import { loadDecorativeCity } from './campaign-art.ts';
import { icon } from './controls.ts';
import './leaderboard.css';

export type RankingView = 'ranking' | 'personal';

export function showRanking(menu: HTMLElement, ranking: CampaignRanking, initialTrack: number, records: Pick<Records, 'get'>, view: RankingView, returnToFinish = false): void {
  const ru = locale === 'ru';
  const node = document.createElement('section');
  node.className = 'campaign-ranking';
  const personal = view === 'personal';
  const recordsTitle = t('tracks.personal');
  const personalTitle = ru ? 'Личные рекорды' : 'Personal bests';
  const timeLabel = ru ? 'Время' : 'Time';
  node.innerHTML = `<div class="rank-scene" aria-hidden="true"></div><div class="rank-wrap">
    <header class="rank-header"><h2 id="menu-title" tabindex="-1">${recordsTitle}</h2>
      <button class="rank-tracks" data-action="rank-back">${icon('left')}<span>${returnToFinish ? (ru ? 'Результат заезда' : 'Race result') : (ru ? 'Трассы' : 'Tracks')}</span></button></header>
    <div class="rank-tabs" role="radiogroup" aria-label="${recordsTitle}">
      <label><input type="radio" name="records-view" value="ranking" ${personal ? '' : 'checked'}><span>${t('tracks.world')}</span></label>
      <label><input type="radio" name="records-view" value="personal" ${personal ? 'checked' : ''}><span>${personalTitle}</span></label>
    </div>
    ${personal ? '' : `<div class="rank-tools">
      <div class="rank-picker"><select id="ranking-course" aria-label="${ru ? 'Выбор трассы для топ-10' : 'Track for Top 10'}"></select></div>
      <button class="rank-ride" data-level="${initialTrack - 1}">${ru ? 'На старт' : 'Ride'} ${icon('right')}</button></div>`}
    <section class="rank-wall" aria-label="${personal ? personalTitle : t('tracks.world')}">
      <div class="rank-columns"><span>${personal ? t('tracks.column') : (ru ? 'Место / Гонщик' : 'Place / Rider')}</span><span>${timeLabel}</span></div>
      <div class="rank-scroll"><div class="rank-state" role="status"></div><ol class="rank-rows"></ol></div>
      ${personal ? '' : `<button class="rank-refresh" hidden>${icon('retry')}<span>${ru ? 'Повторить' : 'Retry'}</span></button>`}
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
  if (personal) {
    for (let track = 1; track <= 100; track++) {
      const best = records.get(track);
      if (best === undefined) continue;
      const line = document.createElement('li');
      line.className = 'rank-line';
      line.innerHTML = `<span class="rank-position">${String(track).padStart(2, '0')}</span><b class="rank-row-name"></b><time>${formatTime(best)}</time>`;
      line.querySelector('b')!.textContent = courseName(track, locale);
      list.append(line);
    }
    status.hidden = list.childElementCount > 0;
    if (!status.hidden) status.textContent = ru
      ? 'Здесь появится твоё лучшее время на каждой пройденной трассе.'
      : 'Finish a track to see your personal best here.';
    return;
  }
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
        line.querySelector('b')!.textContent = row.nickname ?? (ru ? 'Гонщик' : 'Rider');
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
}
