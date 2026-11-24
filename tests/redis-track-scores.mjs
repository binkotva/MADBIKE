// Run with node --experimental-strip-types --test tests/redis-track-scores.mjs
// and redis-server / redis-cli on PATH. The DB has no TCP port or persistence.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { names, pendingName, recordFinish, renameRider, riderTimes, trackBoard } from '../scripts/track-score-store.mjs';
import { backfillTrackScores } from '../scripts/backfill-track-scores.mjs';
import { readTrackRecords } from '../api/campaign.mjs';

const exec = promisify(execFile);
test('per-track scoring against Redis', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'mb-'));
  const socket = join(dir, 'r.sock');
  const run = (...args) => exec('redis-cli', ['-s', socket, '--json', ...args.map(String)]);
  const redis = async (...args) => JSON.parse((await run(...args)).stdout);
  await exec('redis-server', ['--port', '0', '--unixsocket', socket, '--unixsocketperm', '700',
    '--save', '', '--appendonly', 'no', '--daemonize', 'yes', '--dir', dir,
    '--pidfile', join(dir, 'pid'), '--logfile', join(dir, 'redis.log')]);
  t.after(async () => { try { await run('SHUTDOWN', 'NOSAVE'); } finally { await rm(dir, {recursive:true, force:true}); } });
  assert.equal(await redis('PING'), 'PONG');
  const id = n => n.toString(16).padStart(12, '0').padEnd(64, '0');
  const a = id(1), b = id(2), c = id(3);
  const standings = track => redis('ZRANGE', trackBoard(track), 0, 9);

  await t.test('an old one-track finish and pending name migrate exactly once', async () => {
    await redis('HSET', riderTimes(c), '1', '950');
    await redis('SET', pendingName(c), 'Cedar', 'EX', 3600);
    const before = await backfillTrackScores(redis, false);
    assert.equal(before.recordsRead, 1);
    assert.equal(before.scoresToIndex, 1);
    assert.equal(before.namesToPromote, 1);
    assert.deepEqual(await standings(1), []);
    assert.equal((await backfillTrackScores(redis, true)).scoresToIndex, 1);
    assert.deepEqual(await standings(1), [c]);
    assert.deepEqual(await standings(2), []);
    assert.equal(await redis('HGET', names, c), 'Cedar');
    assert.deepEqual(await backfillTrackScores(redis, true),
      {mode:'apply',riderVisits:1,recordsRead:1,scoresToIndex:0,namesToPromote:0});
  });

  await t.test('opposite winners on two tracks; slower, duplicate and concurrent finishes keep one personal best', async () => {
    await renameRider(redis, a, 'Fox');
    await recordFinish(redis, 1, 900, a, 'Stale');
    await recordFinish(redis, 1, 1000, b, 'Fox');
    await recordFinish(redis, 2, 800, b, 'Fox');
    await Promise.all([930, 1000, 900, 930].map(time => recordFinish(redis, 2, time, a, 'Old')));
    assert.equal(await redis('HGET', riderTimes(a), '2'), '900');
    assert.deepEqual(await standings(1), [a, c, b]);
    assert.deepEqual(await standings(2), [b, a]);
    assert.equal(await redis('HGET', names, a), 'Fox');
    await renameRider(redis, a, 'Бирюза');
    await recordFinish(redis, 1, 905, a, 'Fox');
    assert.equal(await redis('HGET', names, a), 'Бирюза');
    assert.deepEqual(await standings(1), [a, c, b]);
    assert.deepEqual(await standings(2), [b, a]);
  });

  await t.test('ten fastest distinct riders, with deterministic ordering for ties at the cutoff', async () => {
    for (let n = 12; n >= 1; n--) await recordFinish(redis, 100, Math.min(10,n) * 100, id(n));
    assert.deepEqual(await standings(100), Array.from({length:10}, (_, i) => id(i + 1)));
    await recordFinish(redis, 100, 50, id(12));
    assert.deepEqual(await standings(100), [id(12), ...Array.from({length:9}, (_, i) => id(i + 1))]);
    assert.equal(await redis('ZCARD', trackBoard(100)), 12);
  });

  await t.test('a chapter batch reads real winners and current names atomically, preserving empty tracks', async () => {
    let commands = 0;
    const counted = (...args) => { commands++; return redis(...args); };
    const records = await readTrackRecords(counted, [2, 1, 99, 100]);
    assert.equal(commands, 1);
    assert.deepEqual(records.slice(0, 3), [
      { track: 2, row: { rider: b.slice(0, 12), time: 800, nickname: 'Fox' } },
      { track: 1, row: { rider: a.slice(0, 12), time: 900, nickname: 'Бирюза' } },
      { track: 99, row: null },
    ]);
    assert.equal(records[3].row.rider, id(12).slice(0, 12));
    assert.equal(records[3].row.time, 50);
    await renameRider(redis, b, 'Cobalt');
    assert.equal((await readTrackRecords(redis, [2]))[0].row.nickname, 'Cobalt');
    await recordFinish(redis, 2, 700, a, 'Stale');
    assert.deepEqual((await readTrackRecords(redis, [2]))[0].row,
      { rider: a.slice(0, 12), time: 700, nickname: 'Бирюза' });
  });
});
