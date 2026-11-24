import type { CampaignRanking } from './leaderboard.ts';
import type { Records } from './records.ts';
import { locale, t } from './i18n.ts';
import { courseName } from './course-names.ts';
import { formatTime } from './session.ts';
import { loadDecorativeCity } from './campaign-art.ts';
import { icon } from './controls.ts';
import { logo } from './ui.ts';
import { bindRiderName, riderNameplate } from './rider-name-ui.ts';
import './leaderboard.css';

export type RankingView = 'ranking' | 'personal';

export function showRanking(menu: HTMLElement, ranking: CampaignRanking, records: Records, view: RankingView, initialTrack: number): void {
  const ru = locale === 'ru';
  const node = document.createElement('section');
  node.className = 'campaign-ranking';
  node.innerHTML = `<div class="rank-scene" aria-hidden="true"></div><div class="rank-wrap">
    <header class="rank-mast">${logo('rank-brand')}
      <button class="control utility rank-back" data-action="rank-back">${icon('left')}<span>${t('action.back')}</span></button></header>
    <h2 class="rank-title" id="menu-title" tabindex="-1">${ru ? 'Таблица рекордов' : 'Leaderboard'}</h2>
    <div class="rank-grid"><aside class="rank-pass">
      ${riderNameplate()}
      <p class="rank-identity-help">${ru ? 'Это имя увидят другие гонщики. Нажми на него, чтобы изменить.' : 'Other riders see this name. Select it to edit.'}</p>
      <div class="rank-course-info"><label for="rank-course">${ru ? 'Трасса' : 'Track'}</label>
        <select id="rank-course" class="rank-course"></select>
        <div class="rank-split"><small>${ru ? 'Мой рекорд на трассе' : 'My track best'}</small><output></output></div>
        <div class="rank-course-actions"><button class="control primary rank-ride" data-level="${initialTrack - 1}"><span>${ru ? 'На старт' : 'Ride this track'}</span></button>
        <button class="control secondary rank-next"><span>${ru ? 'Следующая трасса' : 'Next track'}</span></button></div></div>
    </aside>
    <section class="rank-wall"><div class="rank-tabs" role="group" aria-label="${ru ? 'Таблица результатов' : 'Results table'}">
      <button class="rank-world-tab" aria-pressed="true">${ru ? 'Топ-10 трассы' : 'Track top 10'}</button>
      <button class="rank-personal-tab" aria-pressed="false">${ru ? 'Мои рекорды' : 'My bests'}</button></div>
      <div class="rank-world">
        <h3 class="rank-context"></h3>
        <div class="rank-columns"><span>${ru ? 'Место / Гонщик' : 'Place / Rider'}</span><span>${ru ? 'Время' : 'Time'}</span></div>
        <div class="rank-state" role="status"></div><ol class="rank-rows"></ol>
        <div class="rank-foot"><button class="rank-refresh">${icon('retry')}<span>${ru ? 'Обновить' : 'Refresh'}</span></button></div>
      </div>
      <div class="rank-personal" hidden><div class="rank-columns"><span>${ru ? 'Трасса' : 'Track'}</span><span>${ru ? 'Мой рекорд' : 'My best'}</span></div><ol class="rank-times"></ol></div>
    </section></div>
  </div>`;
  menu.replaceChildren(node);
  const find = <T extends HTMLElement>(selector: string) => node.querySelector<T>(selector)!;
  const scene = find('.rank-scene');
  void loadDecorativeCity().then(city => {
    if (city) scene.style.backgroundImage = `url("${city.road.src}"), url("${city.background.src}")`;
  });

  const course = find<HTMLSelectElement>('.rank-course');
  const status = find('.rank-state');
  const list = find('.rank-rows');
  const refresh = find<HTMLButtonElement>('.rank-refresh');
  const best = find<HTMLOutputElement>('.rank-split output');
  const ride = find<HTMLButtonElement>('.rank-ride');
  const next = find<HTMLButtonElement>('.rank-next');
  const times = find('.rank-times');
  let request = 0;
  bindRiderName(node, ranking, value => {
    const own = list.querySelector('.rank-own .rank-row-name');
    if (own) own.textContent = value;
    if (refresh.disabled && !world.hidden) void load();
  });

  for (let id = 1; id <= 100; id++) {
    const number = String(id).padStart(2, '0');
    const title = courseName(id, locale);
    course.add(new Option(number + ' · ' + title, String(id)));
    const time = records.get(id);
    if (time === undefined) continue;
    const line = document.createElement('li');
    line.innerHTML = `<button class="rank-track" data-level="${id - 1}"><span class="rank-position">${number}</span>
      <b class="rank-row-name"></b><time>${formatTime(time)}</time>${icon('right')}</button>`;
    line.querySelector('b')!.textContent = title;
    times.append(line);
  }
  course.value = String(initialTrack);
  if (!times.children.length) {
    const empty = document.createElement('li');
    empty.className = 'rank-state';
    empty.textContent = ru ? 'Финишируй на трассе, чтобы установить свой первый рекорд.' : 'Finish a track to set your first personal best.';
    times.append(empty);
  }

  const load = async (retryPending = false) => {
    const version = ++request;
    const id = Number(course.value);
    const personalBest = records.get(id);
    best.textContent = personalBest === undefined ? '—' : formatTime(personalBest);
    ride.dataset.level = String(id - 1);
    next.dataset.level = String(id);
    next.hidden = id === 100;
    find('.rank-context').textContent = String(id).padStart(2, '0') + ' · ' + courseName(id, locale);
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
        if (row.own) best.textContent = formatTime(Math.min(personalBest ?? row.time, row.time));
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
  course.onchange = () => void load();
  const world = find('.rank-world');
  const local = find('.rank-personal');
  const worldTab = find<HTMLButtonElement>('.rank-world-tab');
  const localTab = find<HTMLButtonElement>('.rank-personal-tab');
  const choose = (personal: boolean) => {
    node.dataset.view = personal ? 'personal' : 'ranking';
    world.hidden = personal;
    local.hidden = !personal;
    find('.rank-course-info').hidden = personal;
    worldTab.setAttribute('aria-pressed', String(!personal));
    localTab.setAttribute('aria-pressed', String(personal));
    if (!personal) void load();
  };
  choose(view === 'personal');
  worldTab.onclick = () => { if (world.hidden) choose(false); };
  localTab.onclick = () => { if (local.hidden) choose(true); };
  find('#menu-title').focus({ preventScroll: true });
}
