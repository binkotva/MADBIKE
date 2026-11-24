import test from 'node:test';
import assert from 'node:assert/strict';
import { Advertising, type AdCallbacks } from '../src/advertising.ts';
import { Session } from '../src/session.ts';

function fixture() {
  const session = new Session(100);
  const ads = new Advertising(session, () => {});
  const callbacks: AdCallbacks[] = [];
  ads.provider = { show: value => callbacks.push(value) };
  const terminal = (kind: 'F' | 'D', level = 0) => {
    session.selectLevel(level);
    session.tick({ status: 0, wheelContact: true });
    session.tick({ status: kind === 'F' ? 1 : 3, wheelContact: true });
    ads.observe(); ads.observe();
  };
  return { session, ads, callbacks, terminal };
}

test('separate capped counters qualify FF/DD/FDF, not FD; terminal notifications deduplicate', () => {
  for (const [sequence, expected] of [['FF', true], ['DD', true], ['FD', false], ['FDF', true]] as const) {
    const { ads, terminal } = fixture();
    for (const kind of sequence) terminal(kind as 'F' | 'D');
    assert.equal(ads.eligible, expected, sequence);
    terminal('F'); terminal('F'); terminal('D'); terminal('D');
    assert.equal(ads.finishes, 2); assert.equal(ads.deaths, 2);
  }
  const { ads, session } = fixture();
  session.selectLevel(0); session.retry(); ads.observe();
  assert.equal(ads.deaths, 0);
});

test('every finish remains readable until an action, while ads still gate eligible transitions', () => {
  const { ads, session, terminal, callbacks } = fixture();
  terminal('F'); session.present(1200); session.present(9000);
  assert.equal(session.level, 0);
  assert.equal(session.phase, 'finished');
  assert.equal(session.results.get(0), 20);
  ads.transition(() => session.next());
  assert.equal(session.level, 1);
  assert.equal(callbacks.length, 0);
  terminal('F', 99);
  session.present(400); session.paused = true; session.present(9000);
  session.paused = false; session.suspensions.add('platform'); session.present(9000);
  session.suspensions.clear(); session.present(799); assert.equal(session.finishReady, false);
  session.present(1); session.present(9000); assert.equal(session.phase, 'finished');
  ads.transition(() => session.next()); ads.transition(() => session.next());
  assert.equal(callbacks.length, 1); assert.equal(session.suspensions.has('ad'), true);
  callbacks[0].onOpen(); callbacks[0].onClose(true); callbacks[0].onClose(true);
  assert.equal(session.phase, 'complete'); assert.equal(session.level, 99);
  assert.equal(ads.finishes, 0); assert.equal(ads.deaths, 0);
});

test('absence/no-fill/error preserve eligibility without retrying the same terminal request', () => {
  for (const result of ['absent', 'no-fill', 'error', 'throw']) {
    const { ads, terminal, callbacks } = fixture();
    terminal('D'); terminal('D');
    if (result === 'absent') ads.provider = undefined;
    if (result === 'throw') ads.provider = { show: () => { throw new Error('provider'); } };
    let transitions = 0;
    ads.transition(() => { transitions++; });
    if (result === 'no-fill') callbacks[0].onClose(false);
    if (result === 'error') callbacks[0].onError();
    assert.equal(transitions, 1); assert.equal(ads.eligible, true); assert.equal(ads.busy, false);
    ads.transition(() => {});
    assert.equal(callbacks.length, result === 'no-fill' || result === 'error' ? 1 : 0);
  }
});

test('manual/background pause and independent suspensions survive asynchronous retry', () => {
  const { ads, session, terminal, callbacks } = fixture();
  terminal('D'); terminal('D');
  ads.transition(() => session.retry());
  session.paused = true;
  session.suspensions.add('hidden'); session.suspensions.add('platform');
  callbacks[0].onClose(true);
  assert.equal(session.paused, true); assert.equal(session.simulating, false);
  assert.deepEqual([...session.suspensions], ['hidden', 'platform']);
  session.suspensions.clear(); assert.equal(session.simulating, false);
  session.resume(); assert.equal(session.simulating, true);
});

test('missing/late/reordered callbacks never resume beneath an open ad or advance twice', () => {
  const { ads, session, terminal, callbacks } = fixture();
  terminal('D'); terminal('D');
  const generation = session.generation;
  ads.transition(() => session.retry());
  session.present(100000); assert.equal(ads.busy, true);
  callbacks[0].onError(); assert.equal(session.generation, generation + 1);
  callbacks[0].onOpen(); assert.equal(session.simulating, false);
  callbacks[0].onError(); assert.equal(ads.busy, true);
  callbacks[0].onClose(true); callbacks[0].onClose(true);
  assert.equal(session.generation, generation + 1); assert.equal(session.simulating, true);
  assert.equal(ads.deaths, 2); // A stale contradictory callback cannot reset newer policy state.
  terminal('D'); ads.transition(() => session.retry());
  session.selectLevel(8); const newer = session.generation;
  callbacks[1].onClose(false);
  assert.equal(session.level, 8); assert.equal(session.generation, newer);
});
