import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createSourceFile, isFunctionDeclaration, ScriptTarget, transpileModule } from 'typescript';
import { Session } from '../src/session.ts';

const source = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
const parsed = createSourceFile('main.ts', source, ScriptTarget.ES2022, true);
const action = parsed.statements.find(node => isFunctionDeclaration(node) && node.name?.text === 'action')!;
const code = transpileModule(action.getText(parsed), { compilerOptions: { target: ScriptTarget.ES2022 } }).outputText;

function fixture() {
  const session = new Session(100);
  const focused: string[] = [];
  const position = { menu: 30, sheet: 40, list: 240 };
  const sandbox = {
    session, tracks: Array.from({ length: 100 }, (_, i) => ({ id: i + 1 })),
    advertising: { busy: false }, musicCredits: null, controlDialog: { open: false },
    riderOpen: false, keyboard: { enabled: false },
    clearInput() {}, renderHud() {}, updateMusic() {}, overlayKey: '',
    page: 0, rankingTrackId: 1, rankingOrigin: 'tracks', rankingReturnTrack: undefined as number | undefined,
    menuPage: 'tracks', trackReturnAction: 'ranking', savedTrackPosition: { menu: 0, sheet: 0, list: 0 },
    trackPosition: () => position,
    restoreTrackPosition(value: typeof position) { assert.deepEqual(value, position); },
    menu: { dataset: {} as Record<string, string>, querySelector(selector: string) { return { focus() { focused.push(selector); } }; } },
    panel: { querySelector(selector: string) { return { focus() { focused.push(selector); } }; } },
    openMenuPage(destination: string) { sandbox.menuPage = destination; },
  };
  return { sandbox, focused, run(name: string) { runInNewContext(`${code}\naction(${JSON.stringify(name)});`, sandbox); } };
}

test('first finish opens exactly its track and Back retains the finish and its focus target', () => {
  const { sandbox: s, focused, run } = fixture();
  s.session.selectLevel(10);
  s.session.phase = 'finished';
  s.rankingTrackId = 99;
  run('finish-ranking');
  assert.equal(s.rankingTrackId, 11);
  assert.equal(s.menuPage, 'ranking');
  assert.equal(s.menu.dataset.returnToFinish, 'true');
  run('rank-back');
  assert.equal(s.session.phase, 'finished');
  assert.equal(s.session.selecting, false);
  assert.equal(s.menu.dataset.returnToFinish, 'false');
  assert.equal(focused.at(-1), '[data-action="finish-ranking"]');
});

test('record selector return preserves chapter, scroll and the chosen Top 10 row', () => {
  const { sandbox: s, focused, run } = fixture();
  s.menuPage = 'ranking';
  s.savedTrackPosition = s.trackPosition();
  s.rankingTrackId = 73;
  s.menu.dataset.returnToFinish = 'true';
  run('rank-tracks');
  assert.equal(s.page, 7);
  assert.equal(s.menuPage, 'tracks');
  assert.equal(s.menu.dataset.returnToFinish, 'false');
  assert.equal(focused.at(-1), '[data-ranking-track="73"]');
  s.menuPage = 'ranking';
  s.page = 0;
  s.rankingOrigin = 'personal';
  s.rankingReturnTrack = 73;
  s.savedTrackPosition = s.trackPosition();
  run('rank-back');
  assert.equal(s.page, 7, 'Escape after an in-detail course switch returns to its chapter');
  assert.equal(s.menuPage, 'tracks');
  assert.equal(focused.at(-1), '[data-ranking-track="73"]');
});

test('one catalogue exposes ten course details, personal times and a functional jump across all chapters', async () => {
  const render = parsed.statements.find(node => isFunctionDeclaration(node) && node.name?.text === 'renderLevels')!;
  const renderCode = transpileModule(render.getText(parsed), { compilerOptions: { target: ScriptTarget.ES2022 } }).outputText;
  for (const language of ['ru', 'en']) for (const failed of [false, true]) {
    let accessibleName = '';
    const control = { dataset: { rankingTrack: '11' }, setAttribute(_key: string, value: string) { accessibleName = value; } };
    const time = { textContent: '' };
    const leader = { title: '', closest: () => control, querySelector: (selector: string): object => selector === 'time' ? time : name };
    const name = { textContent: '', parentElement: leader };
    const list = { isConnected: true, setAttribute() {}, querySelector: () => leader, querySelectorAll: () => [name], after() {} };
    const menu = { classList: { add() {} }, dataset: {}, innerHTML: '', querySelector(selector: string) { return selector === '.level-list' ? list : null; } };
    const translations: Record<string, string> = { 'tracks.column': 'Трасса', 'tracks.personal': 'Рекорды', 'tracks.world': 'Топ-10' };
    const sandbox = {
      menu, menuPage: 'tracks', page: 1, menuRiders: [], locale: language,
      tracks: Array.from({ length: 100 }, (_, i) => ({ id: i + 1 })), nextRide: () => 10,
      records: { canPlay: () => true, get: (id: number) => id === 11 ? 26000 : undefined,
        hasCompleted: (id: number) => id === 11, completed: 1, persistent: true, selected: 0 },
      formatTime: (value: number) => value === 26000 ? '00:26.00' : '00:25.38', courseName: (id: number) => id === 11 ? 'В помещении' : `Трасса ${id}`,
      t: (key: string) => translations[key] ?? key, escapeText: (value: string) => value,
      icon: () => '', logo: () => '', riderIllustration: () => '', riderNameplate: () => '',
      musicControls: () => '', button: () => '', controlsWarning: () => '', canResumeRide: () => false,
      tutorial: { persistent: true }, platform: { storagePersistent: true }, keyboard: { enabled: false },
      document: { createElement: () => ({ remove() {} }) },
      ranking: { records: async () => { if (failed) throw new Error('offline'); return [{ track: 11, row: { nickname: 'PolarPuma905', time: 25380 } }]; } }, bindRiderName() {}, fitTrackTitles() {},
      animateRiders: () => [], campaignArt: { riders: new Map() },
    };
    runInNewContext(`${renderCode}\nrenderLevels();`, sandbox);
    await new Promise(resolve => setImmediate(resolve));
    assert.match(accessibleName, /11 · В помещении/);
    assert.match(accessibleName, /00:26\.00/);
    assert.match(accessibleName, failed ? /недоступен|unavailable/ : /PolarPuma905 · 00:25\.38/);
    assert.equal((menu.innerHTML.match(/data-ranking-track=/g) ?? []).length, 10);
    assert.equal((menu.innerHTML.match(/data-level=/g) ?? []).length, 0);
    assert.equal((menu.innerHTML.match(language === 'ru' ? />Моё время<\/span>/g : />My time<\/span>/g) ?? []).length, 1);
    assert.equal((menu.innerHTML.match(language === 'ru' ? />Лидер<\/span>/g : />Leader<\/span>/g) ?? []).length, 1);
    assert.ok(!menu.innerHTML.includes('Пока нет результатов'));
    assert.equal((menu.innerHTML.match(/<option /g) ?? []).length, 10);
    assert.match(menu.innerHTML, /<select id="level-range"/);
    assert.ok(!/data-action="(personal|ranking)"|data-page=|menu-hero|tagline/.test(menu.innerHTML));
    assert.match(menu.innerHTML, /class="course-own">00:26\.00/);
  }
});

test('the detail course picker changes context through track 100 without changing the active attempt', () => {
  const switcher = parsed.statements.find(node => isFunctionDeclaration(node) && node.name?.text === 'switchRankingTrack')!;
  const script = transpileModule(switcher.getText(parsed), { compilerOptions: { target: ScriptTarget.ES2022 } }).outputText;
  const { sandbox: s, focused } = fixture();
  s.session.selectLevel(10);
  s.session.phase = 'finished';
  s.session.openLevels();
  for (const id of [100, 1, 73]) {
    s.menu.dataset.returnToFinish = 'true';
    runInNewContext(`${script}\nswitchRankingTrack(${id});`, s);
    assert.equal(s.rankingTrackId, id);
    assert.equal(s.menuPage, 'ranking');
    assert.equal(s.session.level, 10);
    assert.equal(s.session.phase, 'finished');
    assert.equal(s.menu.dataset.returnToFinish, 'false');
    assert.equal(focused.at(-1), '#ranking-course');
  }
  for (const id of [0, 101, 1.5]) {
    runInNewContext(`${script}\nswitchRankingTrack(${id});`, s);
    assert.equal(s.rankingTrackId, 73);
  }
  s.session.resume();
  runInNewContext(`${script}\nswitchRankingTrack(2);`, s);
  assert.equal(s.rankingTrackId, 73, 'hidden menu cannot switch a race');
});
