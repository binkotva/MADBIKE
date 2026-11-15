import test from 'node:test';
import assert from 'node:assert/strict';
import { MediaMusic } from '../src/media-music.ts';
import { Music, VOLUME_KEY } from '../src/music.ts';

const flush = () => new Promise(resolve => setImmediate(resolve));

function fixture() {
  const calls: string[] = [];
  const listeners = new Map<string, () => void>();
  const media = {
    src: '', loop: false, preload: 'none', ended: false, error: null, currentTime: 12,
    get volume() { return 1; },
    set volume(_value: number) { /* Simulate iPhone ignoring element volume. */ },
    setAttribute: (_name: string, value: string) => { media.preload = value; },
    play: async () => { calls.push('play'); },
    pause: () => { calls.push('pause'); },
    load: () => { calls.push('load'); },
    addEventListener: (type: string, listener: () => void) => listeners.set(type, listener),
  };
  const gain = { gain: { value: 1 }, connect: () => calls.push('gain.connect'), disconnect: () => calls.push('gain.disconnect') };
  const source = { connect: () => calls.push('source.connect'), disconnect: () => calls.push('source.disconnect') };
  const context = {
    createGain: () => gain,
    createMediaElementSource: () => source,
    destination: {},
    resume: async () => { calls.push('resume'); },
    close: async () => { calls.push('close'); },
  };
  // Narrow test doubles implement only the browser members used by the adapter.
  const port = new MediaMusic(media as HTMLAudioElement, () => {
    calls.push('context');
    return context as AudioContext;
  });
  const values = new Map<string, string>();
  const music = new Music(port, chapter => [`track-${chapter}`], () => ({
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => { values.set(key, value); },
  }));
  return { port, music, media, context, gain, calls, values };
}

test('volume-ignoring media still has zero, intermediate and full effective amplitude', async () => {
  const { music, port, media, gain, calls, values } = fixture();
  music.update(0, 0, true);
  music.activate();
  assert.equal(calls.includes('context'), false);
  music.setVolume(0);
  music.update(0, 0, false);
  assert.deepEqual(calls.slice(-2), ['resume', 'play']);
  await flush();
  for (const value of [0, 1, 30, 60, 100]) {
    music.setVolume(value);
    assert.equal(media.volume, 1);
    assert.equal(gain.gain.value * media.volume, value / 100);
    assert.equal(values.get(VOLUME_KEY), String(value));
  }
  music.update(150, 1, false);
  assert.equal(gain.gain.value, .5);
  music.setVolume(30);
  assert.equal(gain.gain.value, .15);
  music.update(150, 1, false);
  await flush();
  assert.equal(gain.gain.value, .3);
  assert.equal(calls.filter(value => value === 'context').length, 1);
  music.update(0, 1, true);
  assert.equal(gain.gain.value, 0);
  music.setVolume(60);
  assert.equal(gain.gain.value, 0);
  assert.equal(media.currentTime, 12);
  music.update(0, 1, false);
  await flush();
  assert.equal(gain.gain.value, .6);
  music.toggle();
  assert.equal(gain.gain.value, 0);
  await port.dispose();
});

test('late context resume cannot restore amplitude after pause, dispose or a newer play', async () => {
  const { port, context, gain, calls } = fixture();
  let resolveResume = () => {};
  context.resume = () => new Promise<void>(resolve => { resolveResume = resolve; });
  const oldPlay = port.play();
  assert.equal(gain.gain.value, 0);
  port.pause();
  resolveResume();
  await oldPlay;
  assert.equal(gain.gain.value, 0);
  const stalePlay = port.play();
  const resolveStale = resolveResume;
  port.pause();
  context.resume = async () => {};
  port.volume = .3;
  await port.play();
  resolveStale();
  await stalePlay;
  assert.equal(gain.gain.value, .3);
  await port.dispose();
  await port.dispose();
  assert.equal(gain.gain.value, 0);
  assert.equal(calls.filter(value => value === 'close').length, 1);
  assert.equal(calls.filter(value => value === 'source.disconnect').length, 1);
  await assert.rejects(port.play(), /disposed/);
});

test('resume denial pauses media and waits for another trusted activation', async () => {
  const { music, context, gain, calls } = fixture();
  context.resume = async () => { throw new DOMException('Gesture required', 'NotAllowedError'); };
  music.update(0, 0, false);
  music.activate();
  await flush();
  assert.equal(gain.gain.value, 0);
  assert.equal(calls.at(-1), 'pause');
  assert.equal(music.failed, false);
  for (let i = 0; i < 10; i++) music.update(16, 0, false);
  assert.equal(calls.filter(value => value === 'play').length, 1);
  context.resume = async () => {};
  music.activate();
  await flush();
  assert.equal(gain.gain.value, .6);
});

test('stale resume rejection does not pause a replacement request', async () => {
  const { port, context, gain, calls } = fixture();
  let rejectResume = (_error: Error) => {};
  context.resume = () => new Promise<void>((_resolve, reject) => { rejectResume = reject; });
  const first = port.play();
  const rejected = assert.rejects(first, /old failure/);
  port.pause();
  context.resume = async () => {};
  await port.play();
  const count = calls.filter(value => value === 'pause').length;
  rejectResume(new Error('old failure'));
  await rejected;
  assert.equal(calls.filter(value => value === 'pause').length, count);
  assert.equal(gain.gain.value, .6);
});


test('partial graph initialization fails closed without replaying uncontrolled media', async () => {
  const { port, context, calls } = fixture();
  context.createMediaElementSource = () => { throw new Error('graph failure'); };
  await assert.rejects(port.play(), /graph failure/);
  await assert.rejects(port.play(), /graph unavailable/);
  assert.equal(calls.includes('play'), false);
  assert.equal(calls.filter(value => value === 'context').length, 1);
  await port.dispose();
});
