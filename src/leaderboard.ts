import { MAX_REPLAY_STEPS, SEASON, type Proof } from './leaderboard-replay.ts';
import { defaultNickname, normalizeNickname } from './leaderboard-name.ts';
import { validTrack } from './progress.ts';
import type { SaveStorage } from './cloud-storage.ts';

const PROFILE = 'gravity:rank-profile:v1';
const ENDPOINT = 'https://mad-bike-test.vercel.app/api/campaign';
// Keep pending proofs below a small fraction of the host's save quota.
export const MAX_PROFILE_BYTES = 24 * 1024;
const pack = (inputs: string) => inputs.replace(/([0-8])\1{5,}/g,
  run => '~' + run[0] + run.length.toString(36) + '.');
function unpack(input: string): string {
  let size = 0;
  const result = input.replace(/~([0-8])([0-9a-z]+)\.|[0-8]|./g, (raw, digit, length) => {
    const count = length ? parseInt(length, 36) : 1;
    size += count;
    if (!Number.isSafeInteger(size) || size > MAX_REPLAY_STEPS || !count) throw new Error('Invalid replay');
    return length ? digit.repeat(count) : raw;
  });
  return result;
}
type Profile = { nickname?: string; namedAt?: number; token: string; season: string; pending: Record<string, Proof>; confirmed: Record<string, number> };
export type RankingRow = { nickname?: string; rider: string; time: number; own?: boolean };
type Row = RankingRow;
export type TrackRecord = { track: number; row: RankingRow | null };
const RECORDS_TTL_MS = 30000;

function validRow(value: unknown): value is RankingRow {
  if (!value || typeof value !== 'object') return false;
  const row = value as Record<string, unknown>;
  return typeof row.rider === 'string' && /^[0-9a-f]{12}$/.test(row.rider) && validTime(row.time);
}

function validTime(time: unknown): time is number {
  return typeof time === 'number' && Number.isSafeInteger(time) && time > 0;
}

function validProfile(value: Profile): boolean {
  const map = (v: unknown) => typeof v === 'object' && v !== null && !Array.isArray(v);
  const id = (v: string) => /^(?:[1-9][0-9]?|100)$/.test(v);
  return typeof value.token === 'string' && /^[0-9a-f-]{36}$/.test(value.token)
    && (value.nickname === undefined || (normalizeNickname(value.nickname) === value.nickname && validTime(value.namedAt)))
    && map(value.confirmed) && map(value.pending)
    && Object.entries(value.confirmed).every(([key, time]) => id(key) && validTime(time))
    && Object.entries(value.pending).every(([key, p]) => id(key) && p && validTime(p.time)
      && typeof p.inputs === 'string' && p.inputs.length <= MAX_REPLAY_STEPS && /^[0-8]+$/.test(p.inputs));
}

function decodeProfile(raw: string): Profile {
  const saved: Profile = JSON.parse(raw);
  for (const proof of Object.values(saved.pending)) proof.inputs = unpack(proof.inputs);
  if (!validProfile(saved)) throw new Error('Invalid racer profile');
  return saved;
}

function encodeProfile(profile: Profile): { raw: string; temporary: boolean } {
  const snapshot: Profile = { ...profile, pending: {} };
  let remaining = MAX_PROFILE_BYTES - JSON.stringify(snapshot).length;
  const entries = Object.entries(profile.pending);
  let temporary = false;
  for (const [id, proof] of entries) {
    const packed = { ...proof, inputs: pack(proof.inputs) };
    const cost = JSON.stringify(packed).length + id.length + 4;
    if (cost <= remaining) {
      snapshot.pending[id] = packed;
      remaining -= cost;
    } else temporary = true;
  }
  return { raw: JSON.stringify(snapshot), temporary };
}

/** Preserve new confirmations and outstanding best proofs on a stale host read. */
export function mergeRankProfile(remote: string, checkpoint: string): string {
  if (remote === checkpoint) return remote;
  try {
    const merged = decodeProfile(remote);
    const local = decodeProfile(checkpoint);
    if (merged.token !== local.token) return remote;
    if (merged.season !== local.season) return local.season === SEASON ? checkpoint : remote;
    if ((local.namedAt ?? 0) > (merged.namedAt ?? 0)) {
      merged.nickname = local.nickname;
      merged.namedAt = local.namedAt;
    }
    for (const [id, time] of Object.entries(local.confirmed)) {
      merged.confirmed[id] = Math.min(merged.confirmed[id] ?? Infinity, time);
    }
    for (const [id, proof] of Object.entries(local.pending)) {
      if (!merged.pending[id] || proof.time < merged.pending[id].time) merged.pending[id] = proof;
    }
    for (const [id, proof] of Object.entries(merged.pending)) {
      if (proof.time >= (merged.confirmed[id] ?? Infinity)) delete merged.pending[id];
    }
    return encodeProfile(merged).raw;
  } catch { return remote; }
}

export class CampaignRanking {
  private profile?: Profile;
  private store?: SaveStorage;
  private writing?: Promise<void>;
  private retryAfter = 0;
  private recordsGeneration = 0;
  private recordCache = new Map<string, { until: number; records: TrackRecord[] }>();
  private recordReads = new Map<string, Promise<TrackRecord[]>>();
  readonly hadSavedProfile: boolean = false;
  temporaryProofs = false;

  constructor(storage: () => SaveStorage) {
    try {
      this.store = storage();
      const raw = this.store.getItem(PROFILE);
      const saved = raw ? decodeProfile(raw) : undefined;
      this.hadSavedProfile = Boolean(saved);
      this.profile = saved?.season === SEASON ? saved : {
        token: saved?.token ?? crypto.randomUUID(), nickname: saved?.nickname, namedAt: saved?.namedAt, season: SEASON, pending: {}, confirmed: {},
      };
      if (!saved || saved.season !== SEASON) this.persist();
    } catch { /* Personal records and read-only ranking remain available. */ }
  }

  private async riderId(): Promise<string | undefined> {
    if (!this.profile) return;
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(this.profile.token));
    return [...new Uint8Array(digest).slice(0, 6)].map(n => n.toString(16).padStart(2, '0')).join('');
  }

  async nickname(): Promise<string | undefined> {
    const rider = await this.riderId();
    return this.profile?.nickname ?? (rider ? defaultNickname(rider) : undefined);
  }

  async rename(value: string): Promise<void> {
    const profile = this.profile;
    const nickname = normalizeNickname(value);
    if (!profile || !nickname) throw new Error('Invalid racer nickname');
    const response = await fetch(ENDPOINT, {
      method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer',
      headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(8000),
      body: JSON.stringify({ action: 'profile', season: SEASON, token: profile.token, nickname }),
    });
    if (!response.ok || (await response.json()).nickname !== nickname) throw new Error('Name unavailable');
    profile.nickname = nickname;
    profile.namedAt = Date.now();
    this.invalidateRecords();
    this.persist();
  }

  get verified(): number { return Object.keys(this.profile?.confirmed ?? {}).length; }

  submissionState(trackId: number): 'pending' | 'confirmed' | 'none' {
    if (this.profile?.pending[trackId]) return 'pending';
    return this.profile?.confirmed[trackId] === undefined ? 'none' : 'confirmed';
  }

  private persist(): void {
    const profile = this.profile;
    if (!profile || !this.store) return;
    const { raw, temporary } = encodeProfile(profile);
    this.temporaryProofs = temporary;
    try { this.store.setItem(PROFILE, raw); }
    catch {
      // Preserve any existing durable queue if the host declines the new snapshot.
      this.temporaryProofs = true;
    }
  }

  finish(id: number, time: number, inputs: string): void {
    const profile = this.profile;
    if (!profile || !validTrack(id) || !validTime(time) || !inputs || inputs.length > MAX_REPLAY_STEPS || time >= Math.min(
      profile.confirmed[id] ?? Infinity, profile.pending[id]?.time ?? Infinity)) return;
    profile.pending[id] = { time, inputs };
    this.persist();
    void this.flush();
  }

  flush(retryPending = false): Promise<void> {
    if (!this.writing && (retryPending || Date.now() >= this.retryAfter)) {
      this.writing = this.drain().catch(() => { this.retryAfter = Date.now() + 30000; })
        .finally(() => { this.writing = undefined; });
    }
    return this.writing ?? Promise.resolve();
  }

  private async drain(): Promise<void> {
    const p = this.profile;
    if (!p) return;
    for (;;) {
      const entry = Object.entries(p.pending)[0];
      if (!entry) return;
      const [id, proof] = entry;
      const response = await fetch(ENDPOINT, {
        method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer',
        headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(8000),
        body: JSON.stringify({ season: SEASON, token: p.token, nickname: p.nickname, id: Number(id), inputs: proof.inputs }),
      });
      if (response.ok) {
        const result = await response.json();
        if (result.time !== proof.time) throw new Error('Replay time mismatch');
        p.confirmed[id] = Math.min(result.time, p.confirmed[id] ?? Infinity);
        this.invalidateRecords();
      } else if (response.status !== 422) throw new Error('Ranking unavailable');
      if (p.pending[id] === proof) delete p.pending[id];
      this.persist();
    }
  }

  private invalidateRecords(): void {
    this.recordsGeneration++;
    this.recordCache.clear();
    this.recordReads.clear();
  }

  /** Null is an empty verified board; a rejected request means unavailable. */
  async records(trackIds: readonly number[], options: { refresh?: boolean; retryPending?: boolean } = {}): Promise<TrackRecord[]> {
    const ids = [...trackIds];
    if (!ids.length || ids.length > 10 || !ids.every(validTrack) || new Set(ids).size !== ids.length) {
      throw new Error('Invalid tracks');
    }
    await this.flush(options.retryPending);
    const key = ids.join(',');
    if (options.refresh) this.recordCache.delete(key);
    const cached = this.recordCache.get(key);
    if (cached && cached.until > Date.now()) return this.copyRecords(cached.records);
    const generation = this.recordsGeneration;
    let read = this.recordReads.get(key);
    if (!read) {
      read = this.readRecords(ids).then(records => {
        if (generation === this.recordsGeneration) {
          // At most ten chapter-sized snapshots, including explicit empty boards.
          if (this.recordCache.size >= 10) this.recordCache.delete(this.recordCache.keys().next().value!);
          this.recordCache.set(key, { until: Date.now() + RECORDS_TTL_MS, records });
        }
        return records;
      }).finally(() => { if (this.recordReads.get(key) === read) this.recordReads.delete(key); });
      this.recordReads.set(key, read);
    }
    const records = await read;
    // A rename/confirmation may finish while the older GET is still in flight.
    if (generation !== this.recordsGeneration) return this.records(ids);
    return this.copyRecords(records);
  }

  private copyRecords(records: TrackRecord[]): TrackRecord[] {
    return records.map(({ track, row }) => ({ track, row: row ? { ...row } : null }));
  }

  private async readRecords(ids: number[]): Promise<TrackRecord[]> {
    const response = await fetch(ENDPOINT + '?tracks=' + ids.join(','), {
      credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error('Ranking unavailable');
    const result: unknown = await response.json();
    if (!result || typeof result !== 'object') throw new Error('Invalid ranking response');
    const payload = result as Record<string, unknown>;
    if (payload.season !== SEASON || !Array.isArray(payload.records) || payload.records.length !== ids.length) {
      throw new Error('Invalid ranking response');
    }
    const rider = await this.riderId();
    return payload.records.map((entry: unknown, index: number) => {
      if (!entry || typeof entry !== 'object') throw new Error('Invalid ranking response');
      const record = entry as Record<string, unknown>;
      if (record.track !== ids[index] || (record.row !== null && !validRow(record.row))) {
        throw new Error('Invalid ranking response');
      }
      const row = record.row as RankingRow | null;
      return { track: ids[index], row: row && {
        rider: row.rider, time: row.time, nickname: normalizeNickname(row.nickname) ?? defaultNickname(row.rider), own: row.rider === rider,
      } };
    });
  }

  async rows(trackId: number, options: { retryPending?: boolean } = {}): Promise<Row[]> {
    if (!validTrack(trackId)) throw new Error('Invalid track');
    await this.flush(options.retryPending);
    const response = await fetch(ENDPOINT + '?track=' + trackId, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error('Ranking unavailable');
    const result = await response.json();
    if (result.season !== SEASON || result.track !== trackId || !Array.isArray(result.rows) || result.rows.length > 10
      || !result.rows.every((row: Row) => row && /^[0-9a-f]{12}$/.test(row.rider) && validTime(row.time))) {
      throw new Error('Invalid ranking response');
    }
    const rider = await this.riderId();
    return result.rows.map((row: Row) => ({
      ...row, nickname: normalizeNickname(row.nickname) ?? defaultNickname(row.rider), own: row.rider === rider,
    }));
  }
}
