import { rigPixelSize } from './art.ts';

export type PixelEffects = {
  dust: readonly HTMLImageElement[];
  finish: readonly HTMLImageElement[];
};
export const dustDurationMs = 500;

// Authored frame timing and ground pivots from pixel-v6/effects/anchors.json.
export function drawContact(context: CanvasRenderingContext2D, image: HTMLImageElement,
  x: number, y: number, scale: number, age: number, direction: number): void {
  if (age < 0 || age >= dustDurationMs) return;
  const frame = Math.min(7, Math.floor(age / 60));
  context.save();
  context.imageSmoothingEnabled = false;
  context.translate(x, y);
  context.scale(scale * rigPixelSize * (direction < 0 ? -1 : 1), scale * rigPixelSize);
  context.drawImage(image, frame * 128, 0, 128, 64, -105, -56, 128, 64);
  context.restore();
}

export function drawFinish(context: CanvasRenderingContext2D, image: HTMLImageElement,
  x: number, y: number, scale: number, elapsedMs: number): void {
  const frame = Math.floor(elapsedMs / 100) % 8;
  context.save();
  context.imageSmoothingEnabled = false;
  context.translate(x, y);
  context.scale(scale * rigPixelSize, scale * rigPixelSize);
  context.drawImage(image, frame * 96, 0, 96, 128, -24, -123, 96, 128);
  context.restore();
}

export type Impact = { x: number; y: number; born: number; strength: number; crash: boolean };
export const impactDurationMs = 420;

// Fixed trajectories keep the burst stable during pause and independent of game RNG.
const debris = [
  [-1, 1], [.85, 1.4], [-.6, 1.6], [.55, .9], [-1.3, .65], [1.35, .8],
  [-.27, 1.7], [.17, 1.9], [-1.6, .48], [1.55, 1.1],
];

export function drawImpact(ctx: CanvasRenderingContext2D, impact: Impact,
  x: number, y: number, scale: number, time: number): void {
  const t = Math.min(1, Math.max(0, (time - impact.born) / impactDurationMs));
  const reach = scale * (6 + impact.strength * 7);
  const pixel = Math.max(2, Math.round(scale * .3));
  const count = impact.crash ? debris.length : 4 + Math.round(2 * impact.strength);
  ctx.save();
  ctx.globalAlpha = 1 - t * t;
  for (let i = 0; i < count; i++) {
    const [vx, vy] = debris[i];
    const px = Math.round(x + reach * vx * (.12 + t));
    const py = Math.round(y - reach * Math.max(0, vy * (.13 + t) - 1.28 * t * t));
    const width = (impact.crash && t < .38 ? 4 : 2) * pixel;
    ctx.fillStyle = impact.crash ? '#a33728' : '#584334';
    ctx.fillRect(px, py, width, pixel * 2);
    ctx.fillStyle = impact.crash ? '#ffdc78' : '#dbb989';
    ctx.fillRect(px, py, width - pixel, pixel);
    if (impact.crash && i % 3 === 0 && t < .5) {
      ctx.fillStyle = '#fff5b4';
      ctx.fillRect(px + pixel, py - pixel, pixel, pixel * 3);
    }
  }
  ctx.restore();
}

export function drawAirStreaks(ctx: CanvasRenderingContext2D, x: number, y: number,
  scale: number, vx: number, vy: number, time: number): void {
  const speed = Math.hypot(vx, vy);
  if (speed < .27) return;
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.rotate(Math.atan2(-vy, vx));
  const pixel = Math.max(1, Math.round(scale * .18));
  ctx.fillStyle = '#fff5d6';
  for (let i = 0; i < 3; i++) {
    const phase = (time / 235 + i * .37) % 1;
    ctx.globalAlpha = .55 * Math.sin(Math.PI * phase);
    ctx.fillRect(Math.round(-(5.2 + phase * 4.5) * scale), Math.round((i - 1) * scale * 2.2),
      Math.max(pixel, Math.round(scale * Math.min(3, speed * 3.8))), pixel);
  }
  ctx.restore();
}
