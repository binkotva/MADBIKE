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

test('global Top 10 uses the visible chapter and retains a selected track within it', () => {
  const { sandbox: s, run } = fixture();
  s.page = 1;
  run('ranking');
  assert.equal(s.rankingTrackId, 11, 'new player browsing chapter 11–20 does not get track 1');
  s.menuPage = 'tracks';
  s.rankingTrackId = 17;
  run('ranking');
  assert.equal(s.rankingTrackId, 17);
  s.session.selectLevel(15);
  s.session.openLevels();
  s.rankingTrackId = 1;
  run('ranking');
  assert.equal(s.rankingTrackId, 16, 'current attempt in chapter supplies the context');
});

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
  s.rankingTrackId = 73;
  s.menu.dataset.returnToFinish = 'true';
  run('rank-tracks');
  assert.equal(s.page, 7);
  assert.equal(s.menuPage, 'personal');
  assert.equal(s.menu.dataset.returnToFinish, 'false');
  assert.equal(focused.at(-1), '[data-ranking-track="73"]');
  s.menuPage = 'ranking';
  s.rankingOrigin = 'personal';
  s.rankingReturnTrack = 73;
  s.savedTrackPosition = s.trackPosition();
  run('rank-back');
  assert.equal(s.menuPage, 'personal');
  assert.equal(focused.at(-1), '[data-ranking-track="73"]');
});

test('record table has one header and one ranking control per track; play selector keeps separate actions', async () => {
  const render = parsed.statements.find(node => isFunctionDeclaration(node) && node.name?.text === 'renderLevels')!;
  const renderCode = transpileModule(render.getText(parsed), { compilerOptions: { target: ScriptTarget.ES2022 } }).outputText;
  for (const mode of ['personal', 'tracks']) {
    const list = { isConnected: true, setAttribute() {}, querySelector() { return null; } };
    const menu = { dataset: {}, innerHTML: '', querySelector(selector: string) { return selector === '.level-list' ? list : null; } };
    const translations: Record<string, string> = { 'tracks.column': 'Трасса', 'tracks.personal': 'Рекорды', 'tracks.world': 'Топ-10' };
    const sandbox = {
      menu, menuPage: mode, page: 1, menuRiders: [], locale: 'ru',
      tracks: Array.from({ length: 100 }, (_, i) => ({ id: i + 1 })), nextRide: () => 10,
      records: { canPlay: () => true, get: (id: number) => id === 11 ? 25380 : undefined,
        hasCompleted: (id: number) => id === 11, completed: 1, persistent: true, selected: 0 },
      formatTime: () => '00:25.38', courseName: (id: number) => id === 11 ? 'В помещении' : `Трасса ${id}`,
      t: (key: string) => translations[key] ?? key, escapeText: (value: string) => value,
      icon: () => '', logo: () => '', riderIllustration: () => '', riderNameplate: () => '',
      button: () => '', controlsWarning: () => '', canResumeRide: () => false,
      tutorial: { persistent: true }, platform: { storagePersistent: true }, keyboard: { enabled: false },
      ranking: { records: async () => [] }, bindRiderName() {}, fitTrackTitles() {},
      animateRiders: () => [], campaignArt: { riders: new Map() },
    };
    runInNewContext(`${renderCode}\nrenderLevels();`, sandbox);
    await Promise.resolve();
    assert.equal((menu.innerHTML.match(/data-ranking-track=/g) ?? []).length, 10);
    assert.equal((menu.innerHTML.match(/data-level=/g) ?? []).length, mode === 'personal' ? 0 : 10);
    assert.equal((menu.innerHTML.match(/Моё время/g) ?? []).length, mode === 'personal' ? 1 : 0);
    assert.equal((menu.innerHTML.match(/<span>Лидер<\/span>/g) ?? []).length, 1);
    assert.ok(!menu.innerHTML.includes('Пока нет результатов'));
    if (mode === 'personal') assert.match(menu.innerHTML, /class="course-own">00:25\.38/);
  }
});
