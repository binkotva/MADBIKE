import { readFileSync } from 'node:fs';
import { loadTracks } from '../../src/tracks.ts';

export function readArchive(name: string): ArrayBuffer {
  const bytes = readFileSync(new URL(`../../src/vendor/assets/${name}`, import.meta.url));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}
export const archive = readArchive('gd-pro-100.mrg');
export const original = readArchive('levels.mrg');
export const easiest = readArchive('easiest-gd.mrg');
export const tracks = loadTracks(archive, original);
