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
