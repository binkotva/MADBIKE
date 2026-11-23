import type { CampaignRanking } from './leaderboard.ts';
import type { Records } from './records.ts';
import { locale, t } from './i18n.ts';
import { formatTime } from './session.ts';
import './leaderboard.css';

export function showRanking(menu: HTMLElement, ranking: CampaignRanking, records: Records): void {
  const ru = locale === 'ru';
  const personal = records.campaignBest();
  const node = document.createElement('section');
  node.className = 'campaign-ranking';
  const stat = personal.count === 100
    ? (ru ? 'Личный рекорд' : 'Personal best') + ' · ' + formatTime(personal.total)
    : (ru ? 'Личное время' : 'Personal time') + ' · ' + personal.count + ' / 100 · ' + formatTime(personal.total);
  node.innerHTML = `<header><h2 tabindex="-1">${t('rank.title')}</h2><button class="control" data-action="rank-back">${t('action.back')}</button></header>
    <p>${stat}</p><p>${ru ? 'В зачёт идёт сумма лучших времён на всех 100 трассах.' : 'Your fastest time on each of the 100 tracks counts toward the total.'}</p>
    <p class="rank-verified"></p><h3>${ru ? 'Мировой топ-10' : 'World top 10'}</h3>
    <div role="status"></div><ol></ol><button class="control" data-action="ranking">${ru ? 'Обновить' : 'Refresh'}</button>`;
  menu.replaceChildren(node);
  node.querySelector('h2')!.focus();
  const verified = node.querySelector('.rank-verified')!;
  const update = () => { verified.textContent = (ru ? 'Трасс с проверенным повтором' : 'Tracks with verified replays') + ' · ' + ranking.verified + ' / 100'
    + (ranking.temporaryProofs ? (ru ? ' · Часть повторов ожидает отправки в этой вкладке.' : ' · Some replays are awaiting upload in this tab.') : ''); };
  update();
  const status = node.querySelector('[role="status"]')!;
  status.textContent = ru ? 'Загрузка…' : 'Loading…';
  void ranking.rows().then(rows => {
    update();
    status.textContent = rows.length ? '' : ru ? 'Пока никто не прошёл все 100 трасс.' : 'No rider has completed all 100 tracks yet.';
    const list = node.querySelector('ol')!;
    for (const row of rows) {
      const item = document.createElement('li');
      item.textContent = (row.own ? (ru ? 'Вы' : 'You') : (ru ? 'Гонщик ' : 'Rider ') + row.rider) + ' · ' + formatTime(row.total);
      list.append(item);
    }
  }).catch(() => { update(); status.textContent = ru ? 'Мировой рейтинг сейчас недоступен.' : 'World ranking is currently unavailable.'; });
}
