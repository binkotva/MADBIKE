import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { build } from 'vite';
import { productionPublic } from '../scripts/production-public.mjs';
import { ControlPreferences } from '../src/control-preferences.ts';
import { readFileSync } from 'node:fs';
import { createSourceFile, isFunctionDeclaration, ScriptTarget, transpileModule } from 'typescript';
import { Records, RIDERS_KEY } from '../src/records.ts';
import { Session, formatTime } from '../src/session.ts';
import { translate, type CopyKey } from '../src/copy.ts';
import { desktopKeyboard, KeyboardContext } from '../src/keyboard-context.ts';

const root = fileURLToPath(new URL('..', import.meta.url));

async function uiEntry(path: string): Promise<string> {
  const result = await build({
    root, configFile: false, envDir: false, publicDir: false, logLevel: 'silent',
    plugins: [{ name: 'isolated-rider-animation', load(id) {
      if (id.endsWith('/loading-rider.ts')) return 'export class LoadingRider {} export const startRiderScene = () => ({ stop() {} });';
      if (id.endsWith('/campaign-art.ts')) return 'export const lockedArt = art => art;';
    } }],
    build: { ssr: path, write: false, emptyOutDir: false, rollupOptions: { output: { format: 'cjs' } } },
  });
  if (Array.isArray(result) || !('output' in result)) throw new Error('Expected one completed build');
  const entry = result.output.find(item => item.type === 'chunk' && item.isEntry);
  if (!entry || entry.type !== 'chunk') throw new Error('Expected UI entry');
  return entry.code;
}

function localeBoundary(language: string) {
  return { URLSearchParams, window: { location: { search: `?lang=${language}` } },
    navigator: { language }, document: { documentElement: { lang: '' } } };
}

function mainUiCode(): string {
  const source = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
  const parsed = createSourceFile('main.ts', source, ScriptTarget.ES2022, true);
  const names = new Set(['renderHud', 'updateRecordsWarnings', 'rewardMarkup', 'musicControls',
    'updateMusicControls', 'controlsWarning', 'keyboardEntry', 'canResumeRide', 'renderLevels']);
  const functions = parsed.statements.filter(node => isFunctionDeclaration(node) && names.has(node.name?.text ?? ''));
  return transpileModule(functions.map(node => node.getText(parsed)).join('\n'), {
    compilerOptions: { target: ScriptTarget.ES2022 },
  }).outputText;
}

test('records-only warning reaches finish, reward, complete and Pause, including late markSeen failure', async () => {
  const uiCode = await uiEntry('src/ui.ts');
  for (const language of ['ru', 'en'] as const) {
    const ui = { exports: {} as Record<string, unknown>, ...localeBoundary(language) };
    runInNewContext(uiCode, ui);
    for (const state of ['finished', 'reward', 'complete', 'paused', 'finished-pause', 'markSeen']) {
      let fail = false;
      const records = new Records(() => ({ getItem: () => null,
        setItem() { if (fail) throw new Error('records only'); } }));
      for (let id = 1; id <= 25; id++) records.finish(id, 100);
      const session = new Session(100);
      session.selectLevel(0);
      session.phase = state === 'complete' ? 'complete' : state === 'paused' ? 'running' : 'finished';
      session.paused = state === 'paused' || state === 'finished-pause';
      const reward = state === 'reward' || state === 'markSeen';
      const warning = { hidden: true };
      const nodes = new Map<string, { hidden: boolean; textContent: string }>();
      const node = () => ({ hidden: false, inert: false, disabled: false, dataset: {}, innerHTML: '',
        className: '', focus() {}, querySelector() { return null; }, querySelectorAll() { return []; } });
      const panel = { ...node(), querySelector(selector: string) {
        if (selector === '#reward-preview' && reward) return {};
        if (selector === '[data-action="music"]' && session.paused) return { setAttribute() {}, textContent: '' };
        return null;
      } };
      const sandbox = {
        ...ui.exports, session, records, keyboard: new KeyboardContext(true), desktopControls: true,
        document: { body: { dataset: {}, classList: { remove() {} } }, querySelectorAll(selector: string) {
          return selector === '.records-retention' && panel.innerHTML.includes('class="records-retention"') ? [warning] : [];
        } },
        controlDialog: { open: false, update() {} }, controlPreferences: { active: 'classic', warning: false },
        tutorial: { persistent: true }, platform: { storagePersistent: true },
        music: { enabled: true, persistent: true, volume: 50 },
        element(id: string) { if (!nodes.has(id)) nodes.set(id, { hidden: false, textContent: '' }); return nodes.get(id); },
        renderTutorialGuidance() {}, formatTime, timeWhole: { data: '' }, timeFraction: { textContent: '' },
        overlayKey: '', riderOpen: false, advertising: { busy: false }, panelRiders: [], menuRiders: [],
        invalidateScene() {}, clock: node(), status: node(), retry: node(), pause: node(), musicButton: node(),
        touch: node(), menu: node(), finishNote: node(), panel, overlay: node(),
        campaignArt: { riders: new Map([[25, {}]]) }, earned: reward ? [25] : [], LOOKS: [{ id: 25 }],
        animateRiders: () => [], tracks: [{ id: 1 }], courseName: () => 'Intro', locale: language,
        t: (key: CopyKey, values?: Record<string, string | number>) => translate(key, language, values),
        escapeText: (text: string) => text,
      };
      if (state === 'markSeen') fail = true;
      runInNewContext(`${mainUiCode()}\nrenderHud();`, sandbox);
      assert.equal((panel.innerHTML.match(/class="records-retention"/g) ?? []).length, 1, `${language}/${state}`);
      assert.equal(warning.hidden, state !== 'markSeen', 'post-markSeen failure is reflected immediately');
      assert.ok(panel.innerHTML.includes(language === 'ru'
        ? 'Прогресс и выбранный скин могут не сохраниться после перезапуска.'
        : 'Progress and your selected look may not be kept after restarting.'));
      const before = panel.innerHTML;
      fail = true;
      records.choose(0);
      assert.equal(records.persistent, false);
      runInNewContext('renderHud(); updateMusicControls();', sandbox);
      assert.equal(panel.innerHTML, before, 'late disclosure must not rebuild the panel or move focus');
      assert.equal(warning.hidden, false);
      if (session.paused) assert.equal(nodes.get('music-storage-warning')?.hidden, true, 'settings warning stays independent');
      assert.equal(records.selected, 0);
      assert.equal(records.completed, 25);
    }
  }
});

test('rider equip keeps focus on its surviving selected row without making it another action', async () => {
  const code = await uiEntry('src/rider-menu.ts');
  for (const language of ['ru', 'en']) {
    const data = new Map<string, string>();
    let fail = false;
    let writes = 0;
    const records = new Records(() => ({ getItem: key => data.get(key) ?? null,
      setItem(key, value) { writes++; if (fail) throw new Error('isolated records failure'); data.set(key, value); } }));
    for (let id = 1; id <= 25; id++) records.finish(id, 100);
    records.choose(0);
    const listeners = new Map<string, (event: object) => void>();
    let focused = '';
    const warning = { hidden: true };
    const surface = {
      hidden: true, innerHTML: '',
      addEventListener(type: string, handler: (event: object) => void) { listeners.set(type, handler); },
      querySelector(selector: string) {
        if (selector === '.records-retention') return warning;
        if (selector === '#rider-preview') return {};
        if (selector === '#rider-title') return { focus() { focused = selector; } };
        const attribute = selector.slice(1, -1);
        const tag = surface.innerHTML.match(new RegExp(`<[^>]*${attribute}[^>]*>`))?.[0];
        if (tag && (tag.startsWith('<button') || tag.includes('tabindex="-1"'))) {
          return { focus() { focused = selector; } };
        }
        return null;
      },
    };
    class ElementFixture {
      dataset: { look: string };
      constructor(id: number) { this.dataset = { look: String(id) }; }
      closest() { return this; }
    }
    const exports = {} as { RiderMenu: new (...args: unknown[]) => { show(): void } };
    runInNewContext(code, { ...localeBoundary(language), exports, Element: ElementFixture });
    const equipped: unknown[] = [];
    const art = { riders: new Map([[0, {}], [25, {}], [50, {}]]) };
    const rider = new exports.RiderMenu(surface, records, art, (value: unknown) => equipped.push(value));
    rider.show();
    fail = true;
    listeners.get('click')!({ target: new ElementFixture(25) });
    assert.equal(records.selected, 25);
    assert.equal(equipped.length, 1);
    assert.equal(focused, '[data-look-id="25"]', 'focus must target an actual focusable post-render row');
    const selected = surface.innerHTML.match(/<div\b[^>]*data-look-id="25"[^>]*>/)?.[0];
    assert.ok(selected?.includes('tabindex="-1"'));
    assert.ok(selected?.includes('aria-current="true"'));
    assert.doesNotMatch(selected!, /data-look=/);
    assert.equal(warning.hidden, false);
    assert.equal((surface.innerHTML.match(/class="records-retention"/g) ?? []).length, 1);
    const beforeLocked = writes;
    listeners.get('click')!({ target: new ElementFixture(50) });
    assert.equal(focused, '[data-look-id="50"]', 'locked preview remains a focusable action, not equip');
    assert.equal(records.selected, 25);
    assert.equal(equipped.length, 1);
    assert.equal(writes, beforeLocked);
    listeners.get('click')!({ target: new ElementFixture(0) });
    assert.equal(focused, '[data-look-id="0"]');
    assert.equal(records.selected, 0);
    assert.equal(equipped.length, 2);
    assert.ok(data.has(RIDERS_KEY), 'old durable save was preserved');
  }
});

test('actual HUD hides desktop pedals in riding and tutorial, not touch after keyboard promotion', () => {
  const code = mainUiCode();
  for (const signals of [
    { maxTouchPoints: 0, fine: true, hover: true, coarse: false },
    { maxTouchPoints: 5, fine: false, hover: false, coarse: true },
    { maxTouchPoints: 10, fine: true, hover: true, coarse: true },
    { maxTouchPoints: undefined, fine: true, hover: true, coarse: false },
    { maxTouchPoints: 0, fine: false, hover: false, coarse: false },
  ]) {
    for (const width of [1440, 375]) {
      for (const learning of [false, true]) {
        const keyboard = new KeyboardContext(true); // Includes sticky promotion on touch/hybrid.
        const session = new Session(100);
        session.selectLevel(0);
        if (learning) session.suspensions.add('tutorial');
        const node = () => ({ hidden: false, inert: false, disabled: false, dataset: {}, innerHTML: '',
          className: '', focus() {}, querySelector() { return null; }, querySelectorAll() { return []; } });
        const touch = node();
        const sandbox = {
          session, keyboard, desktopControls: desktopKeyboard(signals), touch,
          document: { body: { dataset: {}, classList: { remove() {} } }, querySelectorAll() { return []; } },
          window: { innerWidth: width }, controlDialog: { open: false, update() {} },
          controlPreferences: { active: 'classic', warning: false }, records: { persistent: true, selected: 0 },
          tutorial: { persistent: true }, platform: { storagePersistent: true },
          renderTutorialGuidance() {}, formatTime, timeWhole: { data: '' }, timeFraction: { textContent: '' },
          overlayKey: '', riderOpen: false, advertising: { busy: false }, panelRiders: [], menuRiders: [],
          invalidateScene() {}, clock: node(), status: node(), retry: node(), pause: node(), musicButton: node(),
          menu: node(), finishNote: node(), panel: node(), overlay: node(), campaignArt: { riders: new Map() },
          t: (key: CopyKey) => translate(key, 'en'), tutorialMarkup: () => 'tutorial',
          earned: [], animateRiders: () => [], tracks: [{ id: 1 }], courseName: () => 'Intro',
          locale: 'en', logo: () => '', escapeText: (text: string) => text,
        };
        runInNewContext(`${code}\nrenderHud();`, sandbox);
        assert.equal(touch.hidden, desktopKeyboard(signals), JSON.stringify({ signals, width, learning }));
        assert.equal(touch.inert, desktopKeyboard(signals) || learning);
        assert.equal(session.simulating, !learning);
      }
    }
  }
});

test('actual startup capability preserves the isolated touch fixture without making keyboard a device classifier', () => {
  const source = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
  const start = source.indexOf('    try {\n      desktopControls = desktopKeyboard(');
  const end = source.indexOf('    if (keyboard.enabled) controlPreferences.activate();', start);
  assert.ok(start > 0 && end > start);
  const code = transpileModule(source.slice(start, end), { compilerOptions: { target: ScriptTarget.ES2022 } }).outputText;
  for (const touchPoints of [0, 5, undefined]) {
    for (const fixture of [undefined, { keyboard: true }, { keyboard: false }]) {
      const sandbox = { desktopKeyboard, desktopControls: false, keyboard: new KeyboardContext(false), stage: fixture,
        navigator: { maxTouchPoints: touchPoints }, matchMedia: (query: string) => ({ matches: query !== '(any-pointer: coarse)' }) };
      runInNewContext(code, sandbox);
      assert.equal(sandbox.desktopControls, touchPoints === 0 && fixture?.keyboard !== false);
      assert.equal(sandbox.keyboard.enabled, fixture?.keyboard ?? (touchPoints === 0));
    }
  }
  const unavailable = { desktopKeyboard, desktopControls: false, keyboard: new KeyboardContext(false), stage: undefined,
    navigator: { maxTouchPoints: 0 }, matchMedia() { throw new Error('unavailable'); } };
  runInNewContext(code, unavailable);
  assert.equal(unavailable.desktopControls, false);
  assert.equal(unavailable.keyboard.enabled, false);
});

test('credits reveal does not copy; explicit Copy success, rejection fallback and load Retry stay truthful', async () => {
  const code = await uiEntry('src/music-credits.ts');
  for (const hostOwnsEscape of [false, true]) for (const language of ['ru', 'en'] as const) {
    let focusables: NodeFixture[] = [];
    class NodeFixture {
      className = ''; textContent = ''; value = ''; open = true; isConnected = true;
      hidden = false; readOnly = false; type = ''; selected = false;
      modal = false; failShow = false;
      children: NodeFixture[] = [];
      attrs = new Map<string, string>();
      listeners = new Map<string, (event?: object) => void>();
      setAttribute(key: string, value: string) { this.attrs.set(key, value); }
      getAttribute(key: string) { return this.attrs.get(key) ?? null; }
      removeAttribute(key: string) { this.attrs.delete(key); }
      addEventListener(type: string, handler: (event?: object) => void) { this.listeners.set(type, handler); }
      append(...nodes: NodeFixture[]) { this.children.push(...nodes); }
      replaceChildren(...nodes: NodeFixture[]) { this.children = nodes; }
      contains() { return false; }
      querySelector(selector: string) { return this.children.find(node => selector === `.${node.className}`) ?? null; }
      querySelectorAll() { return focusables; }
      focus() { sandbox.document.activeElement = this; }
      showModal() { this.open = true; this.modal = true; }
      show() {
        if (this.failShow) throw new Error('isolated show failure');
        this.open = true; this.modal = false;
      }
      close() { this.open = false; this.listeners.get('close')?.(); }
      select() { this.selected = true; }
      remove() { this.isConnected = false; }
    }
    type Credits = { load(): Promise<void>; prepareLink(link: NodeFixture): void; show(onClose: () => void): void };
    const created: NodeFixture[] = [];
    const copied: string[] = [];
    let reject = false;
    let loads = 0;
    const game = { inert: false };
    const sandbox = {
      ...localeBoundary(language), exports: {} as { MusicCredits: new (hostOwnsEscape?: boolean) => Credits },
      document: { documentElement: { lang: '' }, body: new NodeFixture(), activeElement: null as NodeFixture | null,
        querySelector: () => game,
        createElement() { const node = new NodeFixture(); created.push(node); return node; } },
      navigator: { language, clipboard: { async writeText(url: string) {
        if (reject) throw new Error('denied'); copied.push(url);
      } } },
      fetch: async () => { loads++; throw new Error('isolated credits-load failure'); },
    };
    runInNewContext(code, sandbox);
    const credits = new sandbox.exports.MusicCredits(hostOwnsEscape);
    const rows: NodeFixture[] = [];
    const link = Object.assign(new NodeFixture(), { closest: () => ({ after(row: NodeFixture) { rows.push(row); } }) });
    link.setAttribute('href', 'https://example.test/credit');
    link.setAttribute('target', '_blank');
    credits.prepareLink(link);
    let prevented = false;
    const click = link.listeners.get('click') as unknown as (event: object) => void;
    click({ preventDefault() { prevented = true; } });
    assert.equal(prevented, true);
    assert.equal(link.getAttribute('target'), null);
    assert.deepEqual(copied, []);
    const [address, copyButton, status] = rows[0].children;
    assert.equal(address.value, 'https://example.test/credit');
    assert.equal(address.readOnly, true);
    assert.equal(address.selected, true);
    assert.equal(status.textContent, '');
    assert.equal(copyButton.textContent, translate('credits.copy', language));
    copyButton.listeners.get('click')!();
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.deepEqual(copied, ['https://example.test/credit']);
    assert.equal(status.textContent, translate('credits.copied', language));
    reject = true;
    address.selected = false;
    copyButton.listeners.get('click')!();
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(copied.length, 1);
    assert.equal(status.textContent, translate('credits.select_copy', language));
    assert.equal(address.selected, true);
    await credits.load();
    const retry = created.find(node => node.textContent === translate('credits.retry', language));
    if (!retry) throw new Error('missing actual credits Retry action');
    assert.equal(loads, 1);
    retry.listeners.get('click')!();
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(loads, 2);
    const dialog = created.find(node => node.className === 'credits-dialog')!;
    const back = created.find(node => node.className === 'credits-back')!;
    assert.equal(dialog.listeners.has('cancel'), false, 'never cancel the native Escape request');
    dialog.close();
    for (const previousInert of [false, true]) {
      game.inert = previousInert;
      let returned = 0;
      credits.show(() => returned++);
      credits.show(() => assert.fail('repeated show must not overwrite the return owner'));
      assert.equal(dialog.modal, !hostOwnsEscape, 'Playgama must not install native modal Escape closing');
      assert.equal(game.inert, hostOwnsEscape || previousInert);
      if (hostOwnsEscape) assert.equal(dialog.getAttribute('closedby'), 'none');
      for (const code of ['Escape', '']) for (const repeat of [false, true]) {
        let stopped = false;
        dialog.listeners.get('keydown')!({ code, key: 'Escape', repeat,
          stopPropagation() { stopped = true; }, preventDefault() { assert.fail('Escape was canceled'); } });
        assert.equal(stopped, !hostOwnsEscape);
        assert.equal(dialog.open, true);
        assert.equal(returned, 0);
      }
      if (hostOwnsEscape) {
        focusables = [back, retry];
        for (const shiftKey of [false, true]) {
          (shiftKey ? back : retry).focus();
          let prevented = false;
          dialog.listeners.get('keydown')!({ code: 'Tab', key: 'Tab', shiftKey,
            stopPropagation() {}, preventDefault() { prevented = true; } });
          assert.equal(prevented, true);
          assert.equal(sandbox.document.activeElement, shiftKey ? retry : back);
        }
      }
      back.listeners.get('click')!();
      assert.equal(dialog.open, false, 'visible Back closes the non-native-modal presentation');
      assert.equal(returned, 1);
      assert.equal(game.inert, previousInert, 'restore the independent prior inert owner');
      await new Promise(resolve => setTimeout(resolve, 0));
    }
    if (hostOwnsEscape) {
      game.inert = false;
      dialog.failShow = true;
      assert.throws(() => credits.show(() => assert.fail('failed show returned')), /isolated show failure/);
      assert.equal(game.inert, false, 'failed show cannot strand the background inert');
      dialog.failShow = false;
      credits.show(() => {});
      assert.equal(dialog.open, true, 'failed show leaves the visible entry usable');
      back.listeners.get('click')!();
      assert.equal(game.inert, false);
      await new Promise(resolve => setTimeout(resolve, 0));
    }
    const css = readFileSync(new URL('../src/pixel-ui.css', import.meta.url), 'utf8');
    assert.match(css, /\.credits-dialog button:focus-visible\s*\{\s*outline: 3px solid #efc84a;\s*outline-offset: 3px;/);
  }
});

test('chooser and Settings show both alias maps but only arrows navigate radio choices', async () => {
  const result = await build({
    root, configFile: false, envDir: false, publicDir: false, logLevel: 'silent',
    build: { ssr: 'src/control-dialog.ts', write: false, emptyOutDir: false, rollupOptions: { output: { format: 'cjs' } } },
  });
  if (Array.isArray(result) || !('output' in result)) throw new Error('Expected one completed build');
  const entry = result.output.find(item => item.type === 'chunk' && item.isEntry);
  if (!entry || entry.type !== 'chunk') throw new Error('Expected a built dialog entry');
  for (const language of ['ru', 'en']) {
    const listeners = new Map<string, (event: object) => void>();
    const focused: string[] = [];
    const surface = {
      hidden: true, inert: false, dataset: {}, innerHTML: '', className: '',
      setAttribute() {},
      addEventListener(type: string, handler: (event: object) => void) { listeners.set(type, handler); },
      querySelectorAll() { return []; },
      querySelector(selector: string) {
        return selector === 'h2' || selector.startsWith('[data-layout=')
          ? { focus() { focused.push(selector); } } : null;
      },
    };
    class ElementFixture {
      dataset: Record<string, string>;
      constructor(dataset: Record<string, string>) { this.dataset = dataset; }
      closest() { return this; }
    }
    type Dialog = { show(first: boolean, returned: () => void): void };
    const sandbox = {
      exports: {} as { ControlDialog: new (game: object, prefs: ControlPreferences, apply: (layout: string) => void, hostOwnsEscape?: boolean) => Dialog },
      URLSearchParams, Element: ElementFixture,
      window: { location: { search: `?lang=${language}` } }, navigator: { language },
      document: { documentElement: { lang: '' }, body: { append() {} }, createElement: () => surface },
    };
    runInNewContext(entry.code, sandbox);
    for (const hostOwnsEscape of [false, true]) for (const firstChoice of [true, false]) {
      const prefs = new ControlPreferences({ getItem: () => 'classic', setItem() {} });
      const applied: string[] = [];
      const game = { inert: false };
      const dialog = new sandbox.exports.ControlDialog(game, prefs, value => applied.push(value), hostOwnsEscape);
      dialog.show(firstChoice, () => {});
      for (const repeat of [true, false]) {
        let stopped = false;
        let prevented = false;
        listeners.get('keydown')!({ code: 'Escape', key: 'Escape', repeat,
          stopPropagation() { stopped = true; }, preventDefault() { prevented = true; } });
        assert.equal(stopped, !hostOwnsEscape, 'Playgama chooser/Settings Escape reaches the host');
        assert.equal(prevented, !hostOwnsEscape, 'Playgama never cancels Escape');
        assert.equal(surface.hidden, !hostOwnsEscape && !firstChoice && !repeat);
        assert.equal(game.inert, !surface.hidden);
        if (surface.hidden) dialog.show(firstChoice, () => {});
      }
      const aliases = [...surface.innerHTML.matchAll(/<text\b[^>]*>([WASD])<\/text>/g)]
        .map(match => match[1]);
      assert.deepEqual(aliases, ['W', 'S', 'A', 'D', 'D', 'A', 'S', 'W']);
      assert.equal((surface.innerHTML.match(/<kbd\b/g) ?? []).length, 16, 'two equivalent keycaps per named action');
      assert.equal((surface.innerHTML.match(new RegExp(`class="key-alternative"[^>]*>${language === 'ru' ? 'или' : 'or'}<`, 'g')) ?? []).length, 8);
      assert.doesNotMatch(surface.innerHTML, /key-alias|\/ [WASD]</, 'rejected slash/plain-letter representation is gone');
      const applyLabel = language === 'ru' ? (firstChoice ? 'Подтвердить' : 'Применить') : (firstChoice ? 'Confirm' : 'Apply');
      assert.ok(surface.innerHTML.includes(`data-controls-action="apply">${applyLabel}</button>`));
      if (firstChoice) {
        assert.match(surface.innerHTML, /class="controls-location"/);
        assert.doesNotMatch(surface.innerHTML, /data-controls-action="back"/);
      } else assert.match(surface.innerHTML, /data-controls-action="back"/);
      assert.doesNotMatch(surface.innerHTML, /aria-label="(?:Arrow|Key)/);
      focused.length = 0;
      for (const code of ['KeyW', 'KeyS', 'KeyA', 'KeyD']) {
        listeners.get('keydown')!({ code, target: new ElementFixture({ layout: 'classic' }),
          stopPropagation() {}, preventDefault() { assert.fail('WASD is not radio navigation'); } });
      }
      assert.deepEqual(focused, []);
      assert.deepEqual(applied, []);
      listeners.get('keydown')!({ code: 'ArrowRight', target: new ElementFixture({ layout: 'classic' }),
        stopPropagation() {}, preventDefault() {} });
      assert.deepEqual(focused, ['[data-layout="alternative"]']);
      listeners.get('click')!({ target: new ElementFixture({ controlsAction: 'apply' }) });
      assert.deepEqual(applied, ['alternative']);
      if (!firstChoice) {
        listeners.get('click')!({ target: new ElementFixture({ controlsAction: 'back' }) });
      }
      assert.equal(surface.hidden, true, 'Confirm and Back remain usable without Escape');
      assert.equal(game.inert, false);
    }
  }
});

test('production assets exclude local provenance reports while retaining game assets and licenses', async () => {
  const result = await build({
    root, configFile: false, envDir: false, publicDir: false, logLevel: 'silent',
    plugins: [productionPublic()],
    build: { write: false, emptyOutDir: false },
  });
  if (Array.isArray(result) || !('output' in result)) throw new Error('Expected one completed build');
  const names: string[] = [];
  for (const asset of result.output) {
    if (asset.type !== 'asset') continue;
    names.push(asset.fileName);
    if (/\.(json|html|md|txt|svg)$/.test(asset.fileName)) {
      const text = typeof asset.source === 'string' ? asset.source : new TextDecoder().decode(asset.source);
      assert.ok(!/\/Users\/|web-game-studio|figma\.com\/design\//.test(text), asset.fileName);
    }
  }
  assert.ok(names.includes('art/pixel-v6/fonts/OFL.txt'));
  assert.ok(names.includes('music-credits.html'));
  assert.ok(names.includes('art/city-v2/night-backdrop.png'));
  assert.ok(names.includes('art/production-provenance.json'));
  assert.ok(!names.includes('art/pixel-v6/rig/articulation-study.png'));
});

test('C03 tutorial names four actions with equivalent caps and preserves every arrow cell in both layouts and locales', async () => {
  const result = await build({
    root, configFile: false, envDir: false, publicDir: false, logLevel: 'silent',
    build: { ssr: 'src/ui.ts', write: false, emptyOutDir: false, rollupOptions: { output: { format: 'cjs' } } },
  });
  if (Array.isArray(result) || !('output' in result)) throw new Error('Expected one completed build');
  const entry = result.output.find(item => item.type === 'chunk' && item.isEntry);
  if (!entry || entry.type !== 'chunk') throw new Error('Expected a built UI entry');
  // Frozen source-derived geometry oracle; no private design files needed to run tests.
  const cells: Record<string, number[][]> = {
    ArrowUp: [[16, 5], [13, 8], [16, 8], [19, 8], [10, 11], [13, 11], [16, 11], [19, 11], [22, 11], [16, 14], [16, 17], [16, 20]],
    ArrowDown: [[16, 20], [19, 17], [16, 17], [13, 17], [22, 14], [19, 14], [16, 14], [13, 14], [10, 14], [16, 11], [16, 8], [16, 5]],
    ArrowLeft: [[10, 11], [13, 14], [13, 11], [13, 8], [16, 17], [16, 14], [16, 11], [16, 8], [16, 5], [19, 11], [22, 11], [25, 11]],
    ArrowRight: [[25, 11], [22, 8], [22, 11], [22, 14], [19, 5], [19, 8], [19, 11], [19, 14], [19, 17], [16, 11], [13, 11], [10, 11]],
  };
  for (const language of ['ru', 'en']) {
    // Only i18n's initialization environment is supplied; real production markup runs below.
    const sandbox = {
      exports: {} as { tutorialMarkup: (layout: string) => string },
      URLSearchParams,
      window: { location: { search: `?lang=${language}` } },
      navigator: { language }, document: { documentElement: { lang: '' } },
    };
    runInNewContext(entry.code, sandbox);
    for (const [layout, order] of Object.entries({
      classic: ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'],
      alternative: ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'],
    })) {
      const markup = sandbox.exports.tutorialMarkup(layout);
      const aliases = [...markup.matchAll(/<text\b[^>]*>([WASD])<\/text>/g)]
        .map(match => match[1]);
      assert.deepEqual(aliases, layout === 'classic' ? ['W', 'S', 'A', 'D'] : ['D', 'A', 'S', 'W']);
      assert.match(markup, language === 'ru' ? /Стрелка вверх или W/ : /Up arrow or W/);
      assert.equal((markup.match(/<kbd\b/g) ?? []).length, 8);
      assert.equal((markup.match(/class="tutorial-row"/g) ?? []).length, 4);
      const labels = [...markup.matchAll(/class="tutorial-action">([^<]+)</g)].map(match => match[1]);
      assert.deepEqual(labels, language === 'ru'
        ? ['Газ', 'Тормоз', 'Наклон назад', 'Наклон вперёд'] : ['Accelerate', 'Brake', 'Lean back', 'Lean forward']);
      const layoutName = language === 'ru' ? (layout === 'classic' ? 'Классическое' : 'Альтернативное')
        : (layout === 'classic' ? 'Classic' : 'Alternative');
      assert.ok(markup.includes(`class="tutorial-layout">${layoutName}</p>`));
      assert.equal((markup.match(new RegExp(`class="key-alternative"[^>]*>${language === 'ru' ? 'или' : 'or'}<`, 'g')) ?? []).length, 4);
      assert.match(markup, /class="tutorial-touch"><p>.+<\/p><p>.+<\/p><\/div>/);
      assert.match(markup, /data-action="begin"/);
      assert.doesNotMatch(markup, /key-alias|\/ [WASD]</);
      const keys = [...markup.matchAll(/<kbd class="arrow-key"[^>]*>(.*?)<\/kbd>/gs)].map(match => match[1]!);
      assert.equal(keys.length, 4);
      keys.forEach((key, index) => {
        assert.doesNotMatch(key, /<img\b|<image\b|<path\b|[↑↓←→]/, `${language}/${layout}/${order[index]}`);
        assert.match(key, /viewBox="0 0 36 28"/);
        assert.match(key, /fill="#09151F" stroke="none"/);
        assert.match(key, /aria-hidden="true"/);
        const actual = [...key.matchAll(/<rect x="(\d+)" y="(\d+)" width="3" height="3"\s*\/>/g)]
          .map(match => [Number(match[1]), Number(match[2])]);
        assert.deepEqual(actual, cells[order[index]!]);
      });
    }
  }
});
