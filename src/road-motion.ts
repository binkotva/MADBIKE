import { heightAt, type Point, type Track } from './tracks.ts';
import { surfaceEffectRow } from './pixel-effects.ts';

const spacing = 19;
const frameCount = 8;
const idleFrameMs = 180;

type VergeSite = Readonly<{
  x: number;
  y: number;
  angle: number;
  column: number;
  phaseMs: number;
  pixelWorldSize: number;
  facing: number;
}>;

function noise(slot: number, seed: number): number {
  let value = Math.imul(slot, 374761393) ^ Math.imul(seed, 668265263);
  value = Math.imul(value ^ (value >>> 13), 1274126177);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296;
}

const layouts = new WeakMap<Track, ReadonlyMap<number, VergeSite>>();

export function vergeLayout(track: Track): ReadonlyMap<number, VergeSite> {
  const cached = layouts.get(track);
  if (cached) return cached;
  const sites = new Map<number, VergeSite>();
  const chapter = Math.floor((track.id - 1) / 10);
  const material = surfaceEffectRow(chapter);
  const firstX = track.points[0].x;
  const lastX = track.points[track.points.length - 1].x;
  const seed = track.id * 5;
  // Loose quarry shale clings to the near-vertical descent on native course 43.
  const maxGrade = chapter === 4 ? 5.5 : .95;
  for (let slot = Math.floor(firstX / spacing); slot <= Math.floor(lastX / spacing); slot++) {
    const x = (slot + .18 + noise(slot, seed) * .64) * spacing;
    if (x < firstX + 3 || x > lastX - 3 || Math.abs(x - track.finishX) < 4) continue;
    const y = heightAt(track, x);
    const leftSlope = (y - heightAt(track, x - 1.7)) / 1.7;
    const rightSlope = (heightAt(track, x + 1.7) - y) / 1.7;
    // Side growth needs a supported root, and cannot visually bridge a sharp apex.
    if (Math.max(Math.abs(leftSlope), Math.abs(rightSlope)) > maxGrade) continue;
    if (Math.abs(Math.atan(leftSlope) - Math.atan(rightSlope)) > .38) continue;
    const variation = noise(slot, seed + 1);
    sites.set(slot, {
      x, y, angle: -Math.atan((leftSlope + rightSlope) / 2),
      column: material * 2 + Math.floor(variation * 2),
      phaseMs: Math.floor(noise(slot, seed + 2) * frameCount * idleFrameMs),
      pixelWorldSize: .115 + .065 * noise(slot, seed + 3),
      facing: noise(slot, seed + 4) < .5 ? -1 : 1,
    });
  }
  layouts.set(track, sites);
  return sites;
}

type Disturbance = Readonly<{ bornMs: number; frameMs: number; direction: number }>;

export class RoadMotion {
  private readonly disturbances = new Map<VergeSite, Disturbance>();

  reset(): void {
    this.disturbances.clear();
  }

  advance(timeMs: number): void {
    for (const [site, event] of this.disturbances) {
      if (timeMs - event.bornMs >= event.frameMs * frameCount) this.disturbances.delete(site);
    }
  }

  // Called only for wheels reported grounded by the solver. The previous sample
  // sweeps the verge so a fast wheel cannot skip a narrow lip between ticks.
  pass(track: Track, contact: Point, dx: number, timeMs: number): void {
    if (Math.abs(dx) < .035) return;
    const previousX = contact.x - dx;
    const direction = Math.sign(dx);
    const minX = Math.min(contact.x, previousX) - 1.3;
    const maxX = Math.max(contact.x, previousX) + 1.3;
    const layout = vergeLayout(track);
    for (let slot = Math.floor(minX / spacing); slot <= Math.floor(maxX / spacing); slot++) {
      const site = layout.get(slot);
      if (!site || site.x < minX || site.x > maxX || this.disturbances.has(site)) continue;
      const sweep = Math.abs(dx / Math.cos(site.angle));
      if (Math.hypot(contact.x - site.x, contact.y - site.y) > 1.3 + sweep) continue;
      const speed = Math.min(1, Math.abs(dx) / .45);
      this.disturbances.set(site, { bornMs: timeMs, direction, frameMs: 125 - speed * 45 });
    }
  }

  frame(site: VergeSite, timeMs: number): number {
    const event = this.disturbances.get(site);
    if (event) {
      const frame = Math.floor((timeMs - event.bornMs) / event.frameMs);
      if (frame >= 0 && frame < frameCount) {
        return (event.direction === site.facing ? 8 : 16) + frame;
      }
    }
    return Math.floor((timeMs + site.phaseMs) / idleFrameMs) % frameCount;
  }

  draw(ctx: CanvasRenderingContext2D, atlas: HTMLImageElement, track: Track,
    leftX: number, rightX: number, origin: Point, scale: number, timeMs: number): void {
    const layout = vergeLayout(track);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    for (let slot = Math.floor((leftX - 5) / spacing); slot <= Math.floor((rightX + 5) / spacing); slot++) {
      const site = layout.get(slot);
      if (!site) continue;
      const pixel = site.pixelWorldSize * scale;
      ctx.save();
      ctx.translate(origin.x + site.x * scale, origin.y - site.y * scale);
      ctx.rotate(site.angle);
      ctx.scale(site.facing * pixel, pixel);
      ctx.drawImage(atlas, site.column * 48, this.frame(site, timeMs) * 40, 48, 40, -24, -21, 48, 40);
      ctx.restore();
    }
    ctx.restore();
  }
}
