import { selectCourses } from './campaign.ts';
import { LevelLoader } from './vendor/LevelLoader.ts';
import { FileStream } from './vendor/utils/FileStream.ts';

export const PACK_HASH = 'bc141c444f1d57e740e943afe38df128cbbb6c24e56885841f50947d4a968b7a';
export const ORIGINAL_HASH = 'd8eb402f0bcfc4c09610104c300bd72a8c3b685d372d9328d0734807cae8e0cd';
export const EASIEST_HASH = 'e988b6532bce94716d8e9d55d39b989fe91b1ba8d65ee60fc9d0d274daba2359';
export type Point = Readonly<{ x: number; y: number }>;
export type Track = Readonly<{
  id: number;
  sourceHash?: string;
  sourceArchive?: ArrayBuffer;
  group: number;
  index: number;
  name: string;
  points: readonly Point[];
  finishX: number;
  startX?: number;
  spawn: Point;
}>;

export function loadSourceTracks(archive: ArrayBuffer, sourceHash = PACK_HASH): readonly Track[] {
  const loader = new LevelLoader(new FileStream(archive));
  const tracks: Track[] = [];
  loader.levelNames.forEach((names, group) => {
    names.forEach((name, index) => {
      loader.loadLevel(group, index);
      const level = loader.gameLevel;
      if (!level) throw new Error('Missing source level');
      // The loader reuses GameLevel; copy its decoded fixed-point contour now.
      tracks.push({
        id: tracks.length + 1, group, index, name, sourceHash, sourceArchive: archive,
        points: level.pointPositions.slice(0, level.pointsCount).map(([x, y]) => ({ x: x / 32768, y: y / 32768 })),
        startX: loader.getStartX() / 65536,
        finishX: loader.getFinishX() / 65536,
        spawn: { x: loader.getStartPosX() / 65536, y: loader.getStartPosY() / 65536 },
      });
    });
  });
  return tracks;
}

export function heightAt(track: Track, x: number): number {
  const points = track.points;
  let left = 0;
  let right = points.length - 1;
  if (x <= points[left].x) return points[left].y;
  if (x >= points[right].x) return points[right].y;
  while (right - left > 1) {
    const middle = (left + right) >>> 1;
    if (x <= points[middle].x) right = middle;
    else left = middle;
  }
  const a = points[left], b = points[right];
  return a.y + (b.y - a.y) * ((x - a.x) / (b.x - a.x));
}

export function loadTracks(archive: ArrayBuffer, original: ArrayBuffer): readonly Track[] {
  return selectCourses(loadSourceTracks(archive), loadSourceTracks(original, ORIGINAL_HASH));
}
