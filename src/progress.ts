import { PACK_HASH } from './tracks.ts';

export const PROGRESS_KEY = `gravity:progress:v2:${PACK_HASH}`;
export type Progress = {
  version: 2;
  completed: number[];
  times: Record<string, Record<string, number>>;
  legacy: Record<string, number>;
};

export function validTime(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value % 10 === 0;
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function validTrack(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 100;
}

/** Shared validator for the archived v1 map and each independent geometry version. */
export function parseBests(raw: string | null): Map<number, number> {
  const data: unknown = raw ? JSON.parse(raw) : {};
  if (!object(data)) throw new Error('Invalid records');
  const bests = new Map<number, number>();
  for (const [key, time] of Object.entries(data)) {
    const id = Number(key);
    if (String(id) === key && validTrack(id) && validTime(time)) bests.set(id, time);
  }
  return bests;
}

export function parseProgress(raw: string | null, legacyRaw: string | null = null): Progress {
  const legacy = Object.fromEntries(parseBests(legacyRaw));
  const result: Progress = { version: 2, completed: Object.keys(legacy).map(Number), times: {}, legacy };
  if (raw === null) return result;
  const data: unknown = JSON.parse(raw);
  if (!object(data) || data.version !== 2 || !Array.isArray(data.completed)
    || !object(data.times) || !object(data.legacy)) throw new Error('Invalid progress');
  const archived = parseBests(JSON.stringify(data.legacy));
  for (const [id, time] of archived) result.legacy[id] = Math.min(result.legacy[id] ?? time, time);
  const completed = new Set([...result.completed, ...data.completed.filter(validTrack), ...archived.keys()]);
  for (const [version, times] of Object.entries(data.times)) {
    if (!/^[a-zA-Z0-9:-]{1,100}$/.test(version)) continue;
    const bests = parseBests(JSON.stringify(times));
    result.times[version] = Object.fromEntries(bests);
    for (const id of bests.keys()) completed.add(id);
  }
  result.completed = [...completed].sort((a, b) => a - b);
  return result;
}

export function mergeProgress(first: Progress, second: Progress): Progress {
  const result = parseProgress(JSON.stringify(first));
  result.completed = [...new Set([...first.completed, ...second.completed])].sort((a, b) => a - b);
  for (const [id, time] of Object.entries(second.legacy)) result.legacy[id] = Math.min(result.legacy[id] ?? time, time);
  for (const [version, times] of Object.entries(second.times)) {
    const target = Object.hasOwn(result.times, version) ? result.times[version] : {};
    for (const [id, time] of Object.entries(times)) target[id] = Math.min(target[id] ?? time, time);
    result.times[version] = target;
  }
  return result;
}
