import test from 'node:test';
import assert from 'node:assert/strict';
import { Platform } from '../src/platform.ts';
import { Advertising, type AdProvider } from '../src/advertising.ts';
import { Session } from '../src/session.ts';

// Node has no browser global; define only this fixture's window in the isolated test process.
Object.defineProperty(globalThis, 'window', { value: undefined, configurable: true, writable: true });
Object.defineProperty(globalThis, 'document', { value: undefined, configurable: true, writable: true });

test('platform forwards provider callbacks and pairs pause/resume subscriptions', async t => {
  const listeners = new Map<string, () => void>();
  const reports: string[] = [];
  const sdk = {
    on(event: string, listener: () => void) { listeners.set(event, listener); },
    off(event: string) { listeners.delete(event); },
    adv: { showFullscreenAdv({ callbacks }: { callbacks: { onClose(shown: boolean): void } }) {
      callbacks.onClose(false);
    } },
    features: {
      LoadingAPI: { ready() { reports.push('ready'); } },
      GameplayAPI: { start() { reports.push('start'); }, stop() { reports.push('stop'); } },
    },
  };
  t.mock.property(globalThis, 'window', { YaGames: { init: async () => sdk } });
  let paused = false;
  const platform = new Platform(() => { paused = true; }, () => { paused = false; }, 'yandex');
  platform.ready();
  const provider = await platform.initialize();
  assert.ok(provider);
  platform.gameplay(true); platform.gameplay(true); platform.gameplay(false);
  assert.deepEqual(reports, ['ready', 'start', 'stop']);
  listeners.get('game_api_pause')?.(); assert.equal(paused, true);
  listeners.get('game_api_resume')?.(); assert.equal(paused, false);
  let shown: boolean | undefined;
  provider.show({ onOpen() {}, onError() {}, onClose(value) { shown = value; } });
  assert.equal(shown, false);
  platform.dispose(); assert.equal(listeners.size, 0);
});

test('optional lifecycle reporting failures cannot stop game startup or frames', async t => {
  const fail = () => { throw new Error('provider unavailable'); };
  t.mock.method(console, 'warn', () => {});
  t.mock.property(globalThis, 'window', { YaGames: { init: async () => ({
    on() {}, off: fail, adv: { showFullscreenAdv() {} },
    features: { LoadingAPI: { ready: fail }, GameplayAPI: { start: fail, stop: fail } },
  }) } });
  const platform = new Platform(() => {}, () => {}, 'yandex');
  platform.ready();
  assert.ok(await platform.initialize());
  assert.doesNotThrow(() => {
    platform.ready(); platform.gameplay(true); platform.gameplay(false); platform.dispose();
  });
});

function bridgeFixture() {
  const hostListeners = new Map<string, (state: boolean) => void>();
  const adListeners = new Set<(state: string) => void>();
  const reports: string[] = [];
  let requests = 0;
  const bridge = {
    async initialize() {},
    platform: {
      isAudioEnabled: false,
      isPaused: true,
      async sendMessage(message: string) { reports.push(message); },
      on(event: string, listener: (state: boolean) => void) { hostListeners.set(event, listener); },
      off(event: string) { hostListeners.delete(event); },
    },
    advertisement: {
      showInterstitial() { requests++; },
      on(_event: string, listener: (state: string) => void) { adListeners.add(listener); },
      off(_event: string, listener: (state: string) => void) { adListeners.delete(listener); },
    },
  };
  return { bridge, reports, hostListeners, adListeners, requests: () => requests,
    emit: (state: string) => { for (const listener of [...adListeners]) listener(state); } };
}

type CrazyCallbacks = { adStarted(): void; adFinished(): void; adError(error: unknown): void };
function crazyFixture() {
  const listeners = new Set<(settings: { muteAudio: boolean }) => void>();
  const reports: string[] = [];
  const requests: CrazyCallbacks[] = [];
  const sdk = {
    async init() {},
    game: {
      settings: { muteAudio: true },
      loadingStart() { reports.push('loadingStart'); },
      loadingStop() { reports.push('loadingStop'); },
      gameplayStart() { reports.push('gameplayStart'); },
      gameplayStop() { reports.push('gameplayStop'); },
      addSettingsChangeListener(listener: (settings: { muteAudio: boolean }) => void) { listeners.add(listener); },
      removeSettingsChangeListener(listener: (settings: { muteAudio: boolean }) => void) { listeners.delete(listener); },
    },
    ad: { requestAd(kind: string, callbacks: CrazyCallbacks) {
      assert.equal(kind, 'midgame'); requests.push(callbacks);
    } },
  };
  return { sdk, listeners, reports, requests };
}

function policy(provider: AdProvider | undefined, kind: 'F' | 'D') {
  assert.ok(provider);
  const session = new Session(100);
  const ads = new Advertising(session, () => {});
  ads.provider = provider;
  for (let i = 0; i < 2; i++) {
    session.selectLevel(0);
    session.tick({ status: 0, wheelContact: true });
    session.tick({ status: kind === 'F' ? 1 : 3, wheelContact: true });
    ads.observe();
    assert.equal(ads.eligible, i === 1);
  }
  let transitions = 0;
  if (kind === 'F') session.present(1200);
  ads.transition(() => {
    transitions++;
    if (kind === 'F') session.next();
    else session.retry();
  });
  return { ads, session, transitions: () => transitions };
}

test('Playgama initializes once, replays ready/gameplay, honors host pause/audio and cleans listeners', async t => {
  const f = bridgeFixture();
  t.mock.property(globalThis, 'window', { bridge: f.bridge });
  let paused = false;
  let audioChanges = 0;
  const platform = new Platform(() => { paused = true; }, () => { paused = false; },
    'playgama', () => { audioChanges++; });
  platform.ready(); platform.gameplay(true);
  const first = platform.initialize();
  assert.equal(platform.initialize(), first);
  assert.ok(await first);
  platform.ready(); platform.gameplay(true); platform.gameplay(false);
  assert.deepEqual(f.reports, ['game_ready', 'gameplay_started', 'gameplay_stopped']);
  assert.equal(platform.muted, true); assert.equal(paused, true);
  f.hostListeners.get('audio_state_changed')?.(true);
  f.hostListeners.get('pause_state_changed')?.(false);
  assert.equal(platform.muted, false); assert.equal(paused, false); assert.equal(audioChanges, 2);
  platform.dispose(); platform.dispose();
  assert.equal(f.hostListeners.size, 0); assert.equal(f.adListeners.size, 0);
});

for (const kind of ['F', 'D'] as const) {
  test(`Playgama requests after two ${kind} outcomes and resets only on opened/closed`, async t => {
    t.mock.property(globalThis, 'window', {});
    for (const states of [['opened', 'closed'], ['failed'], ['closed'], ['opened', 'failed']]) {
      const f = bridgeFixture();
      Object.assign(window, { bridge: f.bridge });
      const platform = new Platform(() => {}, () => {}, 'playgama');
      const p = policy(await platform.initialize(), kind);
      assert.equal(f.requests(), 1); assert.equal(p.ads.busy, true);
      assert.equal(p.ads.muting, true);
      const staleListener = [...f.adListeners][0];
      for (const state of states) f.emit(state);
      staleListener('closed');
      assert.equal(p.ads.busy, false);
      staleListener('opened');
      assert.equal(p.ads.busy, true, 'late visible ad suspends without repeating destination');
      staleListener('closed');
      assert.equal(p.ads.busy, false); assert.equal(p.transitions(), 1);
      assert.equal(p.ads.eligible, states.join() !== 'opened,closed');
      assert.equal(f.adListeners.size, 1, 'late-open protection remains until dispose/replacement');
      platform.dispose();
      assert.equal(f.adListeners.size, 0);
    }
  });
}

test('Playgama handles synchronous rejection and rejected lifecycle promises', async t => {
  const f = bridgeFixture();
  f.bridge.advertisement.showInterstitial = () => f.emit('failed');
  f.bridge.platform.sendMessage = async () => { throw new Error('unavailable'); };
  t.mock.method(console, 'warn', () => {});
  t.mock.property(globalThis, 'window', { bridge: f.bridge });
  const platform = new Platform(() => {}, () => {}, 'playgama');
  platform.ready();
  const p = policy(await platform.initialize(), 'D');
  platform.gameplay(true);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(p.transitions(), 1); assert.equal(p.ads.busy, false); assert.equal(p.ads.eligible, true);
  platform.dispose();
});

test('CrazyGames reports loading/gameplay once and honors current and updated host mute', async t => {
  const f = crazyFixture();
  t.mock.property(globalThis, 'window', { CrazyGames: { SDK: f.sdk },
    YaGames: { init: () => { throw new Error('wrong target'); } } });
  const platform = new Platform(() => {}, () => {}, 'crazygames');
  platform.ready(); platform.gameplay(true);
  assert.ok(await platform.initialize());
  platform.ready(); platform.gameplay(true); platform.gameplay(false);
  assert.deepEqual(f.reports, ['loadingStart', 'loadingStop', 'gameplayStart', 'gameplayStop']);
  assert.equal(platform.muted, true);
  for (const listener of f.listeners) listener({ muteAudio: false });
  assert.equal(platform.muted, false);
  platform.dispose(); assert.equal(f.listeners.size, 0);
});

for (const kind of ['F', 'D'] as const) {
  test(`CrazyGames requests after two ${kind} outcomes; terminal errors and duplicates cannot freeze or advance twice`, async t => {
    t.mock.property(globalThis, 'window', {});
    for (const outcome of ['shown', 'adsDisabledBasicLaunch', 'unfilled', 'adCooldown', 'error-after-open']) {
      const f = crazyFixture();
      Object.assign(window, { CrazyGames: { SDK: f.sdk } });
      const platform = new Platform(() => {}, () => {}, 'crazygames');
      const p = policy(await platform.initialize(), kind);
      assert.equal(f.requests.length, 1); assert.equal(p.ads.busy, true);
      assert.equal(p.ads.muting, false); assert.equal(p.session.simulating, false);
      const ad = f.requests[0];
      if (outcome === 'shown' || outcome === 'error-after-open') {
        ad.adStarted(); assert.equal(p.ads.muting, true);
      }
      if (outcome === 'shown') ad.adFinished();
      else ad.adError({ code: outcome });
      ad.adFinished(); ad.adError({ code: 'other' }); ad.adStarted();
      assert.equal(p.ads.busy, false); assert.equal(p.ads.muting, false);
      assert.equal(p.transitions(), 1); assert.equal(p.session.simulating, true);
      assert.equal(p.ads.eligible, outcome !== 'shown');
      platform.dispose();
    }
  });
}

test('SDK init failure and disposal during initialization cannot install listeners or block local play', async t => {
  t.mock.property(globalThis, 'window', {});
  for (const target of ['yandex', 'playgama', 'crazygames'] as const) {
    const b = bridgeFixture(); const c = crazyFixture();
    let release = () => {};
    const pending = new Promise<void>(resolve => { release = resolve; });
    b.bridge.initialize = () => pending; c.sdk.init = () => pending;
    const subscribe = t.mock.fn();
    Object.assign(window, {
      bridge: b.bridge, CrazyGames: { SDK: c.sdk },
      YaGames: { init: async () => { await pending; return { on: subscribe }; } },
    });
    const platform = new Platform(() => {}, () => {}, target);
    const initialization = platform.initialize();
    platform.dispose(); release();
    assert.equal(await initialization, undefined);
    assert.equal(b.hostListeners.size, 0); assert.equal(c.listeners.size, 0);
    assert.equal(subscribe.mock.callCount(), 0);
  }
  t.mock.method(console, 'warn', () => {});
  Object.assign(window, { CrazyGames: { SDK: {
    init: async () => { throw new Error('offline'); },
  } } });
  assert.equal(await new Platform(() => {}, () => {}, 'crazygames').initialize(), undefined);
  assert.equal(await new Platform(() => {}, () => {}, 'local').initialize(), undefined);
});

test('SDK script failure falls back without loading another platform', async t => {
  Object.defineProperty(globalThis, 'document', { value: undefined, configurable: true, writable: true });
  t.mock.method(console, 'warn', () => {});
  const urls: string[] = [];
  t.mock.property(globalThis, 'window', {});
  t.mock.property(globalThis, 'document', {
    createElement: () => ({}),
    head: { append(script: { src: string; onerror(): void }) { urls.push(script.src); script.onerror(); } },
  });
  for (const [target, url] of [
    ['yandex', '/sdk.js'],
    ['playgama', 'https://bridge.playgama.com/v2/stable/playgama-bridge.js'],
    ['crazygames', 'https://sdk.crazygames.com/crazygames-sdk-v3.js'],
  ] as const) {
    urls.length = 0;
    assert.equal(await new Platform(() => {}, () => {}, target).initialize(), undefined);
    assert.deepEqual(urls, [url]);
  }
});

test('CrazyGames boot waits for SDK data and never reads local records early', async t => {
  const fixture = crazyFixture();
  let resolveInit: () => void = () => {};
  fixture.sdk.init = () => new Promise<void>(resolve => { resolveInit = resolve; });
  const data = new Map<string, string>();
  let reads = 0;
  Object.assign(fixture.sdk, { data: { getItem(key: string) { reads++; return data.get(key) ?? null; },
    setItem(key: string, value: string) { data.set(key, value); } } });
  t.mock.property(globalThis, 'window', { CrazyGames: { SDK: fixture.sdk } });
  const platform = new Platform(() => {}, () => {}, 'crazygames');
  const booting = platform.boot(() => ({ getItem() { return null; }, setItem() { assert.fail('Local save write'); } }));
  assert.equal(reads, 0);
  resolveInit();
  const boot = await booting;
  assert.ok(reads > 0);
  boot.storage().setItem('fixture', 'value');
  assert.equal(data.get('fixture'), 'value');
  platform.dispose();
});

const crazyLanguageCases = [
  { name: 'English host overrides Russian browser', user: { systemInfo: { locale: 'en-US' } }, browser: 'ru-RU', search: '', expected: 'en' },
  { name: 'Russian host overrides English browser', user: { systemInfo: { locale: 'ru-RU' } }, browser: 'en-US', search: '', expected: 'ru' },
  { name: 'host overrides explicit preview query', user: { systemInfo: { locale: 'en-US' } }, browser: 'ru-RU', search: '?lang=ru', expected: 'en' },
  { name: 'missing user falls back to English', user: undefined, browser: 'ru-RU', search: '', expected: 'en' },
  { name: 'missing system information falls back to English', user: {}, browser: 'ru-RU', search: '', expected: 'en' },
  { name: 'missing locale falls back to English', user: { systemInfo: {} }, browser: 'ru-RU', search: '', expected: 'en' },
  { name: 'empty locale falls back to English', user: { systemInfo: { locale: '' } }, browser: 'ru-RU', search: '', expected: 'en' },
  { name: 'null locale falls back to English', user: { systemInfo: { locale: null } }, browser: 'ru-RU', search: '', expected: 'en' },
  { name: 'malformed locale falls back to English', user: { systemInfo: { locale: 42 } }, browser: 'ru-RU', search: '', expected: 'en' },
  { name: 'unsupported locale falls back to English', user: { systemInfo: { locale: 'fr-FR' } }, browser: 'ru-RU', search: '', expected: 'en' },
];

for (const [index, scenario] of crazyLanguageCases.entries()) {
  test(`CrazyGames language: ${scenario.name}`, async t => {
    const fixture = crazyFixture();
    const data = new Map<string, string>();
    Object.assign(fixture.sdk, {
      data: {
        getItem: (key: string) => data.get(key) ?? null,
        setItem: (key: string, value: string) => { data.set(key, value); },
      },
    });
    // Host information becomes available only after initialization.
    fixture.sdk.init = async () => { Object.assign(fixture.sdk, { user: scenario.user }); };
    t.mock.property(globalThis, 'window', {
      location: { search: scenario.search },
      CrazyGames: { SDK: fixture.sdk },
    });
    t.mock.property(globalThis, 'document', { documentElement: { lang: '' } });
    t.mock.getter(navigator, 'language', () => scenario.browser);
    const i18n = await import(`../src/i18n.ts?crazygames-language=${index}`);
    const platform = new Platform(() => {}, () => {}, 'crazygames');
    try {
      const boot = await platform.boot(() => ({
        getItem() { return null; },
        setItem() { assert.fail('Language selection must not write local saves'); },
      }));
      i18n.setPlatformLanguage(boot.language);
      assert.equal(i18n.locale, scenario.expected);
      assert.equal(document.documentElement.lang, scenario.expected);
      if (scenario.expected === 'en') assert.equal(i18n.t('loading.title'), 'Loading game');
    } finally {
      platform.dispose();
    }
  });
}

test('CrazyGames initialization failure cannot silently start local writable progress', async t => {
  t.mock.method(console, 'warn', () => {});
  const fixture = crazyFixture();
  fixture.sdk.init = async () => { throw new Error('offline'); };
  t.mock.property(globalThis, 'window', { CrazyGames: { SDK: fixture.sdk } });
  const platform = new Platform(() => {}, () => {}, 'crazygames');
  await assert.rejects(platform.boot(() => { assert.fail('Must not fall back to local saves'); }), /Data Module unavailable/);
});

test('Yandex locale comes from initialized environment and local preview remains independent', async t => {
  t.mock.property(globalThis, 'window', { YaGames: { init: async () => ({
    environment: { i18n: { lang: 'ru' } }, on() {}, off() {}, adv: { showFullscreenAdv() {} },
  }) } });
  const local = { getItem() { return null; }, setItem() {} };
  const platform = new Platform(() => {}, () => {}, 'yandex');
  const boot = await platform.boot(() => local);
  assert.equal(boot.language, 'ru');
  assert.equal(boot.storage(), local);
  const preview = await new Platform(() => {}, () => {}, 'local').boot(() => local);
  assert.equal(preview.language, undefined);
});

for (const kind of ['F', 'D'] as const) {
  test(`Playgama reconciles missing ${kind} events without resuming a loading or visible ad`, async t => {
    t.mock.timers.enable({ apis: ['setInterval'] });
    const f = bridgeFixture();
    const advertisement = Object.assign(f.bridge.advertisement, { interstitialState: 'closed' });
    advertisement.showInterstitial = () => { advertisement.interstitialState = 'loading'; };
    t.mock.property(globalThis, 'window', { bridge: f.bridge });
    const platform = new Platform(() => {}, () => {}, 'playgama');
    const p = policy(await platform.initialize(), kind);
    p.session.suspensions.add('platform');
    t.mock.timers.tick(120000);
    assert.equal(p.ads.busy, true, 'elapsed time is not SDK cancellation');
    assert.equal(p.transitions(), 0);
    advertisement.interstitialState = 'opened';
    t.mock.timers.tick(1000);
    assert.equal(p.ads.busy, true);
    advertisement.interstitialState = 'closed';
    t.mock.timers.tick(1000);
    assert.equal(p.transitions(), 1);
    assert.equal(p.ads.busy, false);
    assert.equal(p.ads.eligible, false);
    assert.equal(p.session.suspensions.has('platform'), true);
    f.emit('closed'); f.emit('failed');
    assert.equal(p.transitions(), 1);
    platform.dispose();
    assert.equal(f.adListeners.size, 0);
  });
}

test('Playgama recovers silent refusal and missed failure without resetting counters', async t => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  t.mock.property(globalThis, 'window', {});
  for (const initial of ['failed', 'closed', 'loading']) {
    const f = bridgeFixture();
    const advertisement = Object.assign(f.bridge.advertisement, { interstitialState: initial });
    Object.assign(window, { bridge: f.bridge });
    const platform = new Platform(() => {}, () => {}, 'playgama');
    const p = policy(await platform.initialize(), 'D');
    if (initial === 'loading') {
      assert.equal(p.ads.busy, true);
      advertisement.interstitialState = 'failed';
      t.mock.timers.tick(1000);
    }
    assert.equal(p.transitions(), 1);
    assert.equal(p.ads.busy, false);
    assert.equal(p.ads.eligible, true);
    platform.dispose();
  }
});

test('Playgama rejected requests recover only when no ad is loading or visible', async t => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  t.mock.property(globalThis, 'window', {});
  for (const active of [false, true]) {
    const f = bridgeFixture();
    const advertisement = Object.assign(f.bridge.advertisement, { interstitialState: 'closed' });
    advertisement.showInterstitial = () => {
      advertisement.interstitialState = active ? 'loading' : 'unknown';
      return Promise.reject(new Error('request rejected'));
    };
    Object.assign(window, { bridge: f.bridge });
    const platform = new Platform(() => {}, () => {}, 'playgama');
    const p = policy(await platform.initialize(), 'D');
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(p.ads.busy, active);
    assert.equal(p.transitions(), active ? 0 : 1);
    advertisement.interstitialState = 'failed';
    t.mock.timers.tick(1000);
    assert.equal(p.transitions(), 1);
    assert.equal(p.ads.eligible, true);
    platform.dispose();
  }
});


test('Playgama boot waits for SDK storage even when direct browser storage is blocked', async t => {
  const fixture = bridgeFixture();
  let initialized = false;
  let release: () => void = () => {};
  fixture.bridge.initialize = () => new Promise<void>(resolve => { release = () => { initialized = true; resolve(); }; });
  Object.assign(fixture.bridge.platform, { sdk: {
    platformService: { getIsCloudSaveSupported: () => true },
    cloudSaveApi: { async getState() { assert.equal(initialized, true); return {}; }, async setItems() {} },
  } });
  Object.assign(fixture.bridge, { storage: {
    async get(keys: string[], parse: boolean) {
      assert.equal(initialized, true);
      assert.equal(parse, false);
      return keys.map(() => null);
    },
    async set() {},
  } });
  t.mock.property(globalThis, 'window', { bridge: fixture.bridge });
  const platform = new Platform(() => {}, () => {}, 'playgama');
  let booted = false;
  const pending = platform.boot(() => { throw new Error('SecurityError'); }).then(value => {
    booted = true;
    return value;
  });
  await Promise.resolve();
  assert.equal(booted, false, 'must not expose an empty campaign before SDK initialization');
  release();
  const boot = await pending;
  assert.equal(boot.storage().getItem('absent'), null);
  platform.dispose();
});


test('Playgama initialization or missing storage cannot silently fall back to a fresh local campaign', async t => {
  t.mock.method(console, 'warn', () => {});
  const environment = { bridge: bridgeFixture().bridge };
  t.mock.property(globalThis, 'window', environment);
  for (const failsInitialization of [false, true]) {
    const fixture = bridgeFixture();
    if (failsInitialization) fixture.bridge.initialize = async () => { throw new Error('offline'); };
    environment.bridge = fixture.bridge;
    const platform = new Platform(() => {}, () => {}, 'playgama');
    await assert.rejects(platform.boot(() => { assert.fail('Local fallback must not run'); }), /Playgama storage unavailable/);
    platform.dispose();
  }
});


test('legacy Playgama native boot hydrates before the caller reports readiness', async t => {
  const fixture = bridgeFixture();
  const state = {};
  let release: (value: Record<string, string>) => void = () => {};
  const reading = new Promise<Record<string, string>>(resolve => { release = resolve; });
  Object.assign(fixture.bridge.platform, { id: 'playgama', sdk: {
    platformService: { getLanguage: () => 'en' },
    cloudSaveApi: { getState: () => reading, async setItems() { return true; } },
  } });
  Object.assign(fixture.bridge, { storage: {
    async get() { assert.fail('Cloud errors must not use Bridge local fallback'); },
    async set() { assert.fail('Cloud writes must use native acknowledgement'); },
  } });
  t.mock.property(globalThis, 'window', { bridge: fixture.bridge });
  const platform = new Platform(() => {}, () => {}, 'playgama');
  let booted = false;
  const pending = platform.boot(() => { throw new Error('SecurityError'); }).then(value => {
    booted = true;
    return value;
  });
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(booted, false);
  assert.deepEqual(fixture.reports, []);
  release(state);
  const boot = await pending;
  assert.equal(boot.storage().getItem('absent'), null);
  assert.deepEqual(fixture.reports, []);
  platform.ready();
  platform.ready();
  assert.deepEqual(fixture.reports, ['game_ready']);
  platform.dispose();
});


test('QA boot waits for simulated storage before the caller reports readiness once', async t => {
  const fixture = bridgeFixture();
  let release: (value: (string | null)[]) => void = () => {};
  let requestedKeys: string[] = [];
  const reading = new Promise<(string | null)[]>(resolve => { release = resolve; });
  Object.assign(fixture.bridge.platform, { id: 'qa_tool', sdk: null });
  Object.assign(fixture.bridge, { storage: {
    get(keys: string[]) { requestedKeys = keys; return reading; },
    async set() {},
  } });
  const saved = new Map<string, string>();
  t.mock.property(globalThis, 'window', { bridge: fixture.bridge });
  const platform = new Platform(() => {}, () => {}, 'playgama');
  let booted = false;
  const pending = platform.boot(() => ({
    getItem: key => saved.get(key) ?? null,
    setItem: (key, value) => { saved.set(key, value); },
  })).then(value => { booted = true; return value; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(booted, false);
  assert.ok(requestedKeys.length > 0);
  assert.deepEqual(fixture.reports, []);
  release(requestedKeys.map(() => null));
  await pending;
  assert.deepEqual(fixture.reports, []);
  platform.ready();
  platform.ready();
  assert.deepEqual(fixture.reports, ['game_ready']);
  platform.dispose();
});

for (const stage of ['initialize', 'read']) {
  test(`Playgama offers a fresh boot after a stalled ${stage} without writing an empty campaign`, async t => {
    t.mock.method(console, 'warn', () => {});
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const fixture = bridgeFixture();
    let release!: () => void;
    const hold = new Promise<void>(resolve => { release = resolve; });
    let writes = 0;
    let stalled = true;
    fixture.bridge.initialize = async () => { if (stage === 'initialize' && stalled) await hold; };
    Object.assign(fixture.bridge.platform, { id: 'playgama', sdk: {
      platformService: { getIsCloudSaveSupported: () => true },
      cloudSaveApi: {
        async getState() {
          if (stage === 'read' && stalled) await hold;
          return {};
        },
        async setItems() { writes++; },
      },
    } });
    Object.assign(fixture.bridge, { storage: {} });
    t.mock.property(globalThis, 'window', { bridge: fixture.bridge });
    const local = () => { throw new Error('No local storage'); };
    const platform = new Platform(() => {}, () => {}, 'playgama');
    const boot = platform.boot(local);
    await new Promise(resolve => setImmediate(resolve));
    t.mock.timers.tick(12000);
    await assert.rejects(boot, /Playgama (timed out|storage unavailable)/);
    platform.dispose();
    stalled = false;
    release();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(writes, 0);
    assert.deepEqual(fixture.reports, []);
    const retry = new Platform(() => {}, () => {}, 'playgama');
    await retry.boot(local);
    retry.ready();
    assert.deepEqual(fixture.reports, ['game_ready']);
    retry.dispose();
  });
}
