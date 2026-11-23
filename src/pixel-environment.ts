import type { EnvironmentOptions } from './art.ts';

export type PixelEnvironment = {
  background: HTMLImageElement;
  near?: HTMLImageElement;
  city?: { opaqueHeight: number; baseColor: string; road?: HTMLImageElement };
  clouds?: HTMLImageElement;
  edge?: HTMLImageElement;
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

const cloudBanks = [
  { x: 0, y: 20, width: 245, height: 58, speed: 5 },
  { x: 211, y: 28, width: 203, height: 66, speed: 3.2 },
  { x: 445, y: 43, width: 181, height: 44, speed: 4 },
  { x: 581, y: 11, width: 246, height: 64, speed: 6 },
];

function cloudLayer(ctx: CanvasRenderingContext2D, atlas: HTMLImageElement,
  { w, h, camera, scale }: EnvironmentOptions, seconds: number): void {
  const unit = Math.max(w / 836, h / 470);
  const period = 836 * unit;
  for (const [i, bank] of cloudBanks.entries()) {
    const origin = (bank.x + seconds * bank.speed) * unit - camera * scale * (.045 + i * .007);
    const first = origin - Math.ceil((origin + bank.width * unit) / period) * period;
    for (let x = first; x < w; x += period) {
      if (x + bank.width * unit <= 0) continue;
      ctx.drawImage(atlas, 0, i * 68, bank.width, bank.height,
        Math.round(x), Math.round(bank.y * unit), bank.width * unit, bank.height * unit);
    }
  }
}

// Distant birds alternate a folded and an outstretched silhouette as they circle the ridge.
function birds(ctx: CanvasRenderingContext2D, options: EnvironmentOptions, seconds: number): void {
  const { w, h, camera, scale } = options;
  const dot = Math.max(1, Math.round(Math.min(w, h) / 300));
  const repeat = w + 150 * dot;
  const origin = w * .46 - camera * scale * .14 + seconds * 9 * dot;
  const left = ((origin % repeat) + repeat) % repeat - 55 * dot;
  ctx.fillStyle = '#343d4a';
  for (let i = 0; i < 4; i++) {
    const x = Math.round(left + i * 13 * dot);
    const y = Math.round(h * .23 + (Math.abs(i - 1) * 3 + Math.sin(seconds * .8 + i) * 2) * dot);
    const tip = Math.sin(seconds * 4 + i * 1.8) > .15 ? -dot : dot;
    ctx.fillRect(x, y, 3 * dot, dot);
    ctx.fillRect(x - 2 * dot, y + tip, 2 * dot, dot);
    ctx.fillRect(x + 3 * dot, y + tip, 2 * dot, dot);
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

function trestles(ctx: CanvasRenderingContext2D, options: EnvironmentOptions, city: boolean): void {
  const { w, h, scale, ground, terrainOriginX } = options;
  const pitch = 23 * scale;
  const post = Math.max(2, Math.round(.83 * scale));
  const dark = city ? '#202c41' : '#392f30';
  const mid = city ? '#4a607b' : '#765642';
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
    ctx.fillStyle = city ? '#84919b' : '#b68c60';
    ctx.fillRect(x - post * 1.6, y + post * 1.6, post * 3, post * .55);
  }
}

function trail(ctx: CanvasRenderingContext2D, art: PixelEnvironment, options: EnvironmentOptions): void {
  const { contour, scale, terrainOriginX, h } = options;
  const image = art.city?.road ?? art.edge;
  if (!image) return;
  const isCity = !!art.city;
  const texel = Math.max(.55, scale * .12);
  const tile = image.width * texel;
  const top = isCity ? 400 : 3;
  const rows = isCity ? 13 : 14;
  const lip = isCity ? 0 : 5 * texel;
  trestles(ctx, options, isCity);
  // Shear one strip per visible track segment. Its contact row shares the solver line.
  for (let i = 1; i < contour.length; i++) {
    const a = contour[i - 1], b = contour[i];
    if (b.x <= a.x || Math.min(a.y, b.y) - lip > h || Math.max(a.y, b.y) + 2 * scale < 0) continue;
    ctx.save();
    ctx.transform(1, (b.y - a.y) / (b.x - a.x), 0, 1, a.x, a.y);
    ctx.fillStyle = isCity ? '#263144' : '#553f32';
    ctx.fillRect(0, 0, b.x - a.x + .5, scale * 1.55);
    ctx.fillStyle = isCity ? '#66778b' : '#ac8457';
    ctx.fillRect(0, scale * 1.05, b.x - a.x + .5, Math.max(1, scale * .22));
    let dx = 0;
    while (dx < b.x - a.x) {
      const source = (((a.x + dx - terrainOriginX) % tile) + tile) % tile / texel;
      const width = Math.min(b.x - a.x - dx, (image.width - source) * texel);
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
  } else {
    plane(ctx, art.background, w, h, camera * scale * .10, 0);
    if (art.clouds) cloudLayer(ctx, art.clouds, options, elapsedMs / 1000);
    birds(ctx, options, elapsedMs / 1000);
    if (art.near) plane(ctx, art.near, w, h, camera * scale * .46, h * .14);
  }
  trail(ctx, art, options);
  ctx.restore();
}
