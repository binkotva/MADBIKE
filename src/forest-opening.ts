import type { EnvironmentOptions } from './art.ts';
import opening from './scenery/redesign/forest-opening.json' with { type: 'json' };

export const forestArch = opening.rim;

export function drawForestOpening(ctx: CanvasRenderingContext2D, image: HTMLImageElement,
  { w, h, scale, terrainOriginX, terrainOriginY }: EnvironmentOptions): void {
  const x = terrainOriginX + opening.left * scale;
  const y = terrainOriginY - opening.top * scale;
  const width = image.width * scale / opening.pixelsPerUnit;
  const height = image.height * scale / opening.pixelsPerUnit;
  if (x + width <= 0 || x >= w || y + height <= 0 || y >= h) return;
  ctx.drawImage(image, x, y, width, height);
}
