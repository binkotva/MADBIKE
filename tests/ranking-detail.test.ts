import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createSourceFile, isFunctionDeclaration, ScriptTarget, transpileModule } from 'typescript';

const source = readFileSync(new URL('../src/leaderboard-ui.ts', import.meta.url), 'utf8');
const parsed = createSourceFile('leaderboard-ui.ts', source, ScriptTarget.ES2022, true);
const declaration = parsed.statements.find(node => isFunctionDeclaration(node) && node.name?.text === 'showRanking')!;
const code = transpileModule(declaration.getText(parsed).replace('export ', ''), { compilerOptions: { target: ScriptTarget.ES2022 } }).outputText;

class Node {
  innerHTML = ''; textContent = ''; className = ''; hidden = false; disabled = false; isConnected = true;
  value = ''; selected = false; style = {}; children: Node[] = []; attributes = new Map<string, string>();
  nodes = new Map<string, Node>(); onclick?: () => void;
  get childElementCount() { return this.children.length; }
  querySelector(selector: string): Node {
    if (!this.nodes.has(selector)) this.nodes.set(selector, new Node());
    return this.nodes.get(selector)!;
  }
  setAttribute(key: string, value: string) { this.attributes.set(key, value); }
  append(node: Node) { this.children.push(node); }
  replaceChildren(...nodes: Node[]) { this.children = nodes; }
  focus() {}
}

async function render(state: 'normal' | 'pending' | 'confirmed' | 'error', language = 'ru', fromFinish = false, view = 'ranking', hasBest = true) {
  const menu = new Node();
  const calls: boolean[] = [];
  const sandbox = {
    menu, locale: language, initialTrack: 11, records: { get: (id: number) => hasBest && id === 11 ? 26000 : undefined }, fromFinish, view,
    document: { createElement: () => new Node() },
    t: (key: string) => key === 'tracks.personal' ? (language === 'ru' ? 'Рекорды' : 'Records') : language === 'ru' ? 'Топ-10' : 'Top 10', icon: () => '',
    courseName: (id: number) => `Course ${id}`, formatTime: (value: number) => String(value),
    loadDecorativeCity: async () => null,
    ranking: {
      async rows(_id: number, options: { retryPending: boolean }) {
        calls.push(options.retryPending);
        if (state === 'error') throw new Error('offline');
        return state === 'normal' ? [{ nickname: '<Long & rider name>', time: 25380 }] : [];
      },
      submissionState: () => state,
    },
  };
  runInNewContext(`${code}\nshowRanking(menu, ranking, initialTrack, records, view, fromFinish);`, sandbox);
  await new Promise(resolve => setImmediate(resolve));
  return { node: menu.children[0], calls };
}

test('Top 10 opens inside Records, offers all 100 courses, and one named start', async () => {
  for (const locale of ['ru', 'en']) {
    const { node } = await render('normal', locale);
    const picker = node.querySelector('#ranking-course');
    assert.equal(picker.children.length, 100);
    assert.equal(picker.children.find(option => option.selected)?.value, '11');
    assert.equal(picker.children.at(-1)?.value, '100');
    assert.match(node.innerHTML, locale === 'ru' ? />Рекорды<\/h2>/ : />Records<\/h2>/);
    assert.equal((node.innerHTML.match(/data-level=/g) ?? []).length, 1);
    assert.match(node.querySelector('.rank-ride').attributes.get('aria-label')!, /11 · Course 11/);
    assert.equal(node.querySelector('.rank-rows').children[0].querySelector('b').textContent, '<Long & rider name>');
    assert.equal(node.querySelector('.rank-refresh').hidden, true);
    assert.ok(!node.innerHTML.includes('rank-next'));
  }
});

test('retry appears only for failed loading, pending submission or a confirmed result awaiting its table', async () => {
  for (const state of ['pending', 'confirmed', 'error'] as const) {
    const { node, calls } = await render(state);
    const recovery = node.querySelector('.rank-refresh');
    assert.equal(recovery.hidden, false);
    assert.equal(recovery.disabled, false);
    recovery.onclick!();
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(calls, [false, true], 'explicit recovery also retries a pending submission');
  }
  const { node } = await render('normal', 'ru', true);
  assert.match(node.innerHTML, /data-action="rank-back"/);
  assert.ok(!node.innerHTML.includes('data-action="rank-tracks"'), 'finish context has one return control');
});

test('personal records show only saved bests and never require an online request', async () => {
  for (const hasBest of [true, false]) {
    const { node, calls } = await render('error', 'ru', false, 'personal', hasBest);
    assert.match(node.innerHTML, /value="personal" checked/);
    assert.ok(!node.innerHTML.includes('id="ranking-course"'));
    assert.deepEqual(calls, []);
    const rows = node.querySelector('.rank-rows').children;
    assert.equal(rows.length, hasBest ? 1 : 0);
    assert.equal(node.querySelector('.rank-state').hidden, hasBest);
    if (hasBest) {
      assert.equal(rows[0].querySelector('b').textContent, 'Course 11');
      assert.match(rows[0].innerHTML, /26000/);
    }
  }
});
