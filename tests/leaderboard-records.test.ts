import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { CampaignRanking } from '../src/leaderboard.ts';
import { SEASON } from '../src/leaderboard-replay.ts';
import { defaultNickname } from '../src/leaderboard-name.ts';
import handler from '../api/campaign.mjs';

function storage() {
  const data = new Map<string, string>();
  return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); } };
}
function redisEnv(t: TestContext, available = true) {
  const keys = ['UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'KV_REST_API_URL', 'KV_REST_API_TOKEN'];
  const previous = keys.map(key => process.env[key]);
  t.after(() => keys.forEach((key, index) => {
    if (previous[index] === undefined) delete process.env[key]; else process.env[key] = previous[index];
  }));
  keys.forEach(key => { delete process.env[key]; });
  if (available) {
    process.env.UPSTASH_REDIS_REST_URL = 'https://example.invalid';
    process.env.UPSTASH_REDIS_REST_TOKEN = 'test';
  }
}
async function get(query: string) {
  const response = { statusCode: 0, body: '', setHeader() {}, end(value?: string) { this.body = value ?? ''; } };
  await handler({ method: 'GET', url: '/api/campaign?' + query }, response);
  return response;
}
const rider = '123456abcdef';
const row = { rider, time: 9170, nickname: 'Гонщик' };
const batch = (nickname = row.nickname) => ({ season: SEASON, records: [
  { track: 1, row: { ...row, nickname } }, { track: 2, row: null },
] });

test('batch endpoint reads ten verified first places and names in one Redis request', async t => {
  redisEnv(t);
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async (_url: unknown, options: RequestInit) => {
    calls++;
    const [command, script, keyCount, ...keys] = JSON.parse(String(options.body));
    assert.equal(command, 'EVAL'); assert.equal(keyCount, 11);
    assert.match(script, /'ZRANGE', KEYS\[i\], 0, 0, 'WITHSCORES'/);
    assert.deepEqual(keys, ['mad-bike:{' + SEASON + '}:public-names',
      ...Array.from({ length: 10 }, (_, i) => 'mad-bike:{' + SEASON + '}:track:' + (i + 1))]);
    return Response.json({ result: [[rider.padEnd(64, '0'), '9170', 'Гонщик'], [],
      [rider.padEnd(64, '1'), '12000', ''], ...Array.from({ length: 7 }, () => [])] });
  });
  const response = await get('tracks=1,2,3,4,5,6,7,8,9,10');
  assert.equal(response.statusCode, 200); assert.equal(calls, 1);
  const result = JSON.parse(response.body);
  assert.equal(result.season, SEASON);
  assert.deepEqual(result.records.slice(0, 3), [batch().records[0], batch().records[1],
    { track: 3, row: { rider, time: 12000, nickname: defaultNickname(rider) } }]);
  assert.equal(result.records.length, 10);
  assert.ok(!response.body.includes(rider.padEnd(64, '0')));
  for (const query of ['tracks=', 'tracks=0', 'tracks=101', 'tracks=1.2', 'tracks=01',
    'tracks=1,1', 'tracks=1&tracks=2', 'track=1&tracks=2', 'tracks=1,2,3,4,5,6,7,8,9,10,11']) {
    assert.equal((await get(query)).statusCode, 400, query);
  }
  assert.equal(calls, 1);
});

test('unavailable or malformed Redis never becomes an empty record', async t => {
  redisEnv(t, false);
  assert.equal((await get('tracks=1')).statusCode, 503);
  process.env.UPSTASH_REDIS_REST_URL = 'https://example.invalid';
  process.env.UPSTASH_REDIS_REST_TOKEN = 'test';
  let value: unknown = [[]];
  t.mock.method(globalThis, 'fetch', async () => Response.json({ result: value }));
  assert.deepEqual(JSON.parse((await get('tracks=1')).body).records, [{ track: 1, row: null }]);
  for (value of [[], null, [null], [['wrong', '100', 'Name']], [[rider.padEnd(64, '0'), 'NaN', 'Name']]]) {
    assert.equal((await get('tracks=1')).statusCode, 503);
  }
});

test('client deduplicates chapter reads, caches briefly, validates boundaries and retries errors', async t => {
  const ranking = new CampaignRanking(storage);
  let count = 0;
  let response: unknown = batch();
  let status = 200;
  t.mock.method(globalThis, 'fetch', async (url: unknown) => {
    count++; assert.equal(new URL(String(url)).searchParams.get('tracks'), '1,2');
    return Response.json(response, { status });
  });
  const [first, second] = await Promise.all([ranking.records([1, 2]), ranking.records([1, 2])]);
  assert.deepEqual(first, second); assert.equal(count, 1);
  first[0].row!.time = 1;
  assert.equal((await ranking.records([1, 2]))[0].row!.time, 9170);
  assert.equal(count, 1);
  const now = Date.now();
  t.mock.method(Date, 'now', () => now + 30001);
  await ranking.records([1, 2]); assert.equal(count, 2);
  status = 503;
  await assert.rejects(ranking.records([1, 2], { refresh: true }), /unavailable/);
  status = 200;
  await ranking.records([1, 2]); assert.equal(count, 4);
  for (response of [null, {}, { ...batch(), season: 'old' }, { ...batch(), records: [] },
    { ...batch(), records: batch().records.toReversed() },
    { ...batch(), records: [{ track: 1 }, batch().records[1]] },
    { ...batch(), records: [{ track: 1, row: { ...row, time: 0 } }, batch().records[1]] }]) {
    await assert.rejects(ranking.records([1, 2], { refresh: true }), /Invalid ranking response/);
  }
  const before = count;
  for (const ids of [[], [0], [101], [1, 1], Array.from({ length: 11 }, (_, i) => i + 1)]) {
    await assert.rejects(ranking.records(ids), /Invalid tracks/);
  }
  assert.equal(count, before);
});

test('confirmed finish and rename refresh cached real records and own identity', async t => {
  const store = storage();
  const ranking = new CampaignRanking(() => store);
  const token = JSON.parse(store.getItem('gravity:rank-profile:v1')!).token;
  const own = createHash('sha256').update(token).digest('hex').slice(0, 12);
  let name = 'Before'; let time = 10000; let gets = 0;
  t.mock.method(globalThis, 'fetch', async (_url: unknown, options: RequestInit) => {
    if (options.method === 'POST') {
      const body = JSON.parse(String(options.body));
      if (body.action === 'profile') { name = body.nickname; return Response.json({ nickname: name }); }
      time = 9000; return Response.json({ time });
    }
    gets++;
    return Response.json({ season: SEASON, records: [{ track: 1, row: { rider: own, nickname: name, time } }] });
  });
  assert.equal((await ranking.records([1]))[0].row!.own, true);
  ranking.finish(1, 9000, '488');
  assert.equal((await ranking.records([1]))[0].row!.time, 9000);
  await ranking.rename('After');
  assert.equal((await ranking.records([1]))[0].row!.nickname, 'After');
  assert.equal(gets, 3);
});

test('GET started before rename cannot return or cache the older name', async t => {
  const ranking = new CampaignRanking(storage);
  let release!: (response: Response) => void;
  let started!: () => void;
  const pending = new Promise<void>(resolve => { started = resolve; });
  let gets = 0;
  t.mock.method(globalThis, 'fetch', async (_url: unknown, options: RequestInit) => {
    if (options.method === 'POST') return Response.json({ nickname: 'After' });
    gets++;
    if (gets === 1) { started(); return new Promise<Response>(resolve => { release = resolve; }); }
    return Response.json(batch('After'));
  });
  const before = ranking.records([1, 2]);
  await pending;
  await ranking.rename('After');
  release(Response.json(batch('Before')));
  assert.equal((await before)[0].row!.nickname, 'After');
  assert.equal((await ranking.records([1, 2]))[0].row!.nickname, 'After');
  assert.equal(gets, 2);
});
