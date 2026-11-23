import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { loadTracks } from '../src/tracks.ts';
import { Physics } from '../src/physics.ts';
import { Session } from '../src/session.ts';
import { MAX_REPLAY_STEPS, decodeStep, SEASON } from '../src/leaderboard-replay.ts';

import { defaultNickname, normalizeNickname } from '../src/leaderboard-name.ts';

const base = 'mad-bike:{' + SEASON + '}';
const names = base + ':public-names';
const board = base + ':times';
const hash = value => createHash('sha256').update(value).digest('hex');
let courses;
function readPack(file) {
  const data = readFileSync('src/vendor/assets/' + file);
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
}

export function verifyReplay(id, inputs) {
  if (!Number.isInteger(id) || id < 1 || id > 100 || typeof inputs !== 'string'
    || inputs.length > MAX_REPLAY_STEPS || !/^[0-8]+$/.test(inputs)) return null;
  courses ??= loadTracks(readPack('gd-pro-100.mrg'), readPack('levels.mrg'));
  const track = courses[id - 1];
  const physics = new Physics(track.sourceArchive, track);
  const session = new Session(courses.length);
  session.selectLevel(id - 1);
  for (let step = 0; step < inputs.length; step++) {
    const finish = session.tick(physics.step(decodeStep(inputs.charCodeAt(step) - 48)));
    if (finish) return step === inputs.length - 1 && finish.time > 0 ? finish.time : null;
    if (!session.simulating) break;
  }
  return null;
}

const accept = `
local old = redis.call('HGET', KEYS[1], ARGV[1])
if not old or tonumber(ARGV[2]) < tonumber(old) then
  redis.call('HSET', KEYS[1], ARGV[1], ARGV[2])
  if redis.call('HLEN', KEYS[1]) == 100 then
    local sum = 0
    for _, time in ipairs(redis.call('HVALS', KEYS[1])) do sum = sum + tonumber(time) end
    redis.call('ZADD', KEYS[2], sum, ARGV[3])
    local alias = redis.call('GET', KEYS[4]) or ARGV[4]
    if alias ~= '' then redis.call('HSETNX', KEYS[3], ARGV[3], alias) end
    redis.call('DEL', KEYS[4])
  end
end
return 1`;
const saveName = `
if redis.call('ZSCORE', KEYS[2], ARGV[1]) then
  redis.call('HSET', KEYS[1], ARGV[1], ARGV[2])
else
  redis.call('SET', KEYS[3], ARGV[2], 'EX', 2592000)
end
return 1`;
const throttle = "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],60) end; return n";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export default async function campaign(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json');
  const send = (code, value) => { res.statusCode = code; res.end(value === undefined ? undefined : JSON.stringify(value)); };
  if (req.method === 'OPTIONS') return send(204);
  if (!['GET', 'POST'].includes(req.method)) return send(405);
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (!url || !token) return send(503, { error: 'ranking-unavailable' });
  async function redis(...command) {
    const response = await fetch(url, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(command), signal: AbortSignal.timeout(4000) });
    if (!response.ok) throw new Error('Redis unavailable');
    const payload = await response.json();
    if ('error' in payload || !('result' in payload)) throw new Error('Redis failure');
    return payload.result;
  }
  try {
    if (req.method === 'GET') {
      const scores = await redis('ZRANGE', board, 0, 9, 'WITHSCORES');
      const riders = scores.filter((_, index) => index % 2 === 0);
      const aliases = riders.length ? await redis('HMGET', names, ...riders) : [];
      const rows = riders.map((rider, i) => ({
        rider: rider.slice(0, 12), total: Number(scores[i * 2 + 1]), nickname: normalizeNickname(aliases[i]) ?? defaultNickname(rider),
      }));
      res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=5');
      return send(200, { season: SEASON, rows });
    }
    if (!req.headers['content-type']?.startsWith('application/json')) return send(415);
    const data = req.body;
    if (data?.season !== SEASON || typeof data.token !== 'string' || !uuid.test(data.token)) return send(422);
    const profile = data.action === 'profile';
    const nickname = normalizeNickname(data.nickname);
    if (profile && !nickname) return send(422);
    if (!profile && (!Number.isInteger(data.id) || data.id < 1 || data.id > 100 || typeof data.inputs !== 'string'
      || data.inputs.length > MAX_REPLAY_STEPS || !/^[0-8]+$/.test(data.inputs))) return send(422);
    const network = hash(String(req.headers['x-vercel-forwarded-for'] ?? req.socket.remoteAddress));
    if (await redis('EVAL', throttle, 1, base + ':rate:' + network) > 120) return send(429);
    const rider = hash(data.token);
    if (profile) {
      // Store public names only for entrants; unauthenticated visitors cannot grow the global hash.
      // Each profile (including a new player) gets an expiring per-rider placeholder until qualifying.
      await redis('EVAL', saveName, 3, names, board, base + ':profile:' + rider, rider, nickname);
      return send(200, { nickname });
    }
    const time = verifyReplay(data.id, data.inputs);
    if (time === null) return send(422);
    await redis('EVAL', accept, 4, base + ':rider:' + rider, board, names, base + ':profile:' + rider, data.id, time, rider, normalizeNickname(data.nickname) ?? '');
    return send(200, { time });
  } catch { return send(503, { error: 'ranking-unavailable' }); }
}
