import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { normalizeNickname, defaultNickname } from '../src/leaderboard-name.ts';
import { Records } from '../src/records.ts';
import { archive, tracks } from './fixtures/courses.ts';
import { Physics, NEUTRAL } from '../src/physics.ts';
import { Session } from '../src/session.ts';
import { encodeStep, SEASON } from '../src/leaderboard-replay.ts';
import { CampaignRanking, mergeRankProfile, MAX_PROFILE_BYTES } from '../src/leaderboard.ts';
import handler, { verifyReplay } from '../api/campaign.mjs';

test('personal bests survive reload and only a faster run improves the same track', async () => {
  const storage = new Map<string,string>();
  const getStore = () => ({getItem: (key: string) => storage.get(key) ?? null, setItem: (k: string,v: string) => {storage.set(k,v);}});
  const records = new Records(getStore);
  await records.useCourses(tracks);
  records.finish(1, 5000);
  records.finish(100, 8000);
  records.finish(1, 6000);
  records.finish(1, 4500);
  const reopened = new Records(getStore);
  await reopened.useCourses(tracks);
  assert.equal(reopened.get(1), 4500);
  assert.equal(reopened.get(100), 8000);
  assert.equal(reopened.get(2), undefined);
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
  assert.equal(first.hadSavedProfile, false);
  first.finish(1, 100, '444');
  await first.flush();
  first.finish(1, 80, '488');
  const reopened = new CampaignRanking(getStore);
  assert.equal(reopened.hadSavedProfile, true);
  ready = true;
  await reopened.flush();
  assert.deepEqual(submitted, ['444','488']);
  assert.equal(reopened.verified, 1);
  reopened.finish(1, 100, '444');
  await reopened.flush();
  assert.deepEqual(submitted, ['444','488']);
});

test('explicit leaderboard refresh retries a failed proof immediately while passive reads keep backoff', async t => {
  const values = new Map<string, string>();
  const racer = new CampaignRanking(() => ({ getItem: k => values.get(k) ?? null,
    setItem: (k, v) => { values.set(k, v); } }));
  let online = false;
  let posts = 0;
  t.mock.method(globalThis, 'fetch', async (_url: unknown, options: RequestInit) => {
    if (options.method !== 'POST') return Response.json({ season: SEASON, track: 1, rows: [] });
    posts++;
    const proof = JSON.parse(String(options.body));
    assert.equal(proof.id, 1);
    assert.equal(proof.inputs, '488');
    return online ? Response.json({ time: 80 }) : new Response(null, { status: 503 });
  });
  racer.finish(1, 80, '488');
  await racer.flush();
  online = true;
  assert.deepEqual(await racer.rows(1), []);
  assert.equal(posts, 1);
  assert.equal(racer.verified, 0);
  assert.deepEqual(await racer.rows(1, { retryPending: true }), []);
  assert.equal(racer.verified, 1);
  assert.equal(posts, 2);
  assert.equal(racer.submissionState(1), 'confirmed');
});

test('a successful empty GET does not hide the failed pending proof for that track', async t => {
  const values = new Map<string, string>();
  const racer = new CampaignRanking(() => ({ getItem: k => values.get(k) ?? null,
    setItem: (k, v) => { values.set(k, v); } }));
  t.mock.method(globalThis, 'fetch', async (url: unknown, options: RequestInit) => options.method === 'POST'
    ? new Response(null, { status: 503 })
    : Response.json({ season: SEASON, track: Number(new URL(String(url)).searchParams.get('track')), rows: [] }));
  racer.finish(1, 80, '488');
  assert.deepEqual(await racer.rows(1), []);
  assert.equal(racer.submissionState(1), 'pending');
  assert.equal(racer.submissionState(2), 'none');
  assert.equal(new CampaignRanking(() => ({ getItem: k => values.get(k) ?? null, setItem() {} })).submissionState(1), 'pending');
});

test('public endpoint distinguishes absent database from a genuinely empty leaderboard', async t => {
  const result = () => ({ statusCode: 0, body:'', setHeader(){}, end(value?: string){this.body=value ?? ''; } });
  const previous = Object.fromEntries(['UPSTASH_REDIS_REST_URL','UPSTASH_REDIS_REST_TOKEN','KV_REST_API_URL','KV_REST_API_TOKEN'].map(k => [k, process.env[k]]));
  t.after(() => { for (const [k,v] of Object.entries(previous)) {if(v === undefined) delete process.env[k]; else process.env[k]=v;} });
  for (const key of Object.keys(previous)) delete process.env[key];
  const absent = result();
  await handler({method:'GET',url:'/api/campaign?track=47'}, absent);
  assert.equal(absent.statusCode,503);
  process.env.UPSTASH_REDIS_REST_URL='https://example.invalid';
  process.env.UPSTASH_REDIS_REST_TOKEN=randomUUID();
  t.mock.method(globalThis,'fetch', async (_url: unknown,opts: RequestInit) => {
    const command = JSON.parse(String(opts.body));
    assert.deepEqual(command, ['ZRANGE', 'mad-bike:{' + SEASON + '}:track:47', 0, 9, 'WITHSCORES']);
    return Response.json({result: []});
  });
  const empty = result();
  await handler({method:'GET',url:'/api/campaign?track=47'}, empty);
  assert.deepEqual(JSON.parse(empty.body),{season: SEASON,track:47,rows:[]});
  for (const query of ['', '?track=0', '?track=101', '?track=1.2', '?track=3&track=4']) {
    const invalid = result();
    await handler({method:'GET',url:'/api/campaign' + query}, invalid);
    assert.equal(invalid.statusCode,400);
  }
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


test('a current season checkpoint survives an older remote season for the same signed racer', () => {
  const token = randomUUID();
  const old = JSON.stringify({token, season:'previous', confirmed:{}, pending:{}});
  const current = JSON.stringify({token, season:SEASON, confirmed:{1:920}, pending:{2:{time:820,inputs:'4'}}});
  assert.equal(mergeRankProfile(old,current),current);
});

test('nickname edits survive reload, rejected renames and an older cloud snapshot', async t => {
  const db = new Map<string,string>();
  const storage = () => ({getItem:(k:string)=>db.get(k) ?? null,setItem:(k:string,v:string)=>{db.set(k,v);}});
  const racer = new CampaignRanking(storage);
  const key = 'gravity:rank-profile:v1';
  const older = db.get(key)!;
  const token = JSON.parse(older).token;
  const rider = createHash('sha256').update(token).digest('hex').slice(0,12);
  assert.equal(await racer.nickname(), defaultNickname(rider));
  let online = true;
  const payloads: string[] = [];
  t.mock.method(globalThis,'fetch',async (_url: unknown, options: RequestInit) => {
    if (!options.body) {
      assert.equal(new URL(String(_url)).searchParams.get('track'), '23');
      return Response.json({season:SEASON,track:23,rows:[{rider,nickname:'Red Кот',time:90000}]});
    }
    const body = JSON.parse(String(options.body)); payloads.push(body);
    assert.equal(body.token,token); assert.equal(body.action,'profile');
    return online ? Response.json({nickname:body.nickname}) : new Response(null,{status:503});
  });
  assert.equal(normalizeNickname('  Red   Кот '),'Red Кот');
  for (const bad of ['a','constructor!','<b>racer</b>','1234567890123456789','abc\u202edef'])
    assert.equal(normalizeNickname(bad),undefined);
  await racer.rename('  Red   Кот ');
  assert.equal(await new CampaignRanking(storage).nickname(),'Red Кот');
  const fresh = db.get(key)!;
  assert.equal(JSON.parse(mergeRankProfile(older,fresh)).nickname,'Red Кот');
  await assert.rejects(racer.rename('><')); assert.equal(payloads.length,1);
  online=false; await assert.rejects(racer.rename('Different'));
  assert.equal(db.get(key),fresh);
  assert.deepEqual(await racer.rows(23),[{rider,nickname:'Red Кот',time:90000,own:true}]);
});

test('public ranking projects sorted track times with display names and never exposes the private token', async t => {
  const previous = [process.env.UPSTASH_REDIS_REST_URL,process.env.UPSTASH_REDIS_REST_TOKEN];
  t.after(() => {
    for (const [i,key] of ['UPSTASH_REDIS_REST_URL','UPSTASH_REDIS_REST_TOKEN'].entries()) {
      if (previous[i] === undefined) delete process.env[key]; else process.env[key]=previous[i];
    }
  });
  process.env.UPSTASH_REDIS_REST_URL='https://example.invalid';
  process.env.UPSTASH_REDIS_REST_TOKEN='test';
  const token=randomUUID();
  const rider=createHash('sha256').update(token).digest('hex');
  const older=createHash('sha256').update(randomUUID()).digest('hex');
  let alias='';
  t.mock.method(globalThis,'fetch',async (_url: unknown,options: RequestInit) => {
    const [cmd,...args] = JSON.parse(String(options.body));
    if (cmd==='EVAL' && args[1]===1) return Response.json({result:1});
    if (cmd==='EVAL' && args[1]===3) {
      assert.equal(args.at(-2),rider); alias=args.at(-1); return Response.json({result:1});
    }
    if (cmd==='ZRANGE') {
      assert.deepEqual(args, ['mad-bike:{' + SEASON + '}:track:7', 0, 9, 'WITHSCORES']);
      return Response.json({result:[rider,'12000',older,'14000']});
    }
    assert.equal(cmd,'HMGET'); assert.deepEqual(args.slice(1),[rider,older]);
    return Response.json({result:[alias,null]});
  });
  async function call(method: string, body?: object) {
    const res={statusCode:0,body:'',setHeader(){},end(value?:string){this.body=value ?? '';}};
    await handler({method,url:'/api/campaign?track=7',headers:{'content-type':'application/json'},socket:{remoteAddress:'127.0.0.1'},body},res);
    return res;
  }
  assert.equal((await call('POST',{season:SEASON,action:'profile',token,nickname:'<r>'})).statusCode,422);
  assert.equal((await call('POST',{season:SEASON,action:'profile',token,nickname:'Гонщик 1'})).statusCode,200);
  const board=await call('GET');
  assert.equal(board.statusCode,200); assert.ok(!board.body.includes(token)); assert.ok(!board.body.includes(rider));
  assert.deepEqual(JSON.parse(board.body).rows, [
    {rider:rider.slice(0,12),time:12000,nickname:'Гонщик 1'},
    {rider:older.slice(0,12),time:14000,nickname:defaultNickname(older)}
  ]);
});

test('client isolates the selected track and identifies racers who share a nickname', async t => {
  const token = randomUUID();
  const racer = new CampaignRanking(() => ({
    getItem: () => JSON.stringify({token,season:SEASON,confirmed:{},pending:{}}), setItem() {},
  }));
  const rider = createHash('sha256').update(token).digest('hex').slice(0,12);
  let responseTrack = 2;
  t.mock.method(globalThis, 'fetch', async () => Response.json({season:SEASON,track:responseTrack,
    rows: [{rider,nickname:'Bolt',time:900}, {rider:'aaaaaaaabbbb',nickname:'Bolt',time:920}]}));
  await assert.rejects(racer.rows(1), /Invalid ranking response/);
  responseTrack = 1;
  assert.deepEqual((await racer.rows(1)).map(row => row.own), [true, false]);
  await assert.rejects(racer.rows(101), /Invalid track/);
});
