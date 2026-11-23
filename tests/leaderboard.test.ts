import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Records } from '../src/records.ts';
import { archive, tracks } from './fixtures/courses.ts';
import { Physics, NEUTRAL } from '../src/physics.ts';
import { Session } from '../src/session.ts';
import { encodeStep, SEASON } from '../src/leaderboard-replay.ts';
import { CampaignRanking, mergeRankProfile, MAX_PROFILE_BYTES } from '../src/leaderboard.ts';
import handler, { verifyReplay } from '../api/campaign.mjs';

test('personal 100-track time survives reload and improves on one faster replay', async () => {
  const storage = new Map<string,string>();
  const getStore = () => ({getItem: (key: string) => storage.get(key) ?? null, setItem: (k: string,v: string) => {storage.set(k,v);}});
  const records = new Records(getStore);
  await records.useCourses(tracks);
  for (let id=1; id<100; id++) records.finish(id, 5000);
  assert.deepEqual(records.campaignBest(), {count:99,total:495000});
  records.finish(100, 8000);
  records.finish(1, 6000);
  records.finish(1, 4500);
  const reopened = new Records(getStore);
  await reopened.useCourses(tracks);
  assert.deepEqual(reopened.campaignBest(), {count:100,total:502500});
});

test('official solver reproduces the recorded finish and rejects partial and extended inputs', () => {
  const physics = new Physics(archive, tracks[0]);
  const session = new Session(100);
  session.selectLevel(0);
  let inputs = '';
  let contact = -1;
  for (let tick=0; tick<6000 && session.simulating; tick++) {
    const gas = (tick - contact) % 50 < 20;
    const input = contact < 0 ? NEUTRAL : { throttle: Number(gas), lean: Number(gas) };
    inputs += encodeStep(input);
    const obs = physics.step(input);
    if (obs.wheelContact && contact < 0) contact = tick;
    session.tick(obs);
  }
  assert.equal(session.phase, 'finished');
  assert.equal(verifyReplay(1, inputs), session.elapsedMs);
  assert.equal(verifyReplay(1, inputs.slice(0,-1)), null);
  assert.equal(verifyReplay(1, inputs+'4'), null);
  assert.equal(verifyReplay(101, inputs), null);
});

test('retry after reload sends the fastest queued proof and acknowledges it once', async t => {
  const values = new Map<string,string>();
  const getStore = () => ({getItem:(k:string)=>values.get(k) ?? null,setItem:(k:string,v:string)=>{values.set(k,v);}});
  let ready = false;
  const submitted: string[] = [];
  t.mock.method(globalThis, 'fetch', async (_url: unknown, opts: RequestInit) => {
    const payload = JSON.parse(String(opts.body));
    submitted.push(payload.inputs);
    return ready ? Response.json({time: 80}) : new Response(null,{status:503});
  });
  const first = new CampaignRanking(getStore);
  first.finish(1, 100, '444');
  await first.flush();
  first.finish(1, 80, '488');
  const reopened = new CampaignRanking(getStore);
  ready = true;
  await reopened.flush();
  assert.deepEqual(submitted, ['444','488']);
  assert.equal(reopened.verified, 1);
  reopened.finish(1, 100, '444');
  await reopened.flush();
  assert.deepEqual(submitted, ['444','488']);
});

test('public endpoint distinguishes absent database from a genuinely empty leaderboard', async t => {
  const result = () => ({ statusCode: 0, body:'', setHeader(){}, end(value?: string){this.body=value ?? ''; } });
  const previous = Object.fromEntries(['UPSTASH_REDIS_REST_URL','UPSTASH_REDIS_REST_TOKEN','KV_REST_API_URL','KV_REST_API_TOKEN'].map(k => [k, process.env[k]]));
  t.after(() => { for (const [k,v] of Object.entries(previous)) {if(v === undefined) delete process.env[k]; else process.env[k]=v;} });
  for (const key of Object.keys(previous)) delete process.env[key];
  const absent = result();
  await handler({method:'GET'}, absent);
  assert.equal(absent.statusCode,503);
  process.env.UPSTASH_REDIS_REST_URL='https://example.invalid';
  process.env.UPSTASH_REDIS_REST_TOKEN=randomUUID();
  t.mock.method(globalThis,'fetch', async (_url: unknown,opts: RequestInit) => {
    const command = JSON.parse(String(opts.body));
    assert.equal(command[0],'ZRANGE'); assert.deepEqual(command.slice(2),[0,9,'WITHSCORES']);
    return Response.json({result: []});
  });
  const empty = result();
  await handler({method:'GET'}, empty);
  assert.deepEqual(JSON.parse(empty.body),{season: SEASON,rows:[]});
});

test('racer survives a restart before any finish; large offline queues stay within the platform budget', async t => {
  const values = new Map<string,string>();
  const store = () => ({ getItem: (k:string) => values.get(k) ?? null,
    setItem: (k:string, v:string) => { assert.ok(v.length <= MAX_PROFILE_BYTES); values.set(k,v); } });
  t.mock.method(globalThis, 'fetch', async () => new Response(null, {status:503}));
  const key = 'gravity:rank-profile:v1';
  const first = new CampaignRanking(store);
  const token = JSON.parse(values.get(key)!).token;
  const second = new CampaignRanking(store);
  assert.equal(JSON.parse(values.get(key)!).token,token);
  first.finish(1, 100, '4'.repeat(18000));
  await first.flush();
  const packed = values.get(key)!;
  assert.ok(packed.length < 500);
  for (let id = 1; id <= 100; id++) second.finish(id, 100, '481'.repeat(6000));
  await second.flush();
  assert.ok(second.temporaryProofs);
  assert.ok(values.get(key)!.length <= MAX_PROFILE_BYTES);
  assert.equal(JSON.parse(values.get(key)!).token,token);
});

test('stale nonempty host keeps faster verified times and pending proofs only for the same racer and season', () => {
  const token = randomUUID();
  const remote = JSON.stringify({ token, season: SEASON, confirmed: {1:1000}, pending: {3:{time:400,inputs:'4'}} });
  const backup = { token, season: SEASON, confirmed: {1:800,3:400}, pending: {2:{time:500,inputs:'444'}} };
  const result = JSON.parse(mergeRankProfile(remote,JSON.stringify(backup)));
  assert.deepEqual(result.confirmed,{1:800,3:400});
  assert.deepEqual(result.pending,backup.pending);
  assert.equal(mergeRankProfile(remote, JSON.stringify({...backup,token:randomUUID()})),remote);
  assert.equal(mergeRankProfile(remote, JSON.stringify({...backup,season:'old'})),remote);
});
