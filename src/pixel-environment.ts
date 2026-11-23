import type { EnvironmentOptions } from './art.ts';

export type PixelEnvironment = {
  background: HTMLImageElement;
  near?: HTMLImageElement;
  city?: { opaqueHeight: number; baseColor: string; road?: HTMLImageElement };
  clouds?: HTMLImageElement;
  whitewater?: HTMLImageElement;
  edge?: HTMLImageElement;
  soil?: HTMLImageElement;
  earth?: string;
  cedar?: HTMLImageElement;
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
  for (let tileX = tileLeft(offset, width); tileX < w; tileX += width) {
    ctx.drawImage(art.background, tileX, 0, width, height);
    if (!art.whitewater) continue;
    for (let i = 0; i < waterfallAnchors.length; i++) {
      const [ax, ay] = waterfallAnchors[i];
      const x = tileX + ax * sx, y = ay * sy;
      if (x + 40 * sx <= 0 || x >= w || y >= h) continue;
      ctx.drawImage(art.whitewater, i * 40, frame * 100, 40, 100, x, y, 40 * sx, 100 * sy);
    }
  }

  if (art.clouds) {
    const drift = Math.round(elapsedMs / 1000 * 2.4 * sx);
    for (let x = tileLeft(offset - drift, width); x < w; x += width) {
      ctx.drawImage(art.clouds, x, 0, width, art.clouds.height * sy);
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

// A tall asymmetric spur can expose the ravine through a rock window. Low rolls stay solid.
function rockWindows({ w, h, ground, scale, terrainOriginX }: EnvironmentOptions) {
  const windows = [];
  const pitch = 56 * scale;
  const offset = terrainOriginX - 12 * scale;
  for (let i = Math.floor((-offset - 20 * scale) / pitch); ; i++) {
    const x = offset + i * pitch;
    if (x - 20 * scale > w) break;
    const crest = ground(x);
    const left = ground(x - 21 * scale) - crest;
    const right = ground(x + 21 * scale) - crest;
    const relief = Math.max(left, right);
    if (relief < 14 * scale || Math.min(left, right) > relief * .45 || Math.min(left, right) < -8 * scale) continue;
    const direction = left >= right ? 1 : -1;
    const point = (u: number, depth: number) => {
      const px = x + u * direction * scale;
      return { x: px, y: Math.max(ground(px) + 6.5 * scale, crest + depth * scale) };
    };
    const roof = [point(-19.9, 24), point(-17.8, 21.4), point(-17.1, 18.2), point(-14, 17.4),
      point(-12, 12.7), point(-9.7, 12.4),
      point(-7, 9.2), point(-3.5, 8.7), point(.4, 7.1), point(4.9, 7.7),
      point(6.2, 10.9), point(8.7, 11.8), point(9.1, 14.5), point(11.7, 15.3),
      point(11.4, 20.7), point(12.9, 23.2)];
    const floor = Math.max(23, Math.min(39, relief / scale + 16));
    if (Math.min(...roof.map(p => p.y)) > h || crest + (floor + 8) * scale < 0) continue;
    windows.push({ roof, floor: [point(14.9, floor - 2), point(11, floor - 1.6),
      point(7.8, floor - 3.7), point(4, floor - 3.3), point(-1, floor + .3),
      point(-6, floor + .8), point(-10.7, floor + 3.2), point(-16, floor + 3.8),
      point(-20.8, floor + 6), point(-20.1, floor + 2.4),
      point(-21, floor - .3), point(-19.5, floor - 3.4), point(-19.8, floor - 6.5)] });
  }
  return windows;
}

// Bedrock is world-aligned. Only the thin layer of worn soil follows the wheel surface.
function naturalSlope(ctx: CanvasRenderingContext2D, atlas: HTMLImageElement,
  options: EnvironmentOptions, earth?: string): void {
  const { w, h, scale, contour, terrainOriginX, terrainOriginY } = options;
  const top = Math.floor(Math.min(...contour.map(p => p.y)));
  if (top >= h) return;
  const texel = Math.max(.6, scale * .155);
  const sourceY = earth ? 0 : 40;
  const rows = earth ? atlas.height : 384;
  const width = Math.round(atlas.width * texel);
  const height = Math.round(rows * texel);
  const firstY = Math.max(0, top);
  const startX = Math.round(terrainOriginX) + Math.floor(-Math.round(terrainOriginX) / width) * width;
  const startY = Math.round(terrainOriginY) + Math.floor((firstY - Math.round(terrainOriginY)) / height) * height;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(contour[0].x, h + 1);
  for (const point of contour) ctx.lineTo(point.x, point.y);
  ctx.lineTo(contour[contour.length - 1].x, h + 1);
  ctx.closePath();
  const windows = earth ? [] : rockWindows(options);
  for (const { roof, floor } of windows) {
    ctx.moveTo(roof[0].x, roof[0].y);
    for (const point of [...roof.slice(1), ...floor]) ctx.lineTo(point.x, point.y);
    ctx.closePath();
  }
  ctx.clip('evenodd');
  if (earth) {
    ctx.fillStyle = earth;
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = .22;
  }
  for (let y = startY; y < h; y += height) {
    for (let x = startX; x < w; x += width) {
      ctx.drawImage(atlas, 0, sourceY, atlas.width, rows, x, y, width, height);
    }
  }
  ctx.restore();

  for (const { roof } of windows) {
    // The near lip breaks along the joints, with reflected light on the lower planes.
    for (let i = 1; i < roof.length; i++) {
      const a = roof[i - 1], b = roof[i];
      const depthA = i === 1 ? 0 : (.65 + ((i - 1) % 4) * .36) * scale;
      const depthB = i === roof.length - 1 ? 0 : (.65 + (i % 4) * .36) * scale;
      ctx.fillStyle = ['#3b4548', '#414b4c', '#364248', '#41494a'][i % 4];
      ctx.beginPath();
      ctx.moveTo(a.x, a.y - scale * .2);
      ctx.lineTo(b.x, b.y - scale * .2);
      ctx.lineTo(b.x, b.y + depthB);
      ctx.lineTo(a.x, a.y + depthA);
      ctx.closePath();
      ctx.fill();
      if (i % 3 === 1) {
        ctx.fillStyle = '#535951';
        ctx.beginPath();
        ctx.moveTo(a.x, a.y - scale * .5);
        ctx.lineTo(b.x, b.y - scale * 1.9);
        ctx.lineTo(b.x - (b.x - a.x) * .18, b.y - scale * .85);
        ctx.closePath();
        ctx.fill();
      }
    }
  }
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
    ctx.transform(1, (b.y - a.y) / (b.x - a.x), 0, 1, a.x, a.y);
    if (isCity) {
      ctx.fillStyle = '#263144';
      ctx.fillRect(0, 0, b.x - a.x + .5, scale * 1.55);
      ctx.fillStyle = '#66778b';
      ctx.fillRect(0, scale * 1.05, b.x - a.x + .5, Math.max(1, scale * .22));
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
}

export function drawPixelEnvironment(ctx: CanvasRenderingContext2D, art: PixelEnvironment,
  options: EnvironmentOptions, elapsedMs = 0): void {
  const { w, h, camera, scale } = options;
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  if (art.city) {
    cityPlane(ctx, art, w, h, camera * scale * .10);
    nightFlight(ctx, options, elapsedMs / 1000);
  } else if (art.cedar) {
    forestBackdrop(ctx, art, options, elapsedMs);
    naturalSlope(ctx, art.cedar, options);
    forestVerge(ctx, art.cedar, options, elapsedMs / 1000);
  } else {
    plane(ctx, art.background, w, h, camera * scale * .10, 0);
    if (art.near) plane(ctx, art.near, w, h, camera * scale * .46, h * .14);
    if (art.soil) naturalSlope(ctx, art.soil, options, art.earth ?? '#65594e');
  }
  trail(ctx, art, options);
  ctx.restore();
}
