import assert from 'node:assert/strict';
import test from 'node:test';
import { loadChapterEnvironment } from '../src/campaign-art.ts';

test('the first chapter loads one snow valley with its own tread, cliff and alpine weather', async t => {
  class ImageFixture {
    width = 1;
    height = 1;
    src = '';
    async decode() {}
  }
  const pixels = () => ({ data: new Uint8ClampedArray(4) });
  const context = { drawImage() {}, getImageData: pixels, createImageData: pixels };
  const globals = { Image: ImageFixture, document: { createElement: () => ({ getContext: () => context }) } };
  for (const [key, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original);
      else Reflect.deleteProperty(globalThis, key);
    });
  }

  const valley = await loadChapterEnvironment(0);
  const pass = await loadChapterEnvironment(2);
  assert.equal(valley.background.src, pass.background.src);
  assert.equal(valley.near?.src, pass.near?.src);
  assert.match(valley.background.src, /alpine-background\.webp$/);
  assert.match(valley.roadArt!.body!.src, /snow-valley-body\.png$/);
  assert.match(valley.roadArt!.ledge.src, /snow-valley-ledge\.png$/);
  assert.match(pass.roadArt!.body!.src, /alpine-body\.png$/);
  assert.equal(valley.groundCover, 'snow');
  assert.equal(valley.life?.theme, 'alpine');
  assert.equal(valley.cedar, undefined);
  assert.equal(valley.opening, undefined);
  assert.equal(valley.paintedSite, undefined);
});
