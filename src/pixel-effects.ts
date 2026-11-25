import { rigPixelSize } from './art.ts';

export type PixelEffects = {
  contact: HTMLImageElement;
  verge: HTMLImageElement;
  finish: readonly HTMLImageElement[];
};
export const contactDurationMs = 480;

// The finish atlas ships with three stone sockets. Choose the socket by the
// chapter's ground: wet slate and city steel use the same cool grey as granite.
const soil = 0, sandstone = 1, slate = 2;
export const finishPaletteByChapter = [
  slate, sandstone, slate, slate, sandstone, slate, soil, slate, slate, sandstone,
] as const;

// Both winter mountain chapters use the frost-and-slate row of the contact
// atlas and the matching pair of snowbrush/cornice columns on the verge atlas.
export function surfaceEffectRow(chapter: number): number {
  return chapter === 0 ? 2 : chapter;
}

// Each plume starts at the tire contact pixel.
export function drawContact(context: CanvasRenderingContext2D, image: HTMLImageElement, material: number,
  x: number, y: number, scale: number, age: number, direction: number, slope: number): void {
  if (age < 0 || age >= contactDurationMs) return;
  const frame = Math.floor(age / 60);
  const pixel = scale * .14;
  context.save();
  context.imageSmoothingEnabled = false;
  context.translate(x, y);
  context.rotate(slope);
  context.scale(pixel * direction, pixel);
  context.drawImage(image, frame * 48, material * 28, 48, 28, -43, -24, 48, 28);
  context.restore();
}

export function drawFinish(context: CanvasRenderingContext2D, image: HTMLImageElement,
  x: number, y: number, scale: number, elapsedMs: number): void {
  const frame = Math.floor(elapsedMs / 100) % 8;
  context.save();
  context.imageSmoothingEnabled = false;
  context.translate(x, y);
  context.scale(scale * rigPixelSize, scale * rigPixelSize);
  context.drawImage(image, frame * 160, 0, 160, 288, -32, -280, 160, 288);
  context.restore();
}

export type Impact = { x: number; y: number; born: number } & ({ crash: true } | { crash: false; strength: number; slope: number });
export const impactDurationMs = 420;

// Fixed trajectories keep the burst stable during pause and independent of game RNG.
const debris = [
  [-1, 1], [.85, 1.4], [-.6, 1.6], [.55, .9], [-1.3, .65], [1.35, .8],
  [-.27, 1.7], [.17, 1.9], [-1.6, .48], [1.55, 1.1],
];

export function drawCrash(ctx: CanvasRenderingContext2D, born: number,
  x: number, y: number, scale: number, time: number): void {
  const t = Math.min(1, Math.max(0, (time - born) / impactDurationMs));
  const reach = scale * 13;
  const pixel = Math.max(2, Math.round(scale * .3));
  ctx.save();
  ctx.globalAlpha = 1 - t * t;
  for (let i = 0; i < debris.length; i++) {
    const [vx, vy] = debris[i];
    const px = Math.round(x + reach * vx * (.12 + t));
    const py = Math.round(y - reach * Math.max(0, vy * (.13 + t) - 1.28 * t * t));
    const width = (t < .38 ? 4 : 2) * pixel;
    ctx.fillStyle = '#a33728';
    ctx.fillRect(px, py, width, pixel * 2);
    ctx.fillStyle = '#ffdc78';
    ctx.fillRect(px, py, width - pixel, pixel);
    if (i % 3 === 0 && t < .5) {
      ctx.fillStyle = '#fff5b4';
      ctx.fillRect(px + pixel, py - pixel, pixel, pixel * 3);
    }
  }
  ctx.restore();
}
