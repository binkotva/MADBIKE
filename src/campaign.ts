import type { Track } from './tracks.ts';

export const WHEELBASE = 6.8;
export const BALANCE_VERSION = 'classic-30-2026-10-26-v1';

/** Select complete decoded records. Position IDs never alter source geometry. */
export function selectCourses(pro: readonly Track[], original: readonly Track[]): readonly Track[] {
  if (pro.length !== 100 || original.length !== 30) {
    throw new Error('Unexpected source campaign catalogues');
  }
  return [...original, ...pro.slice(30)].map((track, index) => ({ ...track, id: index + 1 }));
}

/** Times follow a source course and its exact geometry, independently of campaign position. */
export async function courseIdentity(track: Track): Promise<string> {
  const definition = JSON.stringify([track.sourceHash, track.group, track.index,
    track.spawn.x, track.spawn.y, track.startX, track.finishX,
    track.points.map(point => [point.x, point.y])]);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(definition));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}
