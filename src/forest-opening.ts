import type { EnvironmentOptions } from './art.ts';
import opening from './scenery/redesign/forest-opening.json' with { type: 'json' };

export const forestCliffEndX = opening.ledgeX;
const cliffFace = [
  [1, 2], [1.5, 5], [.8, 7], [3, 11], [2.5, 15], [5, 20],
  [4, 25], [7, 31], [6, 38], [9, 46], [8, 54], [12, 67],
] as const;

// Only the unreachable scenery beyond course 01's finish is reshaped. The
// approach and first 16 world units beyond the flag retain their solver edge.
export function forestCliffGeometry(options: EnvironmentOptions) {
  const { contour, scale, ground, terrainOriginX, h } = options;
  const endX = terrainOriginX + opening.ledgeX * scale;
  if (endX >= contour.at(-1)!.x) return undefined;
  const tread = contour.filter(p => p.x < endX);
  if (!tread.length) return undefined;
  const endY = ground(endX);
  tread.push({ x: endX, y: endY });
  const solid = [...tread, ...cliffFace.map(([x, y]) => ({
    x: endX + x * scale,
    y: endY + y * scale,
  }))];
  if (solid.at(-1)!.y < h) solid.push({ x: solid.at(-1)!.x, y: h });
  return { tread, solid };
}

export function drawForestOpening(ctx: CanvasRenderingContext2D, image: HTMLImageElement,
  { w, h, scale, terrainOriginX, terrainOriginY }: EnvironmentOptions): void {
  const x = terrainOriginX + opening.left * scale;
  const y = terrainOriginY - opening.top * scale;
  const width = image.width * scale / opening.pixelsPerUnit;
  const height = image.height * scale / opening.pixelsPerUnit;
  if (x + width <= 0 || x >= w || y + height <= 0 || y >= h) return;
  ctx.drawImage(image, x, y, width, height);
}
