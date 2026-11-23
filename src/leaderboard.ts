import { MAX_REPLAY_STEPS, SEASON, type Proof } from './leaderboard-replay.ts';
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
type Profile = { token: string; season: string; pending: Record<string, Proof>; confirmed: Record<string, number> };
type Row = { rider: string; total: number; own?: boolean };

function validTime(time: unknown): time is number {
  return typeof time === 'number' && Number.isSafeInteger(time) && time > 0;
}

function validProfile(value: Profile): boolean {
  const map = (v: unknown) => typeof v === 'object' && v !== null && !Array.isArray(v);
  const id = (v: string) => /^(?:[1-9][0-9]?|100)$/.test(v);
  return typeof value.token === 'string' && /^[0-9a-f-]{36}$/.test(value.token)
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
    if (merged.token !== local.token || merged.season !== local.season) return remote;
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
  temporaryProofs = false;

  constructor(storage: () => SaveStorage) {
    try {
      this.store = storage();
      const raw = this.store.getItem(PROFILE);
      const saved = raw ? decodeProfile(raw) : undefined;
      this.profile = saved?.season === SEASON ? saved : {
        token: saved?.token ?? crypto.randomUUID(), season: SEASON, pending: {}, confirmed: {},
      };
      if (!saved || saved.season !== SEASON) this.persist();
    } catch { /* Personal records and read-only ranking remain available. */ }
  }

  get verified(): number { return Object.keys(this.profile?.confirmed ?? {}).length; }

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
    if (!profile || !inputs || inputs.length > MAX_REPLAY_STEPS || time >= Math.min(
      profile.confirmed[id] ?? Infinity, profile.pending[id]?.time ?? Infinity)) return;
    profile.pending[id] = { time, inputs };
    this.persist();
    void this.flush();
  }

  flush(): Promise<void> {
    if (!this.writing && Date.now() >= this.retryAfter) {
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
        body: JSON.stringify({ season: SEASON, token: p.token, id: Number(id), inputs: proof.inputs }),
      });
      if (response.ok) {
        const result = await response.json();
        if (result.time !== proof.time) throw new Error('Replay time mismatch');
        p.confirmed[id] = Math.min(result.time, p.confirmed[id] ?? Infinity);
      } else if (response.status !== 422) throw new Error('Ranking unavailable');
      if (p.pending[id] === proof) delete p.pending[id];
      this.persist();
    }
  }

  async rows(): Promise<Row[]> {
    await this.flush();
    const response = await fetch(ENDPOINT, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error('Ranking unavailable');
    const result = await response.json();
    if (result.season !== SEASON || !Array.isArray(result.rows) || result.rows.length > 10
      || !result.rows.every((row: Row) => row && /^[0-9a-f]{12}$/.test(row.rider) && validTime(row.total))) {
      throw new Error('Invalid ranking response');
    }
    if (!this.profile) return result.rows;
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(this.profile.token));
    const rider = [...new Uint8Array(digest).slice(0, 6)].map(n => n.toString(16).padStart(2, '0')).join('');
    return result.rows.map((row: Row) => ({ ...row, own: row.rider === rider }));
  }
}
