import { mergeRankProfile } from './leaderboard.ts';
import type { SaveStorage } from './cloud-storage.ts';
import { PROGRESS_KEY, parseProgress, mergeProgress } from './progress.ts';
import { RECORDS_KEY, RIDERS_KEY, isLookId } from './records.ts';
import { TUTORIAL_KEYS } from './tutorial.ts';
import { PREFERENCE_KEY, VOLUME_KEY } from './music.ts';
import { CONTROL_LAYOUT_KEY, parseControlLayout } from './control-layout.ts';

export type PlaygamaStoragePort = {
  get(keys: string[], tryParseJson: boolean): Promise<unknown>;
  set(keys: string[], values: string[]): Promise<void | false>;
  readonly mode?: 'cloud' | 'local';
};
const RANK_PROFILE_KEY = 'gravity:rank-profile:v1';
const KEYS = [RANK_PROFILE_KEY, PROGRESS_KEY, RECORDS_KEY, RIDERS_KEY, ...TUTORIAL_KEYS, PREFERENCE_KEY, VOLUME_KEY, CONTROL_LAYOUT_KEY];
const LEGACY_PENDING_KEY = `${PROGRESS_KEY}:playgama-pending`;
const LEGACY_OWNER_KEY = `${PROGRESS_KEY}:playgama-legacy-owner`;
export const PENDING_KEY = `${LEGACY_PENDING_KEY}:guest`;

/** SDK promises can remain unresolved when the portal or network drops during startup. */
export function playgamaBootStep<T>(request: Promise<T>, step: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const deadline = setTimeout(() => reject(new Error(`Playgama timed out: ${step}`)), 12000);
    request.then(value => { clearTimeout(deadline); resolve(value); },
      error => { clearTimeout(deadline); reject(error); });
  });
}

function validPreference(key: string, value: string): boolean {
  if (key === VOLUME_KEY) return /^(100|[1-9]?\d)$/.test(value);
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

/** Hydrated transport cache; Records still owns progress and its merge/schema rules. */
export class PlaygamaStorage implements SaveStorage {
  private readonly values = new Map<string, string>();
  private readonly pending = new Map<string, string>();
  private readonly sdk: PlaygamaStoragePort;
  private local: SaveStorage | undefined;
  private writing: Promise<void> | undefined;
  private flushRequested = false;
  private deferredControls: string | null = null;

  private readonly journalKey: string;
  private readonly checkpointKey: string;
  private readonly rankCheckpointKey: string;

  private constructor(sdk: PlaygamaStoragePort, profile: string) {
    this.journalKey = `${LEGACY_PENDING_KEY}:${profile}`;
    this.checkpointKey = `${PROGRESS_KEY}:playgama-checkpoint:${profile}`;
    this.rankCheckpointKey = `${RANK_PROFILE_KEY}:playgama-checkpoint:${profile}`;
    this.sdk = sdk;
  }

  static async load(sdk: PlaygamaStoragePort, localStorage: () => SaveStorage, profile = 'guest'): Promise<PlaygamaStorage> {
    const storage = new PlaygamaStorage(sdk, profile);
    const legacy = new Map<string, string>();
    const journal = new Map<string, string>();
    let checkpoint: string | null = null;
    let rankCheckpoint: string | null = null;
    let pendingRaw: string | null = null;
    // Capture first: Bridge may migrate and remove raw local keys during its reads.
    try {
      storage.local = localStorage();
      rankCheckpoint = storage.local.getItem(storage.rankCheckpointKey);
      pendingRaw = storage.local.getItem(storage.journalKey);
      checkpoint = storage.local.getItem(storage.checkpointKey);
      const owner = storage.local.getItem(LEGACY_OWNER_KEY);
      if (owner === null || owner === profile) {
        const old = storage.local.getItem(LEGACY_PENDING_KEY);
        const hasOldJournal = old !== null && old !== '{}';
        const raw = new Map<string, string>();
        for (const key of KEYS) {
          if (key === RANK_PROFILE_KEY) continue;
          const value = storage.local.getItem(key);
          if (value !== null) raw.set(key, value);
        }
        if (raw.size || hasOldJournal) {
          // Unscoped saves predate accounts. Only their first migrating profile may reuse them.
          if (owner === null) storage.local.setItem(LEGACY_OWNER_KEY, profile);
          for (const [key, value] of raw) legacy.set(key, value);
          if (pendingRaw === null && hasOldJournal) {
            pendingRaw = old;
            storage.local.setItem(storage.journalKey, old);
            storage.local.setItem(LEGACY_PENDING_KEY, '{}');
          }
        }
      }
    } catch {
      // SDK storage may work even when Safari denies access to localStorage.
      storage.local = undefined;
    }
    if (pendingRaw !== null) {
      const data: unknown = JSON.parse(pendingRaw);
      if (typeof data !== 'object' || data === null || Array.isArray(data)) throw new Error('Invalid pending save');
      for (const [key, value] of Object.entries(data)) {
        if (KEYS.includes(key) && typeof value === 'string') journal.set(key, value);
      }
      // Preserve an unreadable interrupted write instead of clearing its only backup.
      parseProgress(journal.get(PROGRESS_KEY) ?? null, journal.get(RECORDS_KEY) ?? null);
    }
    if (sdk.mode === 'local' && !storage.local) {
      throw new Error('Playgama local storage unavailable');
    }
    const result = await playgamaBootStep(sdk.get([...KEYS], false), 'read campaign');
    if (!Array.isArray(result) || result.length !== KEYS.length
      || result.some((value, index) => KEYS[index] !== CONTROL_LAYOUT_KEY && value !== null && typeof value !== 'string')) {
      throw new Error('Invalid Playgama storage response');
    }
    KEYS.forEach((key, index) => {
      if (key === CONTROL_LAYOUT_KEY && !parseControlLayout(result[index])) return;
      if (result[index] !== null) storage.values.set(key, result[index]);
    });
    // A failed or malformed SDK read must never become an empty writable campaign.
    let progress = parseProgress(storage.getItem(PROGRESS_KEY), storage.getItem(RECORDS_KEY));
    if (checkpoint) {
      try {
        progress = mergeProgress(progress, parseProgress(checkpoint));
      } catch {
        // A damaged extra copy must not prevent opening valid cloud data.
      }
    }
    for (const source of [legacy, journal]) {
      try {
        progress = mergeProgress(progress, parseProgress(source.get(PROGRESS_KEY) ?? null, source.get(RECORDS_KEY) ?? null));
      } catch {
        // Leave malformed browser data untouched; it cannot replace valid SDK data.
      }
    }
    const merged = JSON.stringify(progress);
    if (progress.completed.length || storage.values.has(PROGRESS_KEY)) {
      storage.queue(PROGRESS_KEY, merged);
    }
    for (const key of [RIDERS_KEY, ...TUTORIAL_KEYS, PREFERENCE_KEY, VOLUME_KEY]) {
      for (const source of [legacy, journal]) {
        const value = source.get(key);
        if (value === undefined || !validPreference(key, value)) continue;
        if (TUTORIAL_KEYS.includes(key) ? value === 'true' || !storage.values.has(key)
          : !storage.values.has(key) || source === journal) {
          storage.queue(key, value);
        }
      }
    }
    let rankProfile = storage.getItem(RANK_PROFILE_KEY);
    for (const localRank of [journal.get(RANK_PROFILE_KEY), rankCheckpoint]) {
      if (localRank) rankProfile = rankProfile ? mergeRankProfile(rankProfile, localRank) : localRank;
    }
    if (rankProfile !== null) storage.queue(RANK_PROFILE_KEY, rankProfile);
    const interruptedChoice = parseControlLayout(journal.get(CONTROL_LAYOUT_KEY));
    const legacyChoice = parseControlLayout(legacy.get(CONTROL_LAYOUT_KEY));
    if (interruptedChoice) {
      // This is old explicit intent: preserve its existing retry/journal lifecycle.
      storage.values.set(CONTROL_LAYOUT_KEY, interruptedChoice);
      storage.pending.set(CONTROL_LAYOUT_KEY, interruptedChoice);
    } else if (!storage.values.has(CONTROL_LAYOUT_KEY) && legacyChoice) {
      storage.values.set(CONTROL_LAYOUT_KEY, legacyChoice);
      storage.deferredControls = legacyChoice;
    }
    if (sdk.mode === 'local') {
      for (const [key, value] of storage.values) {
        if (key !== CONTROL_LAYOUT_KEY) storage.pending.set(key, value);
      }
    }
    storage.backup();
    // Hydration is complete. A delayed cloud write must not trap the player on the loader.
    void storage.flush();
    return storage;
  }

  get persistent(): boolean {
    try {
      return this.sdk.mode !== 'local' && this.pending.size === 0;
    } catch {
      return false;
    }
  }

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    if (!KEYS.includes(key)) throw new Error(`Unsupported Playgama save key: ${key}`);
    if (key === CONTROL_LAYOUT_KEY) {
      if (!parseControlLayout(value)) throw new Error('Invalid control layout');
      this.deferredControls = null;
      // Same-value Apply can retry a recovered, not-yet-backfilled choice.
      this.pending.set(key, value);
    }
    this.queue(key, value);
    this.backup();
    void this.flush();
  }

  activateControls(): void {
    const value = this.deferredControls;
    this.deferredControls = null;
    if (!value || this.values.get(CONTROL_LAYOUT_KEY) !== value || this.pending.has(CONTROL_LAYOUT_KEY)) return;
    this.pending.set(CONTROL_LAYOUT_KEY, value);
    this.backup();
    void this.flush();
  }

  private queue(key: string, value: string): void {
    if (this.values.get(key) === value) return;
    this.values.set(key, value);
    this.pending.set(key, value);
  }

  private backup(): void {
    try {
      // Separate from SDK keys: its older in-flight write must not delete our newer backup.
      this.local?.setItem(this.journalKey, JSON.stringify(Object.fromEntries(this.pending)));
      const rank = this.values.get(RANK_PROFILE_KEY);
      if (this.local && rank && this.local.getItem(this.rankCheckpointKey) !== rank) {
        this.local.setItem(this.rankCheckpointKey, rank);
      }
      const progress = this.values.get(PROGRESS_KEY);
      if (this.local && progress) {
        const previous = this.local.getItem(this.checkpointKey);
        if (previous !== progress) {
          // Keep acknowledged finishes too: a later successful SDK read can return stale data.
          let merged = parseProgress(progress);
          try {
            merged = mergeProgress(parseProgress(previous), merged);
          } catch {
            // Repair an invalid extra copy from the current validated campaign.
          }
          this.local.setItem(this.checkpointKey, JSON.stringify(merged));
        }
      }
    } catch {
      // The SDK remains the primary persistence route; a backup is best effort.
    }
  }

  flush(): Promise<void> {
    if (this.writing) {
      this.flushRequested = true;
      return this.writing;
    }
    this.flushRequested = false;
    this.writing = this.drain().then(complete => {
      this.writing = undefined;
      // A mutation may arrive after drain finishes but before this continuation runs.
      if ((complete || this.flushRequested) && this.pending.size) return this.flush();
    });
    return this.writing;
  }

  private async drain(): Promise<boolean> {
    while (this.pending.size) {
      const batch = new Map(this.pending);
      try {
        const confirmed = await this.sdk.set([...batch.keys()], [...batch.values()]);
        if (confirmed === false) return false;
      } catch (error) {
        console.warn('Playgama save pending; retrying on the next save or lifecycle event', error);
        return false;
      }
      for (const [key, value] of batch) {
        if (this.pending.get(key) === value) this.pending.delete(key);
      }
      this.backup();
    }
    return true;
  }
}
