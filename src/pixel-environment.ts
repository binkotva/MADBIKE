import { drawMovingSky, type SkyMotion } from './sky-motion.ts';
import { drawForestOpening } from './forest-opening.ts';
import { drawCoastPanorama } from './coast-panorama.ts';
import type { EnvironmentOptions } from './art.ts';

export type PixelEnvironment = {
  background: HTMLImageElement;
  sky?: SkyMotion;
  near?: HTMLImageElement;
  city?: { opaqueHeight: number; baseColor: string; road?: HTMLImageElement };
  clouds?: HTMLImageElement;
  whitewater?: HTMLImageElement;
  edge?: HTMLImageElement;
  soil?: HTMLImageElement;
  groundMaterial?: HTMLImageElement;
  opening?: HTMLImageElement;
  earth?: string;
  cedar?: HTMLImageElement;
  atmosphere?: { image: HTMLImageElement; theme: string };
};

function plane(context: CanvasRenderingContext2D, image: HTMLImageElement,
  w: number, h: number, offset: number, top: number, sky?: HTMLCanvasElement): void {
  const height = Math.ceil(Math.max(h, w * image.height / image.width));
  const width = Math.ceil(height * image.width / image.height);
  // Repeat authored orientation; mirroring creates obvious paired trees at the seam.
  const first = Math.floor(offset / width);
  for (let index = first; index <= Math.ceil((offset + w) / width); index++) {
    context.save();
    context.translate(Math.round(index * width - offset), Math.round(top));
    context.drawImage(image, 0, 0, width, height);
    drawMovingSky(context, sky, 0, 0, width, height / image.height);
    context.restore();
  }
}

function groveSize(image: HTMLImageElement, { w, h }: EnvironmentOptions) {
  const unit = Math.max(w / Math.min(836, image.width), h / 470);
  return { width: Math.round(image.width * unit), height: Math.round(image.height * unit) };
}

function tileLeft(offset: number, width: number): number {
  return -((offset % width + width) % width);
}

// In panorama source pixels, one anchor per atlas column. Each frame is a row.
const waterfallAnchors = [[60, 215], [300, 296], [386, 246], [644, 203]] as const;

function forestBackdrop(ctx: CanvasRenderingContext2D, art: PixelEnvironment,
  options: EnvironmentOptions, elapsedMs: number): void {
  const { w, h, camera, scale } = options;
  const { width, height } = groveSize(art.background, options);
  const sx = width / art.background.width, sy = height / art.background.height;
  const offset = Math.round(camera * scale * .10);
  const frame = Math.floor(elapsedMs / 80) % 16;
  const sky = art.sky?.frame(elapsedMs);
  for (let tileX = tileLeft(offset, width); tileX < w; tileX += width) {
    ctx.drawImage(art.background, tileX, 0, width, height);
    drawMovingSky(ctx, sky, tileX, 0, width, sy);
    if (!art.whitewater) continue;
    for (let i = 0; i < waterfallAnchors.length; i++) {
      const [ax, ay] = waterfallAnchors[i];
      const x = tileX + ax * sx, y = ay * sy;
      if (x + 40 * sx <= 0 || x >= w || y >= h) continue;
      ctx.drawImage(art.whitewater, i * 40, frame * 100, 40, 100, x, y, 40 * sx, 100 * sy);
    }
  }

  if (art.clouds) {
    // Each native layer has its own drift, so the sky stays alive while the bike rests.
    const banks = [[24, 28, 225, 58, 3.4], [286, 14, 110, 34, 2.1],
      [442, 61, 110, 34, 4.2], [592, 99, 92, 33, 2.8]] as const;
    for (const [bx, by, bw, bh, speed] of banks) {
      const drift = elapsedMs / 1000 * speed * sx;
      for (let x = tileLeft(offset - drift - bx * sx, width); x < w; x += width) {
        ctx.drawImage(art.clouds, bx, by, bw, bh,
          Math.round(x), Math.round(by * sy), bw * sx, bh * sy);
      }
    }
  }

  if (art.near) {
    const grove = groveSize(art.near, options);
    const first = tileLeft(Math.round(camera * scale * .46), grove.width);
    for (let x = first; x < w; x += grove.width) {
      ctx.drawImage(art.near, x, Math.round(h * .12), grove.width, grove.height);
    }
  }
}

function cityPlane(context: CanvasRenderingContext2D, art: PixelEnvironment,
  w: number, h: number, offset: number, elapsedMs: number): void {
  if (!art.city) return;
  const image = art.background;
  const height = Math.ceil(h);
  const width = Math.ceil(height * image.width / art.city.opaqueHeight);
  // The authored sky/city ends above a transparent strip. Fill the whole viewport
  // so airborne camera movement never exposes the canvas underneath the terrain.
  const sky = art.sky?.frame(elapsedMs);
  context.fillStyle = art.city.baseColor;
  context.fillRect(0, 0, w, h);
  for (let index = Math.floor(offset / width); index <= Math.ceil((offset + w) / width); index++) {
    // This asset already contains its mirrored continuation; repeat it only in X.
    const left = Math.round(index * width - offset);
    context.drawImage(image, 0, 0, image.width, art.city.opaqueHeight, left, 0, width, height);
    drawMovingSky(context, sky, left, 0, width, height / art.city.opaqueHeight);
  }
}

function chapterAtmosphere(ctx: CanvasRenderingContext2D,
  atmosphere: NonNullable<PixelEnvironment['atmosphere']>, options: EnvironmentOptions, elapsedMs: number): void {
  const { w, h, camera, scale } = options;
  const { theme, image } = atmosphere;
  const pixel = Math.max(1, Math.min(w, h) / 420);
  const size = 64 * pixel;
  const period = size * (theme === 'alpine' ? 2.2 : 3.6);
  const frame = Math.floor(elapsedMs / 100) % 16;
  const top = h * (theme === 'coast' ? .58 : theme === 'glacier' ? .44 : theme === 'volcanic' ? .48 : .28);
  const bands = theme === 'alpine' ? 3 : theme === 'autumn' ? 2 : 1;
  for (let band = 0; band < bands; band++) {
    const offset = camera * scale * .10 + band * period * .37;
    for (let x = tileLeft(offset, period); x < w; x += period) {
      ctx.drawImage(image, 0, ((frame + band * 5) % 16) * 64, 64, 64,
        Math.round(x), Math.round(top + band * size * 1.6), size, size);
    }
  }
}

function nightFlight(ctx: CanvasRenderingContext2D, options: EnvironmentOptions, seconds: number): void {
  const { w, h, camera, scale } = options;
  const dot = Math.max(1, Math.round(Math.min(w, h) / 320));
  const repeat = w + dot * 24;
  const position = w * .63 + seconds * dot * 8 - camera * scale * .12;
  const x = Math.round(((position % repeat) + repeat) % repeat - 12 * dot);
  const y = Math.round(h * .16);
  // A distant aircraft crosses the night skyline; its red navigation lamp pulses slowly.
  ctx.fillStyle = '#81919f';
  ctx.fillRect(x, y, 9 * dot, dot);
  ctx.fillRect(x + 3 * dot, y - dot, 4 * dot, dot);
  ctx.fillRect(x - dot, y - 2 * dot, 2 * dot, 2 * dot);
  ctx.fillStyle = seconds % 2 < .35 ? '#ec966e' : '#994f56';
  ctx.fillRect(x - dot, y - 2 * dot, dot, dot);
}

function beam(ctx: CanvasRenderingContext2D, x: number, y: number,
  endX: number, endY: number, depth: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(endX, endY);
  ctx.lineTo(endX, endY + depth);
  ctx.lineTo(x, y + depth);
  ctx.closePath();
  ctx.fill();
}

function cityViaduct(ctx: CanvasRenderingContext2D, options: EnvironmentOptions): void {
  const { w, h, scale, ground, terrainOriginX } = options;
  const pitch = 23 * scale;
  const post = Math.max(2, Math.round(.83 * scale));
  const dark = '#202c41';
  const mid = '#4a607b';
  for (let i = Math.floor(-terrainOriginX / pitch); ; i++) {
    const x = Math.round(terrainOriginX + i * pitch);
    if (x > w + post) break;
    const y = Math.round(ground(x));
    const nextY = Math.round(ground(x + pitch));
    const joint = Math.max(y, nextY) + 5.4 * scale;
    // Knee braces transfer the deck into the posts and leave the valley visible through each bay.
    beam(ctx, x, joint, x + pitch * .24, ground(x + pitch * .24), post * .77, mid);
    beam(ctx, x + pitch * .76, ground(x + pitch * .76), x + pitch, joint, post * .77, mid);
    if (y >= h) continue;
    ctx.fillStyle = dark;
    ctx.fillRect(x - post, y, post * 1.7, h - y);
    ctx.fillStyle = mid;
    ctx.fillRect(x - post, y, Math.max(1, post * .48), h - y);
    ctx.fillStyle = '#84919b';
    ctx.fillRect(x - post * 1.6, y + post * 1.6, post * 3, post * .55);
  }
}

// The upper 96 atlas rows depict the worn rock shelf. The rest is seamless
// two-axis bedrock. Both are registered in world units, including on resize.
const shelfRows = 96;
const terrainTexel = .22;

function naturalSlope(ctx: CanvasRenderingContext2D, atlas: HTMLImageElement,
  options: EnvironmentOptions): void {
  const { w, h, scale, terrainOriginX, terrainOriginY, contour } = options;
  const top = Math.max(0, Math.floor(Math.min(...contour.map(point => point.y))));
  if (top >= h) return;
  const texel = scale * terrainTexel;
  const width = atlas.width * texel;
  const wallRows = atlas.height - shelfRows;
  const height = wallRows * texel;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(contour[0].x, contour[0].y);
  for (const point of contour.slice(1)) ctx.lineTo(point.x, point.y);
  ctx.lineTo(contour.at(-1)!.x, Math.max(h, contour.at(-1)!.y));
  ctx.lineTo(contour[0].x, Math.max(h, contour[0].y));
  ctx.closePath();
  ctx.clip('evenodd');

  // A valley or a bump changes the riding surface, not the direction of all
  // the mineral beds below it. Tile that deep formation in fixed world space.
  const firstX = tileLeft(-terrainOriginX, width);
  const firstY = top + tileLeft(top - terrainOriginY, height);
  for (let y = firstY; y < h; y += height) {
    const y0 = Math.round(y), y1 = Math.round(y + height);
    for (let x = firstX; x < w; x += width) {
      const x0 = Math.round(x), x1 = Math.round(x + width);
      ctx.drawImage(atlas, 0, shelfRows, atlas.width, wallRows, x0, y0, x1 - x0, y1 - y0);
    }
  }

  // Sample by world X on both sides of each vertex. Two adjacent segments
  // then share the same geological feature all the way down their joint.
  // The fractured lower edge of the painted shelf reveals the bedrock.
  for (let i = 1; i < contour.length; i++) {
    const a = contour[i - 1], b = contour[i];
    const run = b.x - a.x;
    if (run <= 0 || Math.min(a.y, b.y) >= h || Math.max(a.y, b.y) + shelfRows * texel <= 0) continue;
    ctx.save();
    ctx.transform(1, (b.y - a.y) / run, 0, 1, a.x, a.y);
    let start = 0;
    while (start < run - 1e-6) {
      const tileX = Math.floor((a.x + start - terrainOriginX) / width + 1e-9);
      const tileStart = terrainOriginX + tileX * width - a.x;
      const end = Math.min(run, tileStart + width);
      const source = Math.max(0, (start - tileStart) / texel);
      ctx.drawImage(atlas, source, 0, Math.min(atlas.width - source, (end - start) / texel),
        shelfRows, start, 0, end - start + .35, shelfRows * texel);
      start = end;
    }
    ctx.restore();
  }
  ctx.restore();
}

const verges = [
  { offset: 9, type: 2 }, { offset: 22, type: 0 }, { offset: 25, type: 3 },
  { offset: 54, type: 1 }, { offset: 81, type: 3 }, { offset: 86, type: 2 },
  { offset: 114, type: 1 },
];

// Plants grow in pockets beside the tread. Steep bare rock cannot carry a tuft.
function forestVerge(ctx: CanvasRenderingContext2D, atlas: HTMLImageElement,
  { w, h, scale, terrainOriginX, ground }: EnvironmentOptions, seconds: number): void {
  const texel = Math.max(.6, scale * .14);
  const period = 131 * scale;
  const first = Math.floor((-terrainOriginX - 16 * texel) / period);
  for (let group = first; terrainOriginX + group * period < w + 16 * texel; group++) {
    for (const verge of verges) {
      const x = terrainOriginX + group * period + verge.offset * scale;
      if (x < -16 * texel || x > w + 16 * texel) continue;
      const y = ground(x);
      if (y < 0 || y > h + 14 * texel || Math.abs(ground(x + scale) - ground(x - scale)) > 1.45 * scale) continue;
      const phase = Math.floor(seconds * 2.4 + verge.offset * .17) % 4;
      ctx.drawImage(atlas, phase * 128 + verge.type * 32, 440, 32, 16,
        Math.round(x - 16 * texel), Math.round(y - 15 * texel), 32 * texel, 16 * texel);
    }
  }
}

function trail(ctx: CanvasRenderingContext2D, art: PixelEnvironment, options: EnvironmentOptions): void {
  if (!art.city && art.groundMaterial) return;
  const { contour, scale, terrainOriginX, h } = options;
  const image = art.cedar ?? art.city?.road ?? art.edge;
  if (!image) return;
  const isCity = !!art.city;
  const texel = Math.max(.55, scale * .12);
  const tileWidth = image.width;
  const tile = tileWidth * texel;
  const top = art.cedar ? 0 : isCity ? 400 : 3;
  const rows = art.cedar ? 24 : isCity ? 13 : 14;
  const lip = art.cedar || isCity ? 0 : 5 * texel;
  if (isCity) cityViaduct(ctx, options);
  // Shear one strip per visible track segment. Its contact row shares the solver line.
  for (let i = 1; i < contour.length; i++) {
    const a = contour[i - 1], b = contour[i];
    if (b.x <= a.x || Math.min(a.y, b.y) - lip > h || Math.max(a.y, b.y) + 2 * scale < 0) continue;
    ctx.save();
    const slope = (b.y - a.y) / (b.x - a.x);
    ctx.transform(1, slope, 0, 1, a.x, a.y);
    if (isCity) {
      ctx.fillStyle = '#111b30';
      ctx.fillRect(0, 0, b.x - a.x + .5, scale * 1.55);
    }
    let dx = 0;
    while (dx < b.x - a.x) {
      const source = (((a.x + dx - terrainOriginX) % tile) + tile) % tile / texel;
      const width = Math.min(b.x - a.x - dx, (tileWidth - source) * texel);
      if (width < .001) { dx += .001; continue; }
      ctx.drawImage(image, source, top, width / texel, rows, dx, -lip, width + .3, rows * texel);
      dx += width;
    }
    ctx.restore();
  }
  if (isCity) {
    // Clip all deck emphasis below the exact solver edge. Stroke widths stay
    // legible at phone scale without shear spikes on near-vertical segments.
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(contour[0].x, contour[0].y);
    for (const point of contour.slice(1)) ctx.lineTo(point.x, point.y);
    ctx.lineTo(contour.at(-1)!.x, Math.max(h, contour.at(-1)!.y));
    ctx.lineTo(contour[0].x, Math.max(h, contour[0].y));
    ctx.closePath();
    ctx.clip();
    ctx.beginPath();
    ctx.moveTo(contour[0].x, contour[0].y);
    for (const point of contour.slice(1)) ctx.lineTo(point.x, point.y);
    ctx.lineJoin = 'bevel';
    const contactDepth = Math.max(2.5, scale * .42);
    for (const [color, depth] of [['#111b30', contactDepth + 3],
      ['#c7c4ad', contactDepth], ['#141c2b', .65]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = depth * 2;
      ctx.stroke();
    }
    ctx.restore();
  }

}

export function drawPixelEnvironment(ctx: CanvasRenderingContext2D, art: PixelEnvironment,
  options: EnvironmentOptions, elapsedMs = 0): void {
  const { w, h, camera, scale } = options;
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  if (art.city) {
    cityPlane(ctx, art, w, h, camera * scale * .10, elapsedMs);
    nightFlight(ctx, options, elapsedMs / 1000);
  } else if (art.cedar) {
    forestBackdrop(ctx, art, options, elapsedMs);
    if (options.trackId === 1 && art.opening) drawForestOpening(ctx, art.opening, options);
    else {
      if (art.groundMaterial) naturalSlope(ctx, art.groundMaterial, options);
      forestVerge(ctx, art.cedar, options, elapsedMs / 1000);
    }
  } else {
    const sky = art.sky?.frame(elapsedMs);
    if (art.atmosphere?.theme === 'coast') drawCoastPanorama(ctx, art.background, options, sky);
    else plane(ctx, art.background, w, h, camera * scale * .10, 0, sky);
    if (art.atmosphere) chapterAtmosphere(ctx, art.atmosphere, options, elapsedMs);
    if (art.near) plane(ctx, art.near, w, h, camera * scale * .46, h * .14);
    if (art.groundMaterial) naturalSlope(ctx, art.groundMaterial, options);
  }
  trail(ctx, art, options);
  ctx.restore();
}
