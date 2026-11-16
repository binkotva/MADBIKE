import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareStage, parseStageConfig } from '../src/dev/controls-stage.ts';
import { Platform } from '../src/platform.ts';
import { ControlPreferences } from '../src/control-preferences.ts';
import { CONTROL_LAYOUT_KEY, layoutHintValues } from '../src/control-layout.ts';
import { translate } from '../src/copy.ts';

const query = '?qa=controls01&case=unit&input=keyboard&choice=absent&retention=local&lang=en';
function isolatedMemory() {
  const values = new Map<string, string>([['gravity:owner-sentinel', 'unchanged']]);
  const accessed: string[] = [];
  const storage: Storage = {
    get length() { return values.size; },
    key: index => [...values.keys()][index] ?? null,
    clear() { throw new Error('Broad cleanup is forbidden'); },
    getItem(key) { accessed.push(key); return values.get(key) ?? null; },
    setItem(key, value) { accessed.push(key); values.set(key, value); },
    removeItem(key) { accessed.push(key); values.delete(key); },
  };
  return { values, accessed, storage };
}

test('isolated entry uses real Platform boot and durable namespace, preserving owner data', async () => {
  const memory = isolatedMemory();
  const fixture = prepareStage(query, () => memory.storage)!;
  const platform = new Platform(() => {}, () => {}, 'local', () => {}, fixture.boot);
  assert.equal(await platform.initialize(), undefined);
  const boot = await platform.boot(() => { throw new Error('Owner storage must not be opened'); });
  const preferences = new ControlPreferences(boot.storage());
  assert.equal(preferences.active, null);
  preferences.apply('alternative');
  const reopened = prepareStage(query.replace('keyboard', 'touch'), () => memory.storage)!;
  assert.equal(new ControlPreferences(await reopened.boot()).active, 'alternative');
  assert.equal(reopened.keyboard, false);
  assert.equal(memory.values.get('gravity:owner-sentinel'), 'unchanged');
  assert.equal(memory.accessed.every(key => key === 'madbike:qa:controls01:unit:v1'), true);
  platform.dispose();
});

test('invalid setup fails closed before storage; ordinary entry has no fixture', async () => {
  assert.equal(prepareStage('?lang=ru', () => { throw new Error('must not open'); }), undefined);
  for (const suffix of ['&case=second', '&bogus=1', '&reset=0', '&boot=other']) {
    const fixture = prepareStage(query + suffix, () => { throw new Error('must not open'); })!;
    await assert.rejects(fixture.boot, /Invalid QA configuration/);
  }
  assert.throws(() => parseStageConfig(query.replace('case=unit', 'case=../owner')));
  const fixture = prepareStage(query + '&boot=fail', () => { throw new Error('must not open'); })!;
  await assert.rejects(fixture.boot, /authoritative boot failure/);
  assert.throws(() => new Platform(() => {}, () => {}, 'crazygames', () => {}, fixture.boot));
});

test('explicit reset/cleanup affects exactly its namespace; malformed durable data blocks', async () => {
  const memory = isolatedMemory();
  const namespace = parseStageConfig(query)!.namespace;
  memory.values.set(namespace, 'not-json');
  await assert.rejects(prepareStage(query, () => memory.storage)!.boot);
  const reset = await prepareStage(query + '&reset=1', () => memory.storage)!.boot();
  assert.equal(reset.getItem(CONTROL_LAYOUT_KEY), null);
  await assert.rejects(prepareStage(query + '&cleanup=1', () => memory.storage)!.boot, /namespace removed/);
  assert.equal(memory.values.has(namespace), false);
  assert.equal(memory.values.get('gravity:owner-sentinel'), 'unchanged');
});

test('isolated reject preserves an older durable choice and unconfirmed uses real adapter warning', async () => {
  const memory = isolatedMemory();
  const rejected = prepareStage(query.replace('choice=absent', 'choice=classic').replace('retention=local', 'retention=reject'), () => memory.storage)!;
  const preferences = new ControlPreferences(await rejected.boot());
  preferences.apply('alternative');
  assert.equal(preferences.active, 'alternative');
  assert.equal(preferences.warning, true);
  const reopened = new ControlPreferences(await rejected.boot());
  assert.equal(reopened.active, 'classic');
  const unconfirmed = prepareStage(query.replace('case=unit', 'case=unconfirmed').replace('retention=local', 'retention=unconfirmed'), () => memory.storage)!;
  const storage = await unconfirmed.boot();
  const next = new ControlPreferences(storage);
  next.apply('alternative');
  await storage.flush?.();
  assert.equal(next.warning, true);
});

test('isolated pending transport keeps newest intent and explicit release drains real journal', async () => {
  const memory = isolatedMemory();
  const fixture = prepareStage(query.replace('retention=local', 'retention=pending'), () => memory.storage)!;
  const storage = await fixture.boot();
  const preferences = new ControlPreferences(storage);
  preferences.apply('classic'); preferences.apply('alternative');
  assert.equal(preferences.warning, true);
  fixture.release();
  await storage.flush?.();
  assert.equal(preferences.active, 'alternative');
  assert.equal(preferences.warning, false);
  const reopened = new ControlPreferences(await fixture.boot());
  assert.equal(reopened.active, 'alternative');
});

test('RU and EN guidance is generated from the same keyboard mapping, not touch labels', () => {
  for (const language of ['ru', 'en'] as const) {
    const or = language === 'ru' ? 'или' : 'or';
    assert.deepEqual(layoutHintValues('classic', language), {
      gas: `↑ ${or} W`, brake: `↓ ${or} S`, back: `← ${or} A`, forward: `→ ${or} D`,
    });
    assert.deepEqual(layoutHintValues('alternative', language), {
      gas: `→ ${or} D`, brake: `← ${or} A`, back: `↓ ${or} S`, forward: `↑ ${or} W`,
    });
    assert.equal(translate('layout.entry', language), language === 'ru' ? 'Управление' : 'Controls');
    assert.equal(translate('layout.entry', language), translate('layout.title', language));
    assert.equal(translate('layout.choose', language), language === 'ru' ? 'Выберите управление' : 'Choose controls');
    for (const [key, ru, en] of [
      ['layout.classic', 'Классическое', 'Classic'],
      ['layout.alternative', 'Альтернативное', 'Alternative'],
    ] as const) {
      const name = translate(key, language);
      const expected = language === 'ru' ? ru : en;
      assert.equal(name, expected);
      assert.equal(translate('layout.active', language, { name }), `${language === 'ru' ? 'Сейчас' : 'Active'}: ${expected}`);
    }
    const values = layoutHintValues('alternative', language);
    assert.match(translate('tutorial.gas_key', language, values), new RegExp(`→ ${or} D`));
    assert.match(translate('tutorial.lean_key', language, values), new RegExp(`↓ ${or} S`));
    assert.match(translate('tutorial.lean_key', language, values), new RegExp(`↑ ${or} W`));
    assert.doesNotMatch(translate('tutorial.lean_key', language, values), /\{|\//);
    assert.match(translate('tutorial.keyboard', language, values), new RegExp(`→ ${or} D`));
  }
});
