import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { loadChapterEnvironment } from '../src/campaign-art.ts';

test('campaign chapters load matching panoramas, roads, registered landmarks and atmosphere', async t => {
  class ImageFixture {
    width = 1;
    height = 1;
    src = '';
    async decode() {
      const url = this.src.startsWith('file:') ? new URL(this.src) : new URL('../public' + this.src, import.meta.url);
      assert.ok(existsSync(url), this.src);
    }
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

  const chapters = ['snow-valley', 'canyon', 'alpine', 'coast', 'quarry', 'volcanic', 'autumn', 'city', 'glacier', 'dawn'];
  const siteTracks = [undefined, 12, undefined, 37, 42, 51, 61, 75, undefined, 96];
  const environments = await Promise.all(chapters.map((_, chapter) => loadChapterEnvironment(chapter)));
  for (const [chapter, name] of chapters.entries()) {
    const env = environments[chapter];
    const road = env.roadArt!;
    assert.ok(road.ledge.src.endsWith('/' + name + '-ledge.png'));
    assert.equal(road.site?.trackId, siteTracks[chapter]);
    if (road.site) assert.ok(road.site.image.src.endsWith('/' + name + '-site.png'));
    assert.equal(env.courseMaterial?.trackId, name === 'canyon' ? 14 : undefined);
    if (env.courseMaterial) assert.ok(env.courseMaterial.image.src.endsWith('/canyon-14-detail.png'));
    assert.equal(Boolean(env.distantHaze), name === 'canyon' || name === 'quarry');
    assert.equal(Boolean(env.distantHaze?.ramp), name === 'quarry');
    assert.equal(env.groundCover === 'snow', ['snow-valley', 'alpine', 'glacier'].includes(name));
    if (name === 'city') {
      assert.equal(road.body, undefined);
      assert.ok(env.background.src.endsWith('/city-v2/night-backdrop.png'));
      assert.ok(env.city?.road?.src.endsWith('/city-v2/night-road.png'));
      assert.ok(env.city?.supports?.src.endsWith('/city-steel.png'));
    } else {
      const panorama = name === 'snow-valley' ? 'alpine' : name;
      assert.ok(road.body!.src.endsWith('/' + name + '-body.png'));
      assert.ok(env.background.src.endsWith('/' + panorama + '-background.webp'));
      assert.ok(env.near!.src.endsWith('/' + panorama + '-near.webp'));
      assert.equal(env.life?.theme, panorama);
    }
  }
  const valley = environments[0], pass = environments[2];
  assert.equal(valley.background.src, pass.background.src);
  assert.equal(valley.near?.src, pass.near?.src);
  assert.equal(valley.cedar, undefined);
  assert.equal(valley.opening, undefined);
});
