import test from 'node:test';
import assert from 'node:assert/strict';
import { Music, VOLUME_KEY, type MusicPort } from '../src/music.ts';
import { soundtrack } from '../src/soundtrack.ts';

function fixture(saved?: string) {
  const events: string[] = [];
  const values = new Map(saved === undefined ? [] : [['gravity:music:enabled:v1', saved]]);
  const listeners = new Map<string, () => void>();
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
  const audio: MusicPort & { ended: boolean; error: { code: number } | null } = {
    src: '', volume: 1, loop: false, preload: 'auto', ended: false, error: null,
    async play() { events.push(`play:${this.src}`); },
    pause() { events.push('pause'); },
    load() { this.ended = false; this.error = null; events.push(`load:${this.src}`); },
    addEventListener(type, listener) { listeners.set(type, listener); },
  };
  const playlist = (chapter: number) => soundtrack[chapter].map(id => `${id}.m4a`);
  const music = new Music(audio, playlist, () => storage);
  const end = () => { audio.ended = true; listeners.get('ended')?.(); };
  const fail = () => { audio.error = { code: 3 }; listeners.get('error')?.(); };
  return { audio, events, music, end, fail, storage, playlist };
}
const flush = () => new Promise(resolve => setImmediate(resolve));

test('new users start enabled, but neither fetch nor play before a trusted gesture and active race', () => {
  const { audio, events, music } = fixture();
  assert.equal(music.enabled, true);
  assert.equal(audio.preload, 'none');
  music.update(0, 0, true);
  music.activate();
  assert.equal(events.filter(event => /^(load|play):/.test(event)).length, 0);
  music.update(0, 0, false);
  assert.deepEqual(events.slice(-2), ['load:sappheiros-lights.m4a', 'play:sappheiros-lights.m4a']);
});

test('saved mute survives gestures and controller recreation; unavailable storage is nonfatal', () => {
  const { music, events, audio, storage, playlist } = fixture('false');
  music.update(0, 0, false);
  music.activate();
  assert.equal(music.enabled, false);
  assert.equal(events.some(event => event.startsWith('play')), false);
  music.toggle();
  assert.equal(new Music(audio, playlist, () => storage).enabled, true);
  music.toggle();
  assert.equal(new Music(audio, playlist, () => storage).enabled, false);
  const unavailable = new Music(audio, playlist, () => { throw new Error('storage denied'); });
  assert.equal(unavailable.enabled, true);
  assert.doesNotThrow(() => unavailable.toggle());
});

test('retry, within-location progression and suspensions retain source and playback position', () => {
  const { music, events } = fixture();
  music.update(0, 0, false);
  music.activate();
  for (let i = 0; i < 3; i++) {
    music.update(1000, 0, false);
    music.update(0, 0, true);
    music.update(0, 0, false);
  }
  assert.equal(events.filter(event => event.startsWith('load')).length, 1);
  assert.equal(events.filter(event => event.startsWith('play')).length, 4);
});

test('location fade stops the old recording before loading only the final destination', () => {
  const { music, events, audio } = fixture();
  music.update(0, 0, false);
  music.activate();
  music.update(100, 1, false);
  assert.ok(audio.volume < .6);
  music.update(200, 9, false);
  assert.deepEqual(events.slice(-3), ['pause', 'load:sappheiros-embrace.m4a', 'play:sappheiros-embrace.m4a']);
  assert.equal(events.some(event => event.includes('dune')), false);
  music.update(0, 9, true);
  assert.equal(audio.volume, .6);
});

test('natural ends cycle both paired locations and repeat single-track locations', () => {
  for (const chapter of [0, 1, 9]) {
    const { music, audio, playlist, end } = fixture();
    music.update(0, chapter, false);
    music.activate();
    end();
    assert.equal(audio.src, playlist(chapter)[1] ?? playlist(chapter)[0]);
    end();
    assert.equal(audio.src, playlist(chapter)[0]);
  }
});

test('autoplay denial waits for a new gesture without reporting damaged music or retrying each frame', async () => {
  const { audio, music } = fixture();
  let calls = 0;
  audio.play = async () => { calls++; throw new DOMException('Gesture required', 'NotAllowedError'); };
  music.update(0, 0, false);
  music.activate();
  await flush();
  for (let i = 0; i < 100; i++) music.update(20, 0, false);
  music.update(0, 0, true);
  music.update(0, 0, false);
  assert.equal(calls, 1);
  assert.equal(music.failed, false);
  music.activate();
  await flush();
  assert.equal(calls, 2);
});

test('decode failure tries the other track once, then exposes unavailable without retry loops', () => {
  const { music, events, fail } = fixture();
  music.update(0, 0, false);
  music.activate();
  fail();
  assert.equal(events.at(-1), 'play:in-the-zone.m4a');
  fail();
  assert.equal(music.failed, true);
  for (let i = 0; i < 100; i++) music.update(20, 0, false);
  music.update(0, 0, true);
  music.update(0, 0, false);
  assert.equal(events.filter(event => event.startsWith('load')).length, 2);
  music.update(0, 1, false);
  assert.equal(music.failed, false);
  assert.equal(events.at(-1), 'play:alex-productions-ambient-beat-dune.m4a');
});

test('old rejected playback promises cannot fail a new location or revive muted music', async () => {
  const { music, audio, events } = fixture();
  let rejectOld: (reason: Error) => void = () => {};
  audio.play = () => new Promise<void>((_resolve, reject) => { rejectOld = reject; });
  music.update(0, 0, false);
  music.activate();
  const reject = rejectOld;
  audio.play = async () => { events.push(`play:${audio.src}`); };
  music.update(300, 1, false);
  music.toggle();
  reject(new Error('late media failure'));
  await flush();
  assert.equal(music.failed, false);
  assert.equal(music.enabled, false);
  assert.equal(events.at(-1), 'pause');
});

test('the accepted location mapping contains all 12 distinct recordings and no location 11', () => {
  assert.equal(soundtrack.length, 10);
  assert.equal(new Set(soundtrack.flat()).size, 12);
  assert.equal(soundtrack[0].length, 2);
  assert.equal(soundtrack[9].length, 2);
});


test('saved volume stays independent of mute, suspensions and chapter fades', () => {
  for (const value of [0, 1, 30, 60, 100]) {
    const { music, audio, storage, playlist, events } = fixture();
    music.update(0, 0, true);
    music.activate();
    music.setVolume(value);
    assert.equal(audio.volume, value / 100);
    assert.equal(events.some(event => event.startsWith('play')), false);
    music.toggle();
    music.setVolume(value);
    assert.equal(music.enabled, false);
    const restored = new Music(audio, playlist, () => storage);
    assert.equal(restored.volume, value);
    assert.equal(restored.enabled, false);
    music.toggle();
    music.update(0, 0, false);
    music.update(150, 1, false);
    assert.equal(audio.volume, value / 200);
    music.setVolume(value);
    assert.equal(audio.volume, value / 200, 'changing volume preserves fade factor');
    music.update(150, 1, false);
    assert.equal(audio.volume, value / 100);
    music.update(0, 1, true);
    music.update(0, 1, false);
    assert.equal(audio.volume, value / 100);
  }
});

test('volume validates saved data and stays usable when persistence fails', () => {
  const { music, audio, storage, playlist } = fixture();
  for (const invalid of ['', 'garbage', 'Infinity', '-1', '101', '2.5']) {
    storage.setItem(VOLUME_KEY, invalid);
    assert.equal(new Music(audio, playlist, () => storage).volume, 60);
  }
  music.setVolume(NaN);
  assert.equal(music.volume, 60);
  music.setVolume(102);
  assert.equal(music.volume, 100);
  const denied = new Music(audio, playlist, () => { throw new Error('storage denied'); });
  denied.setVolume(30);
  assert.equal(denied.volume, 30);
  assert.equal(audio.volume, .3);
  assert.equal(denied.persistent, false);
});
