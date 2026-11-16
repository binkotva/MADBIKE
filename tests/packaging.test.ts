import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { build } from 'vite';
import { productionPublic } from '../scripts/production-public.mjs';
import { ControlPreferences } from '../src/control-preferences.ts';

const root = fileURLToPath(new URL('..', import.meta.url));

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
      exports: {} as { ControlDialog: new (game: object, prefs: ControlPreferences, apply: (layout: string) => void) => Dialog },
      URLSearchParams, Element: ElementFixture,
      window: { location: { search: `?lang=${language}` } }, navigator: { language },
      document: { documentElement: { lang: '' }, body: { append() {} }, createElement: () => surface },
    };
    runInNewContext(entry.code, sandbox);
    for (const firstChoice of [true, false]) {
      const prefs = new ControlPreferences({ getItem: () => 'classic', setItem() {} });
      const applied: string[] = [];
      const dialog = new sandbox.exports.ControlDialog({ inert: false }, prefs, value => applied.push(value));
      dialog.show(firstChoice, () => {});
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
