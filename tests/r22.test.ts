import test from 'node:test';
import assert from 'node:assert/strict';
import { Tutorial, KEY, LEGACY_KEY } from '../src/tutorial.ts';
import { Session } from '../src/session.ts';
import { copy, selectLocale, translate } from '../src/copy.ts';
import { LOOKS } from '../src/records.ts';

test('audit copy describes restart, separate Copy and the existing Controls destination', () => {
  assert.equal(translate('ad.retry_hint', 'ru'), 'После рекламы заезд начнётся заново.');
  assert.equal(translate('ad.retry_hint', 'en'), 'Your run will restart after the ad');
  for (const language of ['ru', 'en'] as const) {
    assert.match(translate('credits.link_hint', language), language === 'ru'
      ? /затем.*Копировать/ : /then.*Copy link/);
    assert.ok(translate('layout.location', language).includes(translate('layout.entry', language)));
    assert.equal(translate('music.resume_hint', language), language === 'ru'
      ? 'Применится при продолжении' : 'Applies when you resume');
  }
});

test('first arrival starts a ride only once, even when the player leaves before finishing', () => {
  const values = new Map<string, string>();
  const storage = { getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); } };
  const first = new Tutorial(() => storage);
  assert.equal(first.enterFirstRide(), true);
  assert.equal(first.enterFirstRide(), false);
  assert.equal(new Tutorial(() => storage).enterFirstRide(), false);
  assert.equal(new Tutorial(() => storage).needed, true);
  values.clear();
  values.set(KEY, 'true');
  assert.equal(new Tutorial(() => storage).enterFirstRide(), false);
});

test('first ride waits for tutorial dismissal, independently of platform suspension', () => {
  const values = new Map([['existing-player-data', 'unchanged']]);
  const storage = { getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); } };
  const tutorial = new Tutorial(() => storage);
  const session = new Session(100);
  session.selectLevel(0);
  if (tutorial.introNeeded(session.level, 0)) session.suspensions.add('tutorial');
  session.suspensions.add('platform');
  session.tick({ status: 0, wheelContact: false });
  session.present(20_000);
  assert.equal(session.simulating, false);
  assert.equal(session.phase, 'spawning');
  assert.equal(session.elapsedMs, 0);
  assert.equal(session.results.size, 0);
  tutorial.startAttempt(session.level);
  session.suspensions.delete('tutorial');
  assert.equal(session.simulating, false);
  session.suspensions.delete('platform');
  assert.equal(session.simulating, true);
  session.tick({ status: 0, wheelContact: true });
  session.tick({ status: 0, wheelContact: false });
  assert.equal(session.elapsedMs, 20);
  assert.equal(session.level, 0);
  assert.equal(tutorial.needed, true, 'Begin alone does not finish training');
  tutorial.observe({ throttle: 1, lean: 0 }, session.simulating);
  assert.equal(tutorial.step, 'lean');
  tutorial.observe({ throttle: 0, lean: -1 }, session.simulating);
  assert.equal(new Tutorial(() => storage).needed, false);
  assert.equal(values.get('existing-player-data'), 'unchanged');
});

test('denied or corrupt tutorial storage never blocks a playable session', () => {
  const unavailable = new Tutorial(() => { throw new Error('Storage denied'); });
  assert.equal(unavailable.needed, true);
  unavailable.startAttempt(0);
  unavailable.observe({ throttle: 1, lean: 1 }, true);
  assert.equal(unavailable.needed, false);
  const unreadable = new Tutorial(() => ({ getItem: () => 'malformed', setItem: () => { throw new Error('Quota'); } }));
  assert.equal(unreadable.needed, true);
  unreadable.startAttempt(0);
  unreadable.observe({ throttle: 1, lean: 1 }, true);
  assert.equal(unreadable.needed, false);
});

test('locale selection respects explicit previews and preserves dynamic source data', () => {
  assert.equal(selectLocale('', 'ru-RU'), 'ru');
  assert.equal(selectLocale('', 'en-GB'), 'en');
  assert.equal(selectLocale('?lang=en', 'ru-RU'), 'en');
  assert.equal(selectLocale('?lang=ru', 'de-DE'), 'ru');
  assert.equal(selectLocale('?lang=invalid', 'ru'), 'ru');
  assert.equal(selectLocale('', 'de-DE'), 'en');
  const sourceName = 'Original GD track';
  const label = translate('a11y.track_best', 'en', { id: 53, sourceName, time: '01:23.45' });
  assert.ok(label.includes(sourceName));
  assert.ok(label.includes('01:23.45'));
  assert.ok(!label.includes('{'));
  for (const look of LOOKS) {
    assert.ok(copy[`look.${look.id}`].ru);
    assert.ok(copy[`look.${look.id}`].en);
  }
});

test('v1 dismissal does not satisfy v2; returning players and other courses skip the intro', () => {
  const values = new Map([[LEGACY_KEY, 'true']]);
  const storage = { getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); } };
  const tutorial = new Tutorial(() => storage);
  assert.equal(tutorial.introNeeded(0, 0), true);
  assert.equal(tutorial.introNeeded(0, 25), false);
  assert.equal(tutorial.introNeeded(1, 0), false);
  tutorial.startAttempt(1);
  tutorial.observe({ throttle: 1, lean: 1 }, true);
  assert.equal(tutorial.needed, true);
  assert.equal(tutorial.step, undefined);
  tutorial.startAttempt(0);
  tutorial.observe({ throttle: 1, lean: -1 }, true);
  assert.equal(tutorial.needed, false, 'simultaneous real controls count');
  assert.equal(values.get(KEY), 'true');
  assert.equal(values.get(LEGACY_KEY), 'true');
  assert.equal(new Tutorial(() => storage).needed, false);
});

test('suspension preserves the needed step, while retry resets unfinished input tracking', () => {
  const tutorial = new Tutorial(() => ({ getItem: () => null, setItem: () => {} }));
  const session = new Session(100);
  session.selectLevel(0);
  tutorial.startAttempt(0);
  tutorial.observe({ throttle: -1, lean: 0 }, true);
  assert.equal(tutorial.step, 'gas', 'brake is not throttle');
  tutorial.observe({ throttle: 1, lean: 0 }, session.simulating);
  for (const reason of ['ad', 'platform', 'hidden', 'riders'] as const) {
    session.suspensions.add(reason);
    tutorial.observe({ throttle: 1, lean: 1 }, session.simulating);
    assert.equal(tutorial.step, 'lean');
    session.suspensions.delete(reason);
  }
  session.paused = true;
  tutorial.observe({ throttle: 0, lean: 1 }, session.simulating);
  assert.equal(tutorial.step, 'lean');
  session.paused = false;
  session.phase = 'crashed';
  tutorial.observe({ throttle: 0, lean: 1 }, session.simulating);
  assert.equal(tutorial.needed, true);
  session.retry();
  tutorial.startAttempt(session.level);
  assert.equal(tutorial.step, 'gas');
  tutorial.observe({ throttle: 0, lean: 1 }, session.simulating);
  assert.equal(tutorial.step, 'gas', 'lean first does not hide the gas lesson');
  tutorial.observe({ throttle: 1, lean: 0 }, session.simulating);
  assert.equal(tutorial.step, 'lean', 'early lean must not skip the balance lesson');
  assert.equal(tutorial.needed, true);
  tutorial.observe({ throttle: 0, lean: -1 }, session.simulating);
  assert.equal(tutorial.needed, false);
});
