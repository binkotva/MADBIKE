import { SceneRedraw } from './scene-redraw.ts';
import './style.css';
import './pixel-ui.css';
import './catalogue.css';
import './control-dialog.css';
import archiveUrl from './vendor/assets/gd-pro-100.mrg?url';
import originalUrl from './vendor/assets/levels.mrg?url';
import { Physics } from './physics.ts';
import { InputState } from './input-state.ts';
import { isDrivingKey, layoutHintValues, type ControlLayout } from './control-layout.ts';
import { ControlPreferences } from './control-preferences.ts';
import { ControlDialog } from './control-dialog.ts';
import { KeyboardContext, desktopKeyboard } from './keyboard-context.ts';
import { bindRideInput } from './ride-input.ts';
import { Renderer } from './renderer.ts';
import { HudGeometry } from './hud-geometry.ts';
import { RouteProgress } from './route-progress.ts';
import type { RigArt } from './art.ts';
import { Scheduler } from './scheduler.ts';
import { RenderMotion } from './render-motion.ts';
import { type LoadingRider, startRiderScene } from './loading-rider.ts';
import { Session, formatTime } from './session.ts';
import { loadTracks, PACK_HASH, ORIGINAL_HASH, type Track } from './tracks.ts';
import { CampaignRanking } from './leaderboard.ts';
import { bindRiderName, riderNameplate } from './rider-name-ui.ts';
import { showRanking, type RankingView } from './leaderboard-ui.ts';
import { MAX_REPLAY_STEPS, encodeStep } from './leaderboard-replay.ts';
import { Records, LOOKS, type LookId } from './records.ts';
import { drivingInputs, icon, rideButton } from './controls.ts';
import { loadCampaignArt, loadDecorativeCity, loadRiderArt } from './campaign-art.ts';
import { RiderMenu } from './rider-menu.ts';
import { Music } from './music.ts';
import { MusicCredits } from './music-credits.ts';
import { MediaMusic } from './media-music.ts';
import { soundtrack } from './soundtrack.ts';
import { Advertising } from './advertising.ts';
import { Platform } from './platform.ts';
import { t, locale, setPlatformLanguage } from './i18n.ts';
import { Tutorial } from './tutorial.ts';
import { button, logo, recordsWarning, riderIllustration, tutorialMarkup } from './ui.ts';
import type { CopyKey } from './copy.ts';
import { courseName } from './course-names.ts';
import { prepareStage, attachStageInspector } from './dev/controls-stage.ts';

const stage = import.meta.env.MODE === 'stage'
  ? prepareStage(location.search, () => window.localStorage) : undefined;
if (import.meta.env.MODE === 'stage' && stage) {
  const cleanUrl = new URL(location.href);
  cleanUrl.searchParams.delete('reset');
  history.replaceState(null, '', cleanUrl);
}

function element<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing UI element: ${id}`);
  return node as T;
}

function escapeText(text: string): string {
  return text.replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`);
}

const bootScreen = element('boot-screen');
const overlay = element('overlay');
const panel = element('panel');
const menu = element('level-menu');
const rangeAnnouncement = document.createElement('p');
rangeAnnouncement.className = 'sr-only';
rangeAnnouncement.setAttribute('role', 'status');
menu.after(rangeAnnouncement);
let menuRiders: LoadingRider[] = [];
let panelRiders: LoadingRider[] = [];

function animateRiders(root: HTMLElement, art: RigArt | undefined): LoadingRider[] {
  if (!art) return [];
  return [...root.querySelectorAll<HTMLCanvasElement>('[data-decorative-rider]')].map(canvas => {
    return startRiderScene(root, canvas, art);
  });
}
const riderRoot = element('rider-menu');
const musicButton = element<HTMLButtonElement>('music');
const canvas = element<HTMLCanvasElement>('scene');
const clock = element('clock');
const routeProgress = new RouteProgress();
document.querySelector('.instrument')!.append(routeProgress.element);
if (import.meta.env.MODE === 'stage' && stage) {
  routeProgress.setMode(location.hash === '#minimap' ? 'minimap' : 'distance');
}
const cameraObstacles = [...document.querySelectorAll<HTMLElement>('.hud-brand, .instrument')];
const hudGeometry = new HudGeometry(canvas, cameraObstacles);
const sceneRedraw = new SceneRedraw();
function invalidateScene(): void {
  sceneRedraw.invalidate();
  hudGeometry.invalidate();
}
const hudObserver = new ResizeObserver(invalidateScene);
for (const node of [canvas, ...cameraObstacles]) hudObserver.observe(node);
window.addEventListener('resize', invalidateScene);
canvas.addEventListener('contextrestored', invalidateScene);
window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', invalidateScene);
document.fonts.addEventListener('loadingdone', invalidateScene);
const menuTitleObserver = new ResizeObserver(fitTrackTitles);
menuTitleObserver.observe(menu);
const timeOutput = element('time');
const timeWhole = document.createTextNode('00:00');
const timeFraction = document.createElement('span');
timeFraction.className = 'centis';
timeFraction.textContent = '.00';
timeOutput.replaceChildren(timeWhole, timeFraction);
const musicLabel = musicButton.querySelector('.music-label');
let musicKey = '';
const finishNote = element('finish-note');
const status = element('status');
const retry = element<HTMLButtonElement>('retry');
const pause = element<HTMLButtonElement>('pause');
const touch = document.querySelector<HTMLElement>('.touch-controls');
const inputState = new InputState();
const keyboard = new KeyboardContext(false);
// Presentation capability is independent of sticky keyboard availability.
// Touch/hybrid/unknown openings retain their controls after keyboard promotion.
let desktopControls = false;
let controlPreferences: ControlPreferences;
let controlDialog: ControlDialog;
const scheduler = new Scheduler();
let records: Records;
let ranking: CampaignRanking;
let replayInputs = '';
const session = new Session(100);
let tutorial: Tutorial;
let music: Music;
let musicCredits: MusicCredits | undefined;
let musicMedia: MediaMusic | undefined;
let tracks: readonly Track[];
let physics: Physics;
let renderer: Renderer;
let motion: RenderMotion;
let archive: ArrayBuffer;
let generation = -1;
let previousTime = performance.now();
let overlayKey = '';
let page = 0;
let campaignArt: Awaited<ReturnType<typeof loadCampaignArt>>;
let riderMenu: RiderMenu;
let earned: LookId[] = [];
let riderOpen = false;
let menuPage: 'tracks' | RankingView = 'tracks';
let savedTrackPosition = { menu: 0, sheet: 0, list: 0 };
let rankingTrackId = 1;
const advertising = new Advertising(session, suspensionChanged);
const hostOwnsEscape = import.meta.env.VITE_PLATFORM === 'playgama';
const platform = new Platform(() => {
  session.suspensions.add('platform');
  suspensionChanged();
}, () => {
  session.suspensions.delete('platform');
  suspensionChanged();
}, stage ? 'local' : undefined, () => updateMusic(), stage?.boot);
if (import.meta.env.MODE === 'stage' && stage) {
  attachStageInspector(stage, () => ({
    phase: session.phase, level: session.level, generation: session.generation,
    elapsedMs: session.elapsedMs, simulating: session.simulating, paused: session.paused,
    suspensions: [...session.suspensions], keyboard: keyboard.enabled,
    layout: controlPreferences?.active, warning: controlPreferences?.warning,
    tutorial: tutorial?.step, input: inputState.sample(),
  }));
}

function suspensionChanged(): void {
  clearInput();
  updateMusic();
  platform.gameplay(session.simulating);
  if (renderer) renderHud();
}

function applyLayout(layout: ControlLayout): void {
  controlPreferences.apply(layout);
  inputState.setLayout(layout);
  clearInput();
  guidanceKey = '';
}

function showControls(firstChoice: boolean): void {
  if (controlDialog.open) return;
  const caller = session.selecting ? menu : panel;
  const scroll = caller.scrollTop;
  const position = trackPosition();
  const focusSelector = firstChoice
    ? session.selecting ? '#menu-title' : '[data-action="resume"]'
    : '[data-action="keyboard"]';
  session.suspensions.add('controls');
  clearInput();
  controlDialog.show(firstChoice, () => {
    clearInput();
    session.suspensions.delete('controls');
    overlayKey = '';
    renderHud();
    caller.querySelector<HTMLElement>(focusSelector)?.focus({ preventScroll: true });
    caller.scrollTop = scroll;
    if (session.selecting) restoreTrackPosition(position);
    updateMusic();
  });
  updateMusic();
}

function keyboardEntry(): string {
  return keyboard.enabled ? button(t('layout.entry'), 'keyboard') : '';
}

function controlsWarning(): string {
  return keyboard.enabled ? `<p class="controls-retention" role="status" ${controlPreferences.warning ? '' : 'hidden'}>${t('layout.warning')}</p>` : '';
}

function updateRecordsWarnings(): void {
  for (const warning of document.querySelectorAll<HTMLElement>('.records-retention')) {
    if (warning.hidden !== records.persistent) warning.hidden = records.persistent;
  }
  // Preserve the menu's existing aggregate notice, not a duplicate records notice.
  for (const warning of document.querySelectorAll<HTMLElement>('[data-progress-retention]')) {
    const hidden = records.persistent && tutorial.persistent && platform.storagePersistent;
    if (warning.hidden !== hidden) warning.hidden = hidden;
  }
}

function transition(destination: () => void): void {
  clearInput();
  advertising.transition(() => {
    destination();
    refreshAttempt();
    overlayKey = '';
  });
  renderHud();
  updateMusic();
}

function updateMusic(deltaMs = 0): void {
  if (!music) return;
  music.update(deltaMs, Math.floor(session.level / 10), session.paused || session.selecting
    || session.suspensions.size > (session.suspensions.has('ad') ? 1 : 0)
    || advertising.muting || platform.muted || document.hidden);
  updateMusicControls();
  const key = `${music.enabled}:${music.failed}`;
  if (musicKey === key) return;
  musicKey = key;
  invalidateScene();
  musicButton.setAttribute('aria-pressed', String(music.enabled));
  musicButton.setAttribute('aria-label', t(music.enabled ? 'a11y.music_off' : 'a11y.music_on'));
  if (musicLabel) musicLabel.textContent = t(music.failed ? 'music.unavailable' : music.enabled ? 'music.on' : 'music.off');
}

function updateMusicControls(): void {
  const toggle = (session.selecting ? menu : panel).querySelector<HTMLButtonElement>('[data-action="music"]');
  if (!toggle) return;
  toggle.setAttribute('aria-pressed', String(music.enabled));
  toggle.textContent = t(music.enabled ? 'music.enabled' : 'music.disabled');
  element('volume-value').textContent = `${music.volume}%`;
  element('music-hint').textContent = t(music.enabled ? 'music.resume_hint' : 'music.muted_hint');
  element('music-storage-warning').hidden = music.persistent && tutorial.persistent && platform.storagePersistent;
}

function musicControls(): string {
  return `<div class="pause-music"><div class="music-setting-row"><label for="music-volume">${t('music.label')}</label>
    <button class="control utility music-toggle" data-action="music" aria-label="${t('music.label')}" aria-pressed="${music.enabled}">${t(music.enabled ? 'music.enabled' : 'music.disabled')}</button>
    <output id="volume-value" for="music-volume">${music.volume}%</output></div>
    <input id="music-volume" type="range" min="0" max="100" step="1" value="${music.volume}" aria-label="${t('music.volume')}" aria-describedby="music-hint">
    <p id="music-hint">${t(music.enabled ? 'music.resume_hint' : 'music.muted_hint')}</p>
    <p id="music-storage-warning" role="status" ${music.persistent && tutorial.persistent && platform.storagePersistent ? 'hidden' : ''}>${t('music.storage_warning')}</p></div>`;
}

function paintInput(): void {
  for (const node of document.querySelectorAll<HTMLElement>('[data-input], kbd[data-key]')) {
    const key = node.dataset.input ?? node.dataset.key ?? '';
    const active = inputState.pressed(`Arrow${key[0]?.toUpperCase()}${key.slice(1)}`);
    node.dataset.active = String(active);
    if (node instanceof HTMLButtonElement) node.setAttribute('aria-pressed', String(active));
  }
}

function clearInput(): void {
  inputState.clear();
  scheduler.reset();
  previousTime = performance.now();
  if (motion) motion.rebase();
  paintInput();
}

function refreshAttempt(): void {
  if (generation === session.generation) return;
  generation = session.generation;
  replayInputs = '';
  tutorial.startAttempt(session.level);
  invalidateScene();
  earned = [];
  clearInput();
  renderer.reset();
  const art = campaignArt.riders.get(records.selected);
  if (art) renderer.setArt(art);
  physics = new Physics(archive, tracks[session.level]);
  motion = new RenderMotion(physics.bodies, physics.core.riderPose);
  element('level').textContent = t('hud.track', { nn: String(session.level + 1).padStart(2, '0') });
  element('name').textContent = courseName(tracks[session.level].id, locale);
  const chapter = Math.floor(session.level / 10) + 1;
  if (!campaignArt.environments[chapter - 1]) {
    session.suspensions.add('loading');
    document.body.dataset.screen = 'loading';
    bootScreen.querySelector('progress')!.removeAttribute('value');
    document.body.prepend(bootScreen);
    void campaignArt.loadChapter(chapter - 1).then(() => {
      session.suspensions.delete('loading');
      previousTime = performance.now();
      overlayKey = '';
      invalidateScene();
      renderHud();
    }).catch(error => showStartupFailure(error, art)).finally(() => bootScreen.remove());
  }
  element('climate').textContent = t('hud.environment', {
    location: t(`location.${chapter}.name` as CopyKey),
    atmosphere: t(`location.${chapter}.atmosphere` as CopyKey),
  });
}

function fitTrackTitles(): void {
  if (menu.hidden) return;
  const titles = menu.querySelectorAll<HTMLElement>('.level-title');
  titles.forEach(title => title.classList.remove('compact'));
  const compact = Array.from(titles, title => title.scrollHeight > 48);
  titles.forEach((title, index) => title.classList.toggle('compact', compact[index]));
}

function canResumeRide(): boolean {
  return session.canResume && (session.phase === 'running' || session.phase === 'spawning');
}

function nextRide(): number {
  if (canResumeRide()) return session.level;
  const next = tracks.findIndex(track => !records.hasCompleted(track.id));
  return next < 0 ? tracks.length - 1 : next;
}

function trackPosition() {
  return { menu: menu.scrollTop, sheet: menu.querySelector('.level-sheet')?.scrollTop ?? 0,
    list: menu.querySelector('.level-list')?.scrollTop ?? 0 };
}

function restoreTrackPosition(position: ReturnType<typeof trackPosition>): void {
  menu.scrollTop = position.menu;
  const sheet = menu.querySelector('.level-sheet');
  const list = menu.querySelector('.level-list');
  if (sheet) sheet.scrollTop = position.sheet;
  if (list) list.scrollTop = position.list;
}

function renderMenu(): void {
  if (menuPage === 'tracks') renderLevels();
  else {
    menu.classList.remove('catalogue');
    showRanking(menu, ranking, rankingTrackId, records, menuPage, menu.dataset.returnToFinish === 'true');
  }
}

function openMenuPage(destination: typeof menuPage): void {
  menuPage = destination;
  menuRiders.forEach(rider => rider.stop());
  menuRiders = [];
  renderMenu();
  menu.scrollTop = 0;
  menu.querySelector<HTMLElement>('#menu-title')?.focus({ preventScroll: true });
  updateRecordsWarnings();
}

function switchRankingTrack(id: number): void {
  if (!session.selecting || !Number.isInteger(id) || id < 1 || id > tracks.length) return;
  rankingTrackId = id;
  openMenuPage('ranking');
  menu.querySelector<HTMLSelectElement>('#ranking-course')?.focus();
}

function renderLevels(): void {
  menuRiders.forEach(rider => rider.stop());
  menu.classList.add('catalogue');
  menu.dataset.records = 'true';
  const ru = locale === 'ru';
  const first = page * 10;
  const trackLabel = (id: number, leader: string) => {
    const own = records.get(id);
    return `${ru ? 'Старт · Трасса' : 'Ride · Track'} ${id} · ${courseName(id, locale)} · ${ru ? 'Лидер' : 'Leader'}: ${leader} · ${ru ? 'Моё время' : 'My time'}: ${own === undefined ? '—' : formatTime(own)}`;
  };
  const rows = tracks.slice(first, first + 10).map(track => {
    const best = records.get(track.id);
    const label = best === undefined ? '—' : formatTime(best);
    return `<li class="course-record" data-track="${track.id}"><button class="course-record-link" data-level="${track.id - 1}" aria-label="${escapeText(trackLabel(track.id, ru ? 'Загрузка' : 'Loading'))}"><span class="level-row"><span class="level-no">${String(track.id).padStart(2, '0')}</span><span class="level-title">${escapeText(courseName(track.id, locale))}</span></span><span class="course-leader"><span class="course-leader-name">…</span><time></time></span><time class="course-own">${label}</time><span class="course-open" aria-hidden="true">▶</span></button></li>`;
  }).join('');
  const ranges = Array.from({ length: 10 }, (_, group) => `<option value="${group}" ${group === page ? 'selected' : ''}>${String(group * 10 + 1).padStart(2, '0')}–${(group + 1) * 10}</option>`).join('');
  menu.innerHTML = `<header class="catalogue-header">${logo('catalogue-brand')}
    <div class="catalogue-actions"><button class="catalogue-records" data-action="records">${t('tracks.personal')}</button><details class="catalogue-menu"><summary>${ru ? 'Меню' : 'Menu'}</summary><div class="catalogue-settings">
      ${riderNameplate()}<p class="catalogue-completed">${t('tracks.progress_label')} ${records.completed} / 100</p>
      ${button(t('action.looks'), 'riders')}${musicControls()}
      ${keyboard.enabled ? `<button class="catalogue-setting" data-action="keyboard">${t('layout.entry')}</button>` : ''}
      <button class="catalogue-setting" data-action="credits">${t('music.credits')}</button>
      <p data-progress-retention role="status" ${records.persistent && tutorial.persistent && platform.storagePersistent ? 'hidden' : ''}>${t('tracks.storage_warning')}</p>${controlsWarning()}
    </div></details></div></header>
    <div class="level-sheet"><div class="catalogue-heading"><h2 id="menu-title" tabindex="-1">${ru ? 'Трассы' : 'Tracks'}</h2>
      <label class="catalogue-range">${ru ? 'Номера' : 'Range'}<select id="level-range" aria-label="${t('a11y.ranges')}">${ranges}</select></label></div>
      ${canResumeRide() ? `<button class="catalogue-resume" data-action="resume">${t('tracks.resume')} · ${String(session.level + 1).padStart(2, '0')}</button>` : ''}
      <div class="list-head"><span>${t('tracks.column')}</span><span title="${ru ? 'Лучшее подтверждённое время' : 'Best confirmed time'}">${ru ? 'Лидер' : 'Leader'}</span><span>${ru ? 'Моё время' : 'My time'}</span><span aria-hidden="true"></span></div>
      <ol class="level-list" start="${first + 1}">${rows}</ol>
    </div>`;
  const leaderList = menu.querySelector<HTMLElement>('.level-list')!;
  let leaderRequest = 0;
  const updateLeaders = async () => {
    const request = ++leaderRequest;
    menu.querySelector('.course-records-retry')?.remove();
    leaderList.setAttribute('aria-busy', 'true');
    try {
      const leaders = await ranking.records(tracks.slice(first, first + 10).map(track => track.id));
      if (!leaderList.isConnected || request !== leaderRequest) return;
      for (const { track, row } of leaders) {
        const target = leaderList.querySelector<HTMLElement>(`[data-track="${track}"] .course-leader`)!;
        target.querySelector('.course-leader-name')!.textContent = row
          ? row.nickname ?? (locale === 'ru' ? 'Гонщик' : 'Rider')
          : '—';
        target.querySelector('time')!.textContent = row ? formatTime(row.time) : '';
        target.title = row ? `${row.nickname ?? ''} · ${formatTime(row.time)}` : '';
        const control = target.closest('button')!;
        const leaderDescription = row ? `${row.nickname ?? ''} · ${formatTime(row.time)}` : locale === 'ru' ? 'Пока нет подтверждённых результатов' : 'No confirmed times yet';
        control.setAttribute('aria-label', trackLabel(track, leaderDescription));
      }
    } catch {
      if (!leaderList.isConnected || request !== leaderRequest) return;
      for (const target of leaderList.querySelectorAll('.course-leader-name')) {
        target.textContent = '!';
        const row = target.parentElement!;
        row.querySelector('time')!.textContent = '';
        row.title = locale === 'ru' ? 'Результат недоступен' : 'Time unavailable';
        const control = row.closest('button')!;
        control.setAttribute('aria-label', trackLabel(Number(control.dataset.level) + 1, row.title));
      }
      const retry = document.createElement('button');
      retry.className = 'course-records-retry';
      retry.textContent = locale === 'ru' ? 'Повторить загрузку рекордов' : 'Retry loading records';
      retry.onclick = () => { retry.remove(); void updateLeaders(); };
      leaderList.after(retry);
    } finally {
      if (request === leaderRequest) leaderList.setAttribute('aria-busy', 'false');
    }
  };
  bindRiderName(menu, ranking, () => void updateLeaders());
  void updateLeaders();
  fitTrackTitles();
  menuRiders = [];
}

function changePage(next: number): void {
  if (!Number.isInteger(next) || next < 0 || next > 9) return;
  page = next;
  renderLevels();
  menu.querySelector<HTMLSelectElement>('#level-range')?.focus({ preventScroll: true });
  rangeAnnouncement.textContent = t('tracks.range', { first: String(page * 10 + 1).padStart(2, '0'), last: (page + 1) * 10 });
}

function action(name: string): void {
  if (advertising.busy || session.suspensions.has('platform') || session.suspensions.has('loading')
    || musicCredits?.open || controlDialog?.open) return;
  clearInput();
  if (session.suspensions.has('tutorial')) {
    if (name !== 'begin') return;
    session.suspensions.delete('tutorial');
    overlayKey = '';
    renderHud();
    updateMusic();
    return;
  }
  if (name === 'close-riders') {
    riderOpen = false;
    riderMenu.hide();
    session.suspensions.delete('riders');
    overlayKey = '';
    renderHud();
    if (session.selecting) {
      restoreTrackPosition(savedTrackPosition);
      menu.querySelector<HTMLElement>('.catalogue-menu summary')?.focus({ preventScroll: true });
    }
    return;
  }
  if (riderOpen) return;
  if (name === 'keyboard' && keyboard.enabled && (session.selecting || session.paused)) {
    showControls(false);
    return;
  }
  if (name === 'finish-ranking' && session.phase === 'finished') {
    menu.dataset.returnToFinish = 'true';
    session.openLevels();
    page = Math.floor(session.level / 10);
    savedTrackPosition = { menu: 0, sheet: 0, list: 0 };
    rankingTrackId = tracks[session.level].id;
    menuPage = 'ranking';
    renderHud();
    updateMusic();
    return;
  }
  if (name === 'records' && session.selecting && menuPage === 'tracks') {
    savedTrackPosition = trackPosition();
    menu.dataset.returnToFinish = 'false';
    if (Math.floor((rankingTrackId - 1) / 10) !== page) rankingTrackId = page * 10 + 1;
    openMenuPage('ranking');
    return;
  }
  if (name === 'rank-back' && session.selecting) {
    if (menu.dataset.returnToFinish === 'true' && session.phase === 'finished') {
      menu.dataset.returnToFinish = 'false';
      menuPage = 'tracks';
      session.resume();
      overlayKey = '';
      renderHud();
      panel.querySelector<HTMLButtonElement>('[data-action="finish-ranking"]')?.focus({ preventScroll: true });
      updateMusic();
      return;
    }
    openMenuPage('tracks');
    restoreTrackPosition(savedTrackPosition);
    menu.querySelector<HTMLButtonElement>('[data-action="records"]')?.focus({ preventScroll: true });
    return;
  }
  if (name === 'credits' && session.selecting) {
    const scroll = menu.scrollTop;
    const listScroll = menu.querySelector('.level-list')?.scrollTop ?? 0;
    musicCredits ??= new MusicCredits(hostOwnsEscape);
    musicCredits.show(() => {
      menu.scrollTop = scroll;
      const list = menu.querySelector('.level-list');
      if (list) list.scrollTop = listScroll;
      menu.querySelector<HTMLButtonElement>('[data-action="credits"]')?.focus({ preventScroll: true });
    });
    return;
  }
  if (name === 'music') {
    music.toggle();
    updateMusic();
    return;
  }
  if (name === 'riders' && (session.selecting || session.paused)) {
    savedTrackPosition = trackPosition();
    riderOpen = true;
    session.suspensions.add('riders');
    riderMenu.show();
    renderHud();
    updateMusic();
    return;
  }
  if (name === 'next' && session.finishReady) { transition(() => session.next()); return; }
  if (name === 'finish-retry' && session.phase === 'finished' && session.finishReady) {
    transition(() => session.selectLevel(session.level));
    return;
  }
  if (name === 'retry' && session.phase === 'crashed') { transition(() => session.retry()); return; }
  if (name === 'retry') session.retry();
  if (name === 'pause') session.togglePause();
  if (name === 'resume') session.resume();
  if (name === 'replay') session.replay();
  if (name === 'levels') {
    menuPage = 'tracks';
    session.openLevels();
    page = Math.floor(nextRide() / 10);
  }
  refreshAttempt();
  renderHud();
  updateMusic();
}

function rewardMarkup(): string {
  const id = earned.at(-1);
  const look = LOOKS.find(item => item.id === id);
  if (!look) return '';
  return `<div class="reward"><canvas id="reward-preview" data-decorative-rider width="200" height="200"></canvas><div>
    <p class="eyebrow">${t('reward.title')}</p><h3>${t(`look.${look.id}`)}</h3><p>${t('reward.reason', { threshold: look.id })}</p><p>${t('reward.selected')}</p></div></div>`;
}

const tutorialGuidance = document.createElement('section');
tutorialGuidance.className = 'tutorial-guidance';
tutorialGuidance.setAttribute('role', 'status');
tutorialGuidance.setAttribute('aria-live', 'polite');
tutorialGuidance.hidden = true;
touch?.before(tutorialGuidance);
let guidanceKey = '';

function renderTutorialGuidance(): void {
  const step = session.simulating && !document.hidden ? tutorial.step : undefined;
  const key = `${step ?? ''}:${keyboard.enabled}:${controlPreferences.active}`;
  if (guidanceKey === key) return;
  guidanceKey = key;
  tutorialGuidance.hidden = !step;
  tutorialGuidance.dataset.step = step ?? '';
  if (step) {
    tutorialGuidance.innerHTML = `<p class="guidance-detail">${t(step === 'gas' ? 'tutorial.gas_hint' : 'tutorial.lean_hint')}</p>
      <p class="guidance-compact">${t(step === 'gas' ? 'tutorial.gas_compact' : 'tutorial.lean_compact')}</p>
      <p class="guidance-keyboard">${t(step === 'gas' ? 'tutorial.gas_key' : 'tutorial.lean_key', layoutHintValues(controlPreferences.active ?? 'classic', locale))}</p>`;
  }
  for (const group of document.querySelectorAll<HTMLElement>('[data-input-group]')) {
    group.dataset.guided = String(step === 'gas' ? group.dataset.inputGroup === 'speed'
      : step === 'lean' && group.dataset.inputGroup === 'lean');
  }
}

function renderHud(): void {
  if (session.suspensions.has('loading')) return;
  updateRecordsWarnings();
  document.body.dataset.keyboard = String(keyboard.enabled);
  controlDialog?.update();
  for (const warning of document.querySelectorAll<HTMLElement>('.controls-retention')) {
    warning.hidden = !keyboard.enabled || !controlPreferences.warning;
  }
  renderTutorialGuidance();
  if (controlDialog?.open) return;
  const time = formatTime(session.elapsedMs);
  const whole = time.slice(0, -3);
  const fraction = time.slice(-3);
  if (timeWhole.data !== whole) timeWhole.data = whole;
  if (timeFraction.textContent !== fraction) timeFraction.textContent = fraction;
  const key = `${session.level}:${session.phase}:${session.paused}:${session.selecting}:${riderOpen}:${session.finishReady}:${advertising.busy}:${session.simulating}:${session.waitForNext}:${session.suspensions.has('tutorial')}`;
  if (overlayKey === key) return;
  overlayKey = key;
  // Screen-driven focus is semantic, not a request to highlight an action.
  document.body.classList.remove('keyboard-navigation');
  panelRiders.forEach(rider => rider.stop());
  panelRiders = [];
  menuRiders.forEach(rider => rider.stop());
  menuRiders = [];
  invalidateScene();
  clock.dataset.frozen = String(!session.simulating);
  const learning = session.suspensions.has('tutorial');
  const labels = { spawning: 'hud.before_start', running: 'hud.running', crashed: 'hud.crashed', finished: 'hud.finished', complete: 'hud.complete' } as const;
  status.textContent = t(advertising.busy ? 'hud.ad' : session.paused ? 'hud.paused' : labels[session.phase]);
  retry.disabled = learning || advertising.busy || riderOpen || session.selecting || session.phase === 'finished' || session.phase === 'complete';
  pause.disabled = learning || advertising.busy || riderOpen || session.selecting || session.phase === 'crashed' || session.phase === 'complete';
  musicButton.disabled = learning;
  if (touch) {
    touch.hidden = desktopControls || (!session.simulating && !learning);
    touch.inert = desktopControls || learning;
  }
  document.body.dataset.screen = learning ? 'tutorial' : riderOpen ? 'riders' : session.selecting ? 'levels' : session.paused ? 'paused' : session.phase;
  menu.hidden = !session.selecting || riderOpen;
  finishNote.hidden = true;
  let content = '';
  panel.className = `panel ${learning ? 'tutorial-panel' : session.paused ? 'pause-panel' : session.phase + '-panel'}${advertising.busy ? ' ad-pending' : ''}`;
  const heading = (title: string, showTime = true) => `${logo('panel-brand')}<p class="panel-kicker">${t('hud.track', { nn: String(session.level + 1).padStart(2, '0') })}<span class="panel-course-name">${escapeText(courseName(tracks[session.level].id, locale))}</span></p><h2 id="panel-title">${title}</h2>${showTime ? `<div class="result-caption"><p>${t('finish.time')}</p><output class="result-value">${time}</output></div>` : ''}`;
  if (learning) {
    content = tutorialMarkup(controlPreferences.active ?? 'classic');
  } else if (riderOpen) {
    overlay.hidden = true;
    return;
  } else if (session.selecting) {
    renderMenu();
  } else if (session.paused) {
    content = `${heading(t('pause.title'))}${musicControls()}${recordsWarning(records.persistent)}<div class="panel-actions">${button(t('action.resume'), 'resume', true)}${session.phase === 'finished' ? '' : button(t('action.restart'), 'retry')}<div class="action-pair">${button(t('action.tracks'), 'levels')}${button(t('action.looks'), 'riders')}</div>${keyboardEntry()}${controlsWarning()}</div>`;
  } else if (session.phase === 'crashed') {
    content = `${heading(t('crash.title'))}<div class="panel-actions">${button(t('action.restart'), 'retry', true)}${button(t('action.tracks'), 'levels')}</div>`;
  } else if (session.phase === 'finished') {
    const best = records.get(tracks[session.level].id);
    const matchedBest = best !== undefined && session.elapsedMs <= best;
    const bestLabel = locale === 'ru' ? 'Личный рекорд' : 'Personal best';
    const ready = session.finishReady && !advertising.busy;
    content = `${heading(t('finish.title'))}<div class="finish-best${matchedBest ? ' is-best' : ''}"><span>${bestLabel}</span><time>${best === undefined ? '—' : formatTime(best)}</time></div>
      ${earned.length ? rewardMarkup() : riderIllustration('dialog-art')}
      ${recordsWarning(records.persistent)}<div class="panel-actions"><button class="control primary" data-action="next" ${ready ? '' : 'disabled'}><span>${t('action.next')}</span></button>
      ${button(t('tracks.finish_ranking'), 'finish-ranking')}
      <div class="action-pair"><button class="control secondary" data-action="finish-retry" ${ready ? '' : 'disabled'}><span>${locale === 'ru' ? 'Ещё раз' : 'Retry'}</span></button>${button(t('action.tracks'), 'levels')}</div></div>`;
  } else if (session.phase === 'complete') {
    const results = [...session.results].map(([index, value]) => `<li><span class="number">${String(index + 1).padStart(2, '0')}</span><span>${escapeText(courseName(tracks[index].id, locale))}</span><time>${formatTime(value)}</time></li>`).join('');
    content = `${heading(t(session.results.size === 100 ? 'complete.all_title' : 'complete.title'), false)}<p class="campaign-total">${t('complete.count', { runCount: session.results.size })}</p><ol class="results" tabindex="0" aria-label="${t('a11y.results')}">${results}</ol>${recordsWarning(records.persistent)}<div class="panel-actions">${button(t('action.replay'), 'replay', true)}${button(t('action.tracks'), 'levels')}</div>`;
  }
  overlay.hidden = !content;
  panel.innerHTML = content;
  if (advertising.busy) {
    const wait = document.createElement('div');
    wait.className = 'ad-wait';
    wait.setAttribute('role', 'status');
    wait.innerHTML = `<p>${t('ad.preparing')}</p><p>${t(session.phase === 'crashed' ? 'ad.retry_hint' : 'ad.continue_hint')}</p>`;
    panel.querySelector('.panel-actions')?.prepend(wait);
    for (const node of document.querySelectorAll<HTMLButtonElement>('#panel button, #level-menu button')) node.disabled = true;
  }
  const rewardCanvas = panel.querySelector<HTMLCanvasElement>('#reward-preview');
  const rewardId = earned.at(-1);
  const rewardArt = rewardId === undefined ? undefined : campaignArt.riders.get(rewardId);
  if (rewardCanvas && rewardArt && rewardId !== undefined) {
    records.markSeen(rewardId);
  }
  updateRecordsWarnings();
  panelRiders = animateRiders(panel, rewardCanvas ? rewardArt : campaignArt.riders.get(records.selected));
  if (session.selecting) element('menu-title').focus({ preventScroll: true });
  else if (content) panel.querySelector<HTMLButtonElement>('button')?.focus();
  else pause.focus({ preventScroll: true });
}

function frame(now: number): void {
  const delta = Math.max(0, now - previousTime);
  // A queued animation callback can carry a timestamp from before activation.
  previousTime = Math.max(previousTime, now);
  session.present(Math.min(delta, 100));
  refreshAttempt();
  updateMusic(Math.min(delta, 100));
  platform.gameplay(session.simulating);
  const wasSimulating = session.simulating;
  const crashVisible = session.phase === 'crashed' && !session.selecting && !session.paused
    && !session.suspensions.size && renderer.crashAnimating;
  renderer.advance(delta, (wasSimulating || crashVisible) && !document.hidden);
  if (wasSimulating) {
    scheduler.advance(delta, msBeforeFrame => {
      if (!session.simulating) return;
      const input = inputState.sampleAt(now - msBeforeFrame);
      tutorial.observe(input, session.simulating);
      if (replayInputs.length <= MAX_REPLAY_STEPS) replayInputs += encodeStep(input);
      const finish = session.tick(physics.step(input));
      if (finish) {
        const id = tracks[finish.level].id;
        earned = records.finish(id, finish.time);
        ranking.finish(id, finish.time, replayInputs);
      }
      advertising.observe();
      renderer.observe(physics.bodies, physics.core.wheelContactMask, tracks[session.level],
        session.phase === 'crashed');
      if (!session.simulating) clearInput();
    }, () => motion.capture(physics.bodies, physics.core.riderPose));
  } else scheduler.reset();
  renderHud();
  // Reuse geometry until viewport, content, font or state changes invalidate it.
  const scene = session.simulating ? motion.sample(scheduler.fraction)
    : wasSimulating ? motion.sample(1) : motion.frame;
  routeProgress.setTrack(tracks[session.level]);
  routeProgress.update(scene.bodies[0].x, session.simulating);
  if (sceneRedraw.shouldDraw(wasSimulating || crashVisible, document.hidden)) {
    renderer.draw(tracks[session.level], scene.bodies, scene.pose, hudGeometry.read());
  }
  requestAnimationFrame(frame);
}

function mountInput(): void {
  const hostEscape = (event: KeyboardEvent) => hostOwnsEscape
    && (event.code === 'Escape' || event.key === 'Escape');
  document.addEventListener('keydown', event => {
    if (hostEscape(event)) return;
    if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') return;
    document.body.classList.toggle('keyboard-navigation', event.code === 'Tab');
  }, true);
  document.addEventListener('pointerdown', () => {
    document.body.classList.remove('keyboard-navigation');
  }, true);
  for (const group of document.querySelectorAll<HTMLElement>('[data-input-group]')) {
    const offset = group.dataset.inputGroup === 'lean' ? 0 : 2;
    group.innerHTML = drivingInputs.slice(offset, offset + 2).map(rideButton).join('');
  }
  for (const node of document.querySelectorAll<HTMLElement>('[data-icon], kbd[data-key]')) {
    node.innerHTML = icon(node.dataset.icon ?? node.dataset.key ?? '');
  }
  retry.addEventListener('click', () => action('retry'));
  pause.addEventListener('click', () => action('pause'));
  musicButton.addEventListener('click', () => {
    music.toggle();
    updateMusic();
  });
  document.addEventListener('click', event => {
    if (controlDialog.open) return;
    if (!(event.target instanceof Element)) return;
    const target = event.target.closest<HTMLButtonElement>('button');
    if (!target || target.disabled) return;
    if (target.dataset.action) action(target.dataset.action);
    if (target.dataset.level !== undefined) {
      if (advertising.busy || session.suspensions.has('platform')) return;
      const level = Number(target.dataset.level);
      if (!Number.isInteger(level) || level < 0 || level >= tracks.length) return;
      if (!records.canPlay(tracks[level].id)) return;
      rankingTrackId = tracks[level].id;
      transition(() => {
        session.selectLevel(level);
        if (stage && tutorial.introNeeded(level, records.completed)) session.suspensions.add('tutorial');
      });
    }
  });
  menu.addEventListener('change', event => {
    if (event.target instanceof HTMLInputElement && event.target.name === 'records-view' && session.selecting) {
      const view = event.target.value;
      if (view !== 'ranking' && view !== 'personal') return;
      openMenuPage(view);
      menu.querySelector<HTMLInputElement>(`[name="records-view"][value="${view}"]`)?.focus({ preventScroll: true });
      return;
    }
    if (!(event.target instanceof HTMLSelectElement)) return;
    if (event.target.id === 'level-range') changePage(Number(event.target.value));
    if (event.target.id === 'ranking-course') switchRankingTrack(Number(event.target.value));
  });
  document.addEventListener('input', event => {
    if (!(event.target instanceof HTMLInputElement) || event.target.id !== 'music-volume') return;
    music.setVolume(event.target.valueAsNumber);
    updateMusic();
  });
  window.addEventListener('keydown', event => {
    if (hostEscape(event)) return;
    if (musicCredits?.open || controlDialog.open || event.defaultPrevented || event.isComposing
      || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.code === 'Tab' && !overlay.hidden) {
      const focusable = [...panel.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), [tabindex="0"]')];
      const first = focusable[0];
      const last = focusable.at(-1);
      if (first && last && (event.shiftKey ? document.activeElement === first : document.activeElement === last)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    }
    const uiOwned = event.target instanceof Element && !!event.target.closest(
      'input, select, textarea, [contenteditable="true"], [role="slider"], [role="radio"], [role="listbox"], [role="menu"], #level-menu, #rider-menu, #panel');
    if (event.target instanceof Element && event.target.closest('input, select, textarea, [contenteditable="true"]')
      && !(event.code === 'Escape' && event.target.closest('.rank-tabs'))) return;
    if (riderOpen) {
      if (event.code === 'Escape' && !event.repeat) action('close-riders');
      if (event.code === 'KeyR') event.preventDefault();
      return;
    }
    if (event.code === 'Escape' && !event.repeat) {
      event.preventDefault();
      const settings = menu.querySelector<HTMLDetailsElement>('.catalogue-menu[open]');
      if (session.selecting && settings) {
        settings.open = false;
        settings.querySelector<HTMLElement>('summary')?.focus();
        return;
      }
      action(session.selecting && menuPage !== 'tracks' ? 'rank-back' : session.selecting ? (canResumeRide() ? 'resume' : '') : 'pause');
    } else if (event.code === 'KeyR' && !session.selecting && !event.repeat) {
      event.preventDefault();
      action('retry');
    } else if (keyboard.promote(event, uiOwned, session, inputState)) {
      event.preventDefault();
      clearInput();
      try {
        controlPreferences.activate();
      } catch (error) {
        showStartupFailure(error, campaignArt.riders.get(records.selected));
        return;
      }
      if (controlPreferences.active) inputState.setLayout(controlPreferences.active);
      overlayKey = '';
      renderHud();
      updateMusic();
      if (!controlPreferences.active) showControls(true);
    } else if (keyboard.enabled && !uiOwned && session.simulating && isDrivingKey(event.code)) {
      event.preventDefault();
      inputState.keyDown(event.code, event.repeat, event.timeStamp);
      paintInput();
    }
  });
  for (const type of ['click', 'keydown', 'pointerdown'] as const) {
    window.addEventListener(type, event => {
      if (type === 'keydown' && hostEscape(event as KeyboardEvent)) return;
      if (event.isTrusted) music.activate();
    });
  }
  window.addEventListener('keyup', event => {
    if (hostEscape(event)) return;
    inputState.keyUp(event.code, event.timeStamp);
    paintInput();
  });
  bindRideInput(touch, window, inputState, () => !desktopControls && session.simulating, paintInput);
  const loseFocus = () => {
    clearInput();
    if (session.suspensions.has('tutorial')) return;
    if (!advertising.busy && !session.suspensions.has('platform')) session.pauseForFocusLoss();
    updateMusic();
  };
  window.addEventListener('blur', loseFocus);
  window.addEventListener('online', () => { void platform.flushStorage(); });
  window.addEventListener('pageshow', () => { invalidateScene(); void platform.flushStorage(); });
  document.addEventListener('visibilitychange', () => {
    void platform.flushStorage();
    if (document.hidden) {
      session.suspensions.add('hidden');
      if (advertising.busy && session.hasAttempt) session.paused = true;
      if (!session.suspensions.has('tutorial')) session.pauseForFocusLoss();
      loseFocus();
    } else {
      session.suspensions.delete('hidden');
      previousTime = performance.now();
      invalidateScene();
      updateMusic();
    }
  });
}

function showStartupFailure(error: unknown, art?: RigArt): void {
  console.error('Unable to load Mad Bike', error);
  session.suspensions.add('loading');
  clearInput();
  menu.hidden = true;
  if (touch) touch.hidden = true;
  overlay.hidden = false;
  document.body.dataset.screen = 'error';
  panel.className = 'panel error-panel';
  panel.innerHTML = `${logo('panel-brand')}<p class="panel-kicker">${t('hud.track', { nn: String(session.level + 1).padStart(2, '0') })}</p><h2 id="panel-title">${t('error.title')}</h2>${riderIllustration('dialog-art')}<div class="panel-actions"><button id="reload" class="control primary"><span>${t('error.reload')}</span></button></div>`;
  panelRiders.forEach(rider => rider.stop());
  panelRiders = animateRiders(panel, art);
  element('reload').addEventListener('click', () => location.reload());
  element('reload').focus();
  retry.disabled = true;
  pause.disabled = true;
  updateMusic();
}

async function start(): Promise<void> {
  void platform.initialize().then(provider => { advertising.provider = provider; });
  window.addEventListener('pagehide', event => {
    void platform.flushStorage();
    if (!event.persisted) {
      platform.dispose();
      void musicMedia?.dispose().catch(error => console.warn('Music teardown failed', error));
    }
  });
  const meter = element<HTMLProgressElement>('boot-progress');
  meter.setAttribute('aria-label', t('loading.title'));
  document.body.dataset.screen = 'loading';
  canvas.setAttribute('aria-label', t('a11y.scene'));
  overlay.setAttribute('aria-label', t('a11y.status'));
  timeOutput.setAttribute('aria-label', t('a11y.time'));
  document.querySelector('.hud-actions')?.setAttribute('aria-label', t('a11y.run_controls'));
  touch?.setAttribute('aria-label', t('a11y.bike_controls'));
  retry.setAttribute('aria-label', t('a11y.restart'));
  pause.setAttribute('aria-label', t('a11y.pause'));
  if (touch) touch.hidden = true;
  let bootRiderArt: RigArt | undefined;
  try {
    const boot = await platform.boot(() => window.localStorage);
    setPlatformLanguage(stage?.language ?? boot.language);
    const directRide = !stage;
    controlPreferences = new ControlPreferences(boot.storage(), directRide ? 'classic' : null);
    try {
      desktopControls = desktopKeyboard({
        maxTouchPoints: navigator.maxTouchPoints,
        fine: matchMedia('(pointer: fine)').matches,
        hover: matchMedia('(hover: hover)').matches,
        coarse: matchMedia('(any-pointer: coarse)').matches,
      });
    } catch {
      desktopControls = false; // Unknown capability retains touch and defers to real driving intent.
    }
    keyboard.enabled = desktopControls;
    if (stage?.keyboard !== undefined) {
      keyboard.enabled = stage.keyboard;
      // Preserve the existing isolated touch fixture; it is not device evidence.
      if (!stage.keyboard) desktopControls = false;
    }
    if (keyboard.enabled) controlPreferences.activate();
    if (controlPreferences.active) inputState.setLayout(controlPreferences.active);
    const game = document.querySelector<HTMLElement>('.game');
    if (!game) throw new Error('Missing game surface');
    controlDialog = new ControlDialog(game, controlPreferences, applyLayout, hostOwnsEscape);
    // Reapply loading/accessibility copy before the first interactive screen.
    meter.setAttribute('aria-label', t('loading.title'));
    meter.value = 1;
    canvas.setAttribute('aria-label', t('a11y.scene'));
    overlay.setAttribute('aria-label', t('a11y.status'));
    timeOutput.setAttribute('aria-label', t('a11y.time'));
    document.querySelector('.hud-actions')?.setAttribute('aria-label', t('a11y.run_controls'));
    touch?.setAttribute('aria-label', t('a11y.bike_controls'));
    retry.setAttribute('aria-label', t('a11y.restart'));
    pause.setAttribute('aria-label', t('a11y.pause'));
    records = new Records(boot.storage);
    ranking = new CampaignRanking(boot.storage);
    void ranking.flush();
    tutorial = new Tutorial(boot.storage);
    musicMedia = new MediaMusic();
    music = new Music(musicMedia, chapter => soundtrack[chapter].map(
      id => `${import.meta.env.BASE_URL}audio/soundtrack/${id}.m4a`), boot.storage);
    const riderReady = loadRiderArt(records.selected).then(art => {
      bootRiderArt = art;
      meter.value = 2;
      if (document.body.dataset.screen === 'error') panelRiders = animateRiders(panel, art);
      return art;
    });
    const [packs, art] = await Promise.all([Promise.all([archiveUrl, originalUrl].map(async (url, index) => {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`Track archive: ${response.status}`);
      const bytes = await response.arrayBuffer();
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
      if (hash !== [PACK_HASH, ORIGINAL_HASH][index]) throw new Error('Source archive identity mismatch');
      return bytes;
    })), riderReady]);
    archive = packs[0];
    tracks = loadTracks(archive, packs[1]);
    await records.useCourses(tracks);
    const firstUnfinished = tracks.findIndex(track => !records.hasCompleted(track.id));
    session.level = Math.max(0, firstUnfinished);
    page = Math.floor(session.level / 10);
    meter.value = 3;
    await document.fonts.load('400 30px Tiny5');
    campaignArt = await loadCampaignArt(art, records.selected, Math.floor(session.level / 10));
    renderer = new Renderer(canvas, art, campaignArt);
    if (import.meta.env.MODE === 'stage' && stage) {
      const { mountStageAudit } = await import('./stage-audit.ts');
      mountStageAudit({ tracks, archive, art, gameCanvas: canvas,
        onOpen: () => { session.paused = true; clearInput(); renderHud(); },
        onClose: () => { invalidateScene(); renderHud(); },
      });
    }
    riderMenu = new RiderMenu(riderRoot, records, campaignArt, selected => {
      renderer.setArt(selected);
      invalidateScene();
    });
    musicButton.disabled = false;
    // Let a first-time portal player learn gas and lean on the track itself.
    if (directRide && records.completed === 0 && !ranking.hadSavedProfile && tutorial.enterFirstRide()) session.selectLevel(0);
    refreshAttempt();
    mountInput();
    renderHud();
    if (keyboard.enabled && !controlPreferences.active) showControls(true);
    platform.ready();
    previousTime = performance.now();
    requestAnimationFrame(frame);
    void loadDecorativeCity();
  } catch (error) {
    showStartupFailure(error, bootRiderArt);
  } finally {
    bootScreen.remove();
  }
}
void start();
