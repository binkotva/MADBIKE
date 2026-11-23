import { PACK_HASH, type Track } from './tracks.ts';
import { BALANCE_VERSION, courseIdentity } from './campaign.ts';
import { PROGRESS_KEY, parseProgress, validTime, validTrack, type Progress } from './progress.ts';
export { parseBests } from './progress.ts';

type StoragePort = Pick<Storage, 'getItem' | 'setItem'>;
export const RECORDS_KEY = `gravity:records:v1:${PACK_HASH}`;
export const RIDERS_KEY = `gravity:riders:v1:${PACK_HASH}`;
export const LOOKS = [
  { id: 0, name: 'Классический' },
  { id: 25, name: 'Лесной' },
  { id: 50, name: 'Ралли' },
  { id: 75, name: 'Бордовый' },
  { id: 100, name: 'Чемпионский' },
] as const;
export type LookId = typeof LOOKS[number]['id'];

export function isLookId(value: unknown): value is LookId {
  return LOOKS.some(look => look.id === value);
}

export class Records {
  private progress: Progress = parseProgress(null);
  private credits = new Set<number>();
  private versions = new Map<number, string>();
  private storage: StoragePort | undefined;
  persistent = true;
  selected: LookId = 0;
  private granted = new Set<LookId>();
  private unseen = new Set<LookId>();
  private riderStorage: StoragePort | undefined;

  constructor(storage: () => StoragePort) {
    try {
      this.storage = storage();
      const raw = this.storage.getItem(RECORDS_KEY);
      this.progress = parseProgress(this.storage.getItem(PROGRESS_KEY), raw);
      this.credits = new Set(this.progress.completed);
    } catch {
      // Preserve unreadable saves. The current session can still track records.
      this.storage = undefined;
      this.persistent = false;
    }
    this.loadRiders();
  }

  get completed(): number {
    return this.credits.size;
  }

  canPlay(id: number): boolean {
    // Access is independent of saved completion; rewards still use actual finishes.
    return validTrack(id);
  }

  unlocked(id: LookId): boolean {
    return id <= this.completed;
  }

  isUnseen(id: LookId): boolean {
    return this.unseen.has(id);
  }

  choose(id: LookId): boolean {
    if (!this.unlocked(id)) return false;
    this.selected = id;
    this.saveRiders();
    return true;
  }

  markSeen(id: LookId): void {
    if (this.unseen.delete(id)) this.saveRiders();
  }

  private loadRiders(): void {
    this.riderStorage = this.storage;
    try {
      const raw = this.riderStorage?.getItem(RIDERS_KEY);
      if (raw) {
        const data: unknown = JSON.parse(raw);
        if (typeof data !== 'object' || data === null || !('selected' in data)
          || !('granted' in data) || !('unseen' in data)
          || !isLookId(data.selected) || !Array.isArray(data.granted) || !Array.isArray(data.unseen)) {
          throw new Error('Invalid rider save');
        }
        this.selected = this.unlocked(data.selected) ? data.selected : 0;
        this.granted = new Set(data.granted.filter(isLookId).filter(id => id > 0 && this.unlocked(id)));
        this.unseen = new Set(data.unseen.filter(isLookId).filter(id => this.granted.has(id)));
      }
    } catch {
      // Preserve unreadable cosmetic data without disabling valid best-time saves.
      this.riderStorage = undefined;
      this.persistent = false;
    }
    this.grantRewards();
  }

  private grantRewards(): LookId[] {
    const earned: LookId[] = [];
    for (const { id } of LOOKS) {
      if (id === 0 || !this.unlocked(id) || this.granted.has(id)) continue;
      this.granted.add(id);
      this.unseen.add(id);
      this.selected = id;
      earned.push(id);
    }
    if (earned.length) this.saveRiders();
    return earned;
  }

  private saveRiders(): void {
    try {
      this.riderStorage?.setItem(RIDERS_KEY, JSON.stringify({
        selected: this.selected, granted: [...this.granted], unseen: [...this.unseen],
      }));
    } catch {
      this.persistent = false;
    }
  }

  async useCourses(tracks: readonly Track[]): Promise<void> {
    const versions = await Promise.all(tracks.map(async track => [track.id, await courseIdentity(track)] as const));
    this.versions = new Map(versions);
  }

  hasCompleted(id: number): boolean {
    return this.credits.has(id);
  }

  getLegacy(id: number): number | undefined {
    return this.progress.legacy[id];
  }

  private version(id: number): string {
    return this.versions.get(id) ?? `${BALANCE_VERSION}:${id}`;
  }

  get(id: number): number | undefined {
    const times = this.progress.times[this.version(id)];
    if (!times) return undefined;
    // A course may move to another campaign position; its hash still owns its times.
    const values = Object.values(times);
    return values.length ? Math.min(...values) : undefined;
  }

  campaignBest(): { count: number; total: number } {
    let total = 0;
    let count = 0;
    for (let id = 1; id <= 100; id++) {
      const best = this.get(id);
      if (best !== undefined) {
        total += best;
        count++;
      }
    }
    return { count, total };
  }

  finish(id: number, time: number): LookId[] {
    if (!Number.isInteger(id) || id < 1 || id > 100 || !validTime(time)) return [];
    const previous = this.get(id);
    if (previous !== undefined && previous <= time && this.credits.has(id)) return [];
    const version = this.version(id);
    const times = this.progress.times[version] ?? {};
    times[id] = Math.min(previous ?? time, time);
    this.progress.times[version] = times;
    this.credits.add(id);
    this.progress.completed = [...this.credits].sort((a, b) => a - b);
    try {
      this.storage?.setItem(PROGRESS_KEY, JSON.stringify(this.progress));
    } catch {
      this.persistent = false;
    }
    return this.grantRewards();
  }
}
