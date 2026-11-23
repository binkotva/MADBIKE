import { SEASON } from '../src/leaderboard-replay.ts';

export const base = 'mad-bike:{' + SEASON + '}';
export const names = base + ':public-names';
export const trackBoard = id => base + ':track:' + id;
export const riderTimes = rider => base + ':rider:' + rider;
export const pendingName = rider => base + ':profile:' + rider;

export function redisFromEnv() {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (!url || !token) throw new Error('Redis unavailable');
  return async (...command) => {
    const response = await fetch(url, {
      method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(command), signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) throw new Error('Redis unavailable');
    const payload = await response.json();
    if ('error' in payload || !('result' in payload)) throw new Error('Redis command failed');
    return payload.result;
  };
}

// Update the durable personal record and its track index in one operation. A
// slower resubmission can also index a better, previously verified legacy time.
const accept = `
local best = redis.call('HGET', KEYS[1], ARGV[1])
if not best or tonumber(ARGV[2]) < tonumber(best) then
  best = ARGV[2]
  redis.call('HSET', KEYS[1], ARGV[1], best)
end
redis.call('ZADD', KEYS[2], 'LT', best, ARGV[3])
local alias = redis.call('GET', KEYS[4]) or ARGV[4]
if alias ~= '' then redis.call('HSETNX', KEYS[3], ARGV[3], alias) end
redis.call('DEL', KEYS[4])
return 1`;

const rename = `
if redis.call('EXISTS', KEYS[1]) == 1 then
  redis.call('HSET', KEYS[2], ARGV[1], ARGV[2])
  redis.call('DEL', KEYS[3])
else
  redis.call('SET', KEYS[3], ARGV[2], 'EX', 2592000)
end
return 1`;

export function recordFinish(redis, id, time, rider, nickname) {
  return redis('EVAL', accept, 4, riderTimes(rider), trackBoard(id), names, pendingName(rider), id, time, rider, nickname ?? '');
}

export function renameRider(redis, rider, nickname) {
  return redis('EVAL', rename, 3, riderTimes(rider), names, pendingName(rider), rider, nickname);
}
