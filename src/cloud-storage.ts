import { PROGRESS_KEY, parseProgress, mergeProgress } from './progress.ts';
import { parseBests, isLookId, RECORDS_KEY, RIDERS_KEY } from './records.ts';
import { TUTORIAL_KEYS } from './tutorial.ts';
import { PREFERENCE_KEY } from './music.ts';

export type SaveStorage = Pick<Storage, 'getItem' | 'setItem'> & {
  readonly persistent?: boolean;
  activateControls?(): void;
  flush?(): Promise<void>;
};
export const MIGRATION_KEY = `${PROGRESS_KEY}:crazygames-migrated`;

function validPreference(key: string, value: string): boolean {
  if (key !== RIDERS_KEY) return value === 'true' || value === 'false';
  try {
    const data: unknown = JSON.parse(value);
    return typeof data === 'object' && data !== null
      && 'selected' in data && isLookId(data.selected)
      && 'granted' in data && Array.isArray(data.granted)
      && 'unseen' in data && Array.isArray(data.unseen);
  } catch {
    return false;
  }
}

/** SDK data is authoritative after migration. Never remove or update the legacy save. */
export function migrateLocalSave(cloud: SaveStorage, localStorage: () => SaveStorage): void {
  if (cloud.getItem(MIGRATION_KEY) === 'true') return;
  let local: SaveStorage;
  let localRecords: string | null;
  try {
    local = localStorage();
    localRecords = local.getItem(RECORDS_KEY);
  } catch {
    // An inaccessible browser store must not prevent using valid SDK progress.
    return;
  }
  const cloudRecords = cloud.getItem(RECORDS_KEY);
  const bests = parseBests(cloudRecords);
  try {
    for (const [id, time] of parseBests(localRecords)) {
      bests.set(id, Math.min(bests.get(id) ?? time, time));
    }
  } catch {
    // Keep malformed legacy data untouched; it must not replace cloud progress.
  }
  let progress = parseProgress(cloud.getItem(PROGRESS_KEY), cloudRecords);
  try {
    progress = mergeProgress(progress, parseProgress(local.getItem(PROGRESS_KEY), localRecords));
  } catch {
    // A malformed newer local save must not overwrite valid cloud data.
    progress = mergeProgress(progress, parseProgress(null, JSON.stringify(Object.fromEntries(bests))));
  }
  const writes = new Map<string, string>();
  writes.set(PROGRESS_KEY, JSON.stringify(progress));
  if (bests.size) writes.set(RECORDS_KEY, JSON.stringify(Object.fromEntries(bests)));
  for (const key of [RIDERS_KEY, ...TUTORIAL_KEYS, PREFERENCE_KEY]) {
    const existing = cloud.getItem(key);
    let legacy: string | null;
    try { legacy = local.getItem(key); } catch { continue; }
    if (legacy === null || !validPreference(key, legacy)) continue;
    if (TUTORIAL_KEYS.includes(key) && legacy === 'true') writes.set(key, 'true');
    else if (existing === null) writes.set(key, legacy);
  }
  // Read everything before writing. Partial write failures are retryable and idempotent.
  for (const [key, value] of writes) cloud.setItem(key, value);
  cloud.setItem(MIGRATION_KEY, 'true');
}
