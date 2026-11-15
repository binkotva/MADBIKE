import test from 'node:test';
import assert from 'node:assert/strict';

Object.defineProperty(globalThis, 'window', { value: { location: { search: '?lang=ru' } }, configurable: true });
Object.defineProperty(globalThis, 'document', { value: { documentElement: { lang: '' } }, configurable: true });

test('SDK language overrides browser/query on the portal; undefined SDK language preserves local preview', async () => {
  const i18n = await import('../src/i18n.ts');
  assert.equal(i18n.locale, 'ru');
  i18n.setPlatformLanguage(undefined);
  assert.equal(i18n.locale, 'ru');
  i18n.setPlatformLanguage('en');
  assert.equal(i18n.locale, 'en');
  assert.equal(document.documentElement.lang, 'en');
  assert.equal(i18n.t('loading.title'), 'Loading game');
  i18n.setPlatformLanguage('ru');
  assert.equal(i18n.locale, 'ru');
  assert.equal(document.documentElement.lang, 'ru');
  i18n.setPlatformLanguage('fr');
  assert.equal(i18n.locale, 'en');
});
