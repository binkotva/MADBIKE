import { pathToFileURL } from 'node:url';
import { names, pendingName, redisFromEnv, riderTimes, trackBoard } from './track-score-store.mjs';

// The previous release saved at most 100 verified track times per rider hash.
// Process one rider atomically; the live finish endpoint can improve scores
// during a migration. Running the migration again preserves faster scores.
const indexRider = `
local fields = redis.call('HGETALL', KEYS[1])
local count, changed, named = 0, 0, 0
for i = 1, #fields, 2 do
  local id = tonumber(fields[i])
  local score = tonumber(fields[i + 1])
  if id and id >= 1 and id <= 100 and id == math.floor(id) and score and score > 0 and score == math.floor(score) then
    count = count + 1
    local board = KEYS[3 + id]
    local old = redis.call('ZSCORE', board, ARGV[1])
    if not old or score < tonumber(old) then
      changed = changed + 1
      if ARGV[2] == 'apply' then redis.call('ZADD', board, score, ARGV[1]) end
    end
  end
end
local alias = redis.call('GET', KEYS[3])
if count > 0 and alias then
  if redis.call('HEXISTS', KEYS[2], ARGV[1]) == 0 then
    named = 1
    if ARGV[2] == 'apply' then redis.call('HSET', KEYS[2], ARGV[1], alias) end
  end
  if ARGV[2] == 'apply' then redis.call('DEL', KEYS[3]) end
end
return { count, changed, named }`;

export async function backfillTrackScores(redis, apply) {
  const prefix = riderTimes('');
  const boards = Array.from({ length: 100 }, (_, i) => trackBoard(i + 1));
  const mode = apply ? 'apply' : 'dry-run';
  const report = { mode, riderVisits: 0, recordsRead: 0, scoresToIndex: 0, namesToPromote: 0 };
  let cursor = '0';
  do {
    const [next, keys] = await redis('SCAN', cursor, 'MATCH', prefix + '*', 'COUNT', 50);
    for (const key of keys) {
      const rider = key.slice(prefix.length);
      if (!/^[0-9a-f]{64}$/.test(rider)) continue;
      const [read, changed, named] = await redis('EVAL', indexRider, 3 + boards.length,
        key, names, pendingName(rider), ...boards, rider, mode);
      report.riderVisits++;
      report.recordsRead += read;
      report.scoresToIndex += changed;
      report.namesToPromote += named;
    }
    cursor = String(next);
  } while (cursor !== '0');
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const mode = process.argv[2] ?? '--dry-run';
  if (!['--dry-run', '--apply'].includes(mode) || process.argv.length > 3) {
    throw new Error('Expected --dry-run or --apply');
  }
  console.log(JSON.stringify(await backfillTrackScores(redisFromEnv(), mode === '--apply')));
}
