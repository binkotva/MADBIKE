import type { EnvironmentOptions } from './art.ts';

export type PixelEnvironment = {
  background: HTMLImageElement;
  near?: HTMLImageElement;
  city?: { opaqueHeight: number; baseColor: string; road?: HTMLImageElement };
  rock: HTMLImageElement;
  soil: HTMLImageElement;
  gravel: HTMLImageElement;
  edge: HTMLImageElement;
};

function plane(context: CanvasRenderingContext2D, image: HTMLImageElement,
  w: number, h: number, offset: number, top: number): void {
  const height = Math.ceil(Math.max(h, w * image.height / image.width));
  const width = Math.ceil(height * image.width / image.height);
  // Mirror alternate copies: both boundary pixels match without blending the authored pixels.
  const first = Math.floor(offset / width);
  for (let index = first; index <= Math.ceil((offset + w) / width); index++) {
    context.save();
    context.translate(Math.round(index * width - offset), Math.round(top));
    if (Math.abs(index % 2) === 1) {
      context.translate(width, 0);
      context.scale(-1, 1);
    }
    context.drawImage(image, 0, 0, width, height);
    context.restore();
  }
}

function cityPlane(context: CanvasRenderingContext2D, art: PixelEnvironment,
  w: number, h: number, offset: number): void {
  if (!art.city) return;
  const image = art.background;
  const height = Math.ceil(h);
  const width = Math.ceil(height * image.width / art.city.opaqueHeight);
  // The authored sky/city ends above a transparent strip. Fill the whole viewport
  // so airborne camera movement never exposes the canvas underneath the terrain.
  context.fillStyle = art.city.baseColor;
  context.fillRect(0, 0, w, h);
  for (let index = Math.floor(offset / width); index <= Math.ceil((offset + w) / width); index++) {
    // This asset already contains its mirrored continuation; repeat it only in X.
    context.drawImage(image, 0, 0, image.width, art.city.opaqueHeight,
      Math.round(index * width - offset), 0, width, height);
  }
}

function cityGround(context: CanvasRenderingContext2D, image: HTMLImageElement,
  options: EnvironmentOptions): void {
  const { w, h, ground, terrainOriginX } = options;
  const surfaceTop = 400;
  const surfaceHeight = 70;
  const fillTop = 418;
  const fillHeight = 52;
  // Sample the authored road vertically along the existing collision contour.
  // Repeat only the lower material; the bright contact edge appears once.
  // Adjacent columns on the same raster row share a single texture blit.
  // Split at the texture seam so reverse travel also samples the original art.
  let x = -1;
  let y = Math.round(ground(x));
  while (x < w + 1) {
    const start = x;
    const rowY = y;
    const sourceX = ((Math.floor(start - terrainOriginX) % image.width) + image.width) % image.width;
    const limit = Math.min(w + 1, start + image.width - sourceX);
    do { y = Math.round(ground(++x)); } while (x < limit && y === rowY);
    if (rowY >= h) continue;
    const width = x - start;
    if (rowY + surfaceHeight > 0) {
      context.drawImage(image, sourceX, surfaceTop, width, surfaceHeight,
        start, rowY, width, surfaceHeight);
    }
    const fillStart = rowY + surfaceHeight;
    const first = Math.max(0, Math.floor(-fillStart / fillHeight));
    for (let row = first; fillStart + row * fillHeight < h; row++) {
      context.drawImage(image, sourceX, fillTop, width, fillHeight,
        start, fillStart + row * fillHeight, width, fillHeight);
    }
  }
}

function material(context: CanvasRenderingContext2D, image: HTMLImageElement,
  options: EnvironmentOptions, depth?: number): void {
  const { w, h, scale, contour, terrainOriginX, terrainOriginY } = options;
  context.save();
  context.beginPath();
  for (let index = 0; index < contour.length; index++) {
    const point = contour[index];
    if (index === 0) context.moveTo(point.x, point.y);
    else context.lineTo(point.x, point.y);
  }
  if (depth === undefined) {
    context.lineTo(w + 4, h + 4);
    context.lineTo(-4, h + 4);
  } else {
    for (let index = contour.length - 1; index >= 0; index--) {
      const point = contour[index];
      context.lineTo(point.x, point.y + depth * scale);
    }
  }
  context.closePath();
  context.clip();
  const size = 32 * scale;
  const startX = Math.floor(-terrainOriginX / size);
  const startY = Math.floor(-terrainOriginY / size);
  for (let row = startY; row <= Math.ceil((h - terrainOriginY) / size); row++) {
    for (let column = startX; column <= Math.ceil((w - terrainOriginX) / size); column++) {
      const left = Math.round(terrainOriginX + column * size);
      const top = Math.round(terrainOriginY + row * size);
      const right = Math.round(terrainOriginX + (column + 1) * size);
      const bottom = Math.round(terrainOriginY + (row + 1) * size);
      context.drawImage(image, left, top, right - left, bottom - top);
    }
  }
  context.restore();
}

export function drawPixelEnvironment(context: CanvasRenderingContext2D, art: PixelEnvironment,
  options: EnvironmentOptions): void {
  const { w, h, camera, scale, ground, terrainOriginX } = options;
  context.save();
  context.imageSmoothingEnabled = false;
  if (art.city) cityPlane(context, art, w, h, camera * scale * .08);
  else {
    plane(context, art.background, w, h, camera * scale * .08, 0);
    if (art.near) plane(context, art.near, w, h, camera * scale * .22, h * .12);
  }
  if (art.city?.road) {
    cityGround(context, art.city.road, options);
    context.restore();
    return;
  }
  material(context, art.rock, options);
  material(context, art.soil, options, 9);
  material(context, art.gravel, options, 1);
  const pixelSize = 32 * scale / art.edge.width;
  // Exported contact baseline is y=8; keep it exactly on the solver contour.
  for (let x = -pixelSize; x < w + pixelSize; x += pixelSize) {
    const sample = Math.floor((x - terrainOriginX) / pixelSize);
    const sourceX = ((sample % art.edge.width) + art.edge.width) % art.edge.width;
    context.drawImage(art.edge, sourceX, 0, 1, art.edge.height,
      x, ground(x) - 8 * pixelSize, pixelSize + .25, art.edge.height * pixelSize);
  }
  context.restore();
}
