import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { loadTracks } from '../src/tracks.ts';
import { Physics } from '../src/physics.ts';
import { Session } from '../src/session.ts';
import { validTrack } from '../src/progress.ts';
import { MAX_REPLAY_STEPS, decodeStep, SEASON } from '../src/leaderboard-replay.ts';
import { defaultNickname, normalizeNickname } from '../src/leaderboard-name.ts';
import { base, names, trackBoard, redisFromEnv, recordFinish, renameRider } from '../scripts/track-score-store.mjs';

const hash = value => createHash('sha256').update(value).digest('hex');
let courses;
function readPack(file) {
  const data = readFileSync('src/vendor/assets/' + file);
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
}

export function verifyReplay(id, inputs) {
  if (!validTrack(id) || typeof inputs !== 'string'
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

const throttle = "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],60) end; return n";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

// One bounded read of verified track indexes and their current public names.
const firstPlaces = `
local result = {}
for i = 2, #KEYS do
  local first = redis.call('ZRANGE', KEYS[i], 0, 0, 'WITHSCORES')
  if #first > 0 then
    first[3] = redis.call('HGET', KEYS[1], first[1]) or ''
  end
  result[#result + 1] = first
end
return result`;

export async function readTrackRecords(redis, ids) {
  const records = await redis('EVAL', firstPlaces, ids.length + 1, names, ...ids.map(trackBoard));
  if (!Array.isArray(records) || records.length !== ids.length) throw new Error('Invalid records');
  return records.map((record, index) => {
    if (!Array.isArray(record)) throw new Error('Invalid record');
    if (!record.length) return { track: ids[index], row: null };
    const [rider, score, alias] = record;
    const time = Number(score);
    if (record.length !== 3 || typeof rider !== 'string' || !/^[0-9a-f]{64}$/.test(rider)
      || !Number.isSafeInteger(time) || time <= 0) throw new Error('Invalid record');
    return { track: ids[index], row: {
      rider: rider.slice(0, 12), time, nickname: normalizeNickname(alias) ?? defaultNickname(rider),
    } };
  });
}

export default async function campaign(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json');
  const send = (code, value) => { res.statusCode = code; res.end(value === undefined ? undefined : JSON.stringify(value)); };
  if (req.method === 'OPTIONS') return send(204);
  if (!['GET', 'POST'].includes(req.method)) return send(405);
  try {
    const redis = redisFromEnv();
    if (req.method === 'GET') {
      const params = new URL(req.url ?? '/', 'http://localhost').searchParams;
      if (params.has('tracks')) {
        const tracks = params.get('tracks').split(',');
        if (params.has('track') || params.getAll('tracks').length !== 1 || tracks.length > 10
          || !tracks.every(id => /^(?:[1-9][0-9]?|100)$/.test(id))
          || new Set(tracks).size !== tracks.length) return send(400, { error: 'invalid-tracks' });
        return send(200, { season: SEASON, records: await readTrackRecords(redis, tracks.map(Number)) });
      }
      const track = params.get('track');
      if (params.getAll('track').length !== 1 || !/^(?:[1-9][0-9]?|100)$/.test(track)) return send(400, { error: 'invalid-track' });
      const id = Number(track);
      const scores = await redis('ZRANGE', trackBoard(id), 0, 9, 'WITHSCORES');
      const riders = scores.filter((_, index) => index % 2 === 0);
      const aliases = riders.length ? await redis('HMGET', names, ...riders) : [];
      const rows = riders.map((rider, i) => ({
        rider: rider.slice(0, 12), time: Number(scores[i * 2 + 1]), nickname: normalizeNickname(aliases[i]) ?? defaultNickname(rider),
      }));
      return send(200, { season: SEASON, track: id, rows });
    }
    if (!req.headers['content-type']?.startsWith('application/json')) return send(415);
    const data = req.body;
    if (data?.season !== SEASON || typeof data.token !== 'string' || !uuid.test(data.token)) return send(422);
    const profile = data.action === 'profile';
    const nickname = normalizeNickname(data.nickname);
    if (profile && !nickname) return send(422);
    if (!profile && (!validTrack(data.id) || typeof data.inputs !== 'string'
      || data.inputs.length > MAX_REPLAY_STEPS || !/^[0-8]+$/.test(data.inputs))) return send(422);
    const network = hash(String(req.headers['x-vercel-forwarded-for'] ?? req.socket.remoteAddress));
    if (await redis('EVAL', throttle, 1, base + ':rate:' + network) > 120) return send(429);
    const rider = hash(data.token);
    if (profile) {
      await renameRider(redis, rider, nickname);
      return send(200, { nickname });
    }
    const time = verifyReplay(data.id, data.inputs);
    if (time === null) return send(422);
    await recordFinish(redis, data.id, time, rider, nickname);
    return send(200, { time });
  } catch { return send(503, { error: 'ranking-unavailable' }); }
}
