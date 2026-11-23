import type { EnvironmentOptions } from './art.ts';

export type PixelEnvironment = {
  background: HTMLImageElement;
  near?: HTMLImageElement;
  city?: { opaqueHeight: number; baseColor: string; road?: HTMLImageElement };
  clouds?: HTMLImageElement;
  edge?: HTMLImageElement;
  cedar?: HTMLImageElement;
  whitewater?: HTMLImageElement;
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

// All positions in the waterfall atlas refer to the same 710 × 470 painted panorama.
const falls = [{ x: 69, y: 221 }, { x: 306, y: 301 }, { x: 394, y: 252 }];

function grovePlane(ctx: CanvasRenderingContext2D, image: HTMLImageElement,
  options: EnvironmentOptions, factor: number, top: number, water?: HTMLImageElement, seconds = 0): void {
  const { w, h, camera, scale } = options;
  const unit = Math.max(w / Math.min(836, image.width), h / 470);
  const width = Math.round(image.width * unit);
  const height = Math.round(image.height * unit);
  const offset = Math.round(camera * scale * factor);
  const y = Math.round(top);
  for (let x = -((offset % width + width) % width); x < w; x += width) {
    ctx.drawImage(image, x, y, width, height);
    if (!water) continue;
    for (const [index, fall] of falls.entries()) {
      const left = x + Math.round(fall.x * unit);
      if (left > w || left + 32 * unit < 0) continue;
      const frame = (Math.floor(seconds * 14) + index * 3) % 8;
      ctx.drawImage(water, index * 32, frame * 72, 32, 72,
        left, y + Math.round(fall.y * unit), 32 * unit, 72 * unit);
    }
  }
}

// The ravens cross the mountain skyline at different speeds and hold their wings on a glide.
function ravens(ctx: CanvasRenderingContext2D, atlas: HTMLImageElement,
  { w, h, camera, scale }: EnvironmentOptions, seconds: number): void {
  const unit = Math.max(.7, Math.min(w, h) / 445);
  const period = w + 178 * unit;
  for (let i = 0; i < 3; i++) {
    const clock = seconds + i * .32;
    const size = unit * (1 - i * .15);
    const path = w * .46 + (clock * (28 - i * 2) + i * 47) * unit - camera * scale * .18;
    const x = ((path % period + period) % period) - 48 * unit;
    const cycle = (clock * 1.17 + i * .8) % 3.1;
    const frame = cycle < 1.25 ? Math.floor(cycle * 9.6) % 6 : 2;
    const y = h * .24 + unit * (Math.sin(clock * .8 + i) * 7 - i * 9);
    ctx.drawImage(atlas, frame * 32, 64, 32, 24,
      Math.round(x), Math.round(y), 32 * size, 24 * size);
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

function cedarLog(ctx: CanvasRenderingContext2D, atlas: HTMLImageElement,
  x: number, y: number, endX: number, endY: number, thickness: number, bark: number): void {
  const dx = endX - x;
  const dy = endY - y;
  const length = Math.hypot(dx, dy);
  if (length < 1) return;
  ctx.save();
  ctx.transform(dx / length, dy / length, -dy / length, dx / length, x, y);
  ctx.drawImage(atlas, 0, bark * 12, 128, 12, 0, -thickness / 2, length, thickness);
  ctx.restore();
}

const pierOffsets = [0, 24, 51, 72, 104];
const pierHeights = [11.5, 8, 14.5, 9.5, 12.8];

type CedarPier = {
  x: number; seat: number; reach: number; left: number; right: number;
  leftJoint: number; rightJoint: number; foot: number; variant: number;
};

function planPier(x: number, variant: number, { ground, scale }: EnvironmentOptions): CedarPier {
  const seat = ground(x) + scale * .9;
  const reach = (4.2 + variant % 3) * scale;
  const left = ground(x - reach) + scale * .8;
  const right = ground(x + reach) + scale * .8;
  const leftJoint = Math.max(left, seat) + 4.2 * scale;
  const rightJoint = Math.max(right, seat) + 4.2 * scale;
  const foot = Math.max(seat + pierHeights[variant] * scale, leftJoint + scale, rightJoint + scale);
  return { x, seat, reach, left, right, leftJoint, rightJoint, foot, variant };
}

function bedrock(ctx: CanvasRenderingContext2D, atlas: HTMLImageElement,
  piers: CedarPier[], { w, h, scale, terrainOriginX, terrainOriginY }: EnvironmentOptions): void {
  // Continuous rock carries every footing. Between shoulders the gorge opens below the span.
  const outline = [{ x: piers[0].x, y: piers[0].foot + 2 * scale }];
  for (let i = 1; i < piers.length; i++) {
    const a = piers[i - 1];
    const b = piers[i];
    const span = b.x - a.x;
    const bottom = Math.max(a.foot, b.foot) + (10 + a.variant % 3 * 3) * scale;
    outline.push(
      { x: a.x + span * .19, y: a.foot + 4 * scale },
      { x: a.x + span * .27, y: a.foot + 4.6 * scale },
      { x: a.x + span * .39, y: bottom - scale },
      { x: a.x + span * .55, y: bottom + scale },
      { x: b.x - span * .26, y: b.foot + 5.1 * scale },
      { x: b.x - span * .20, y: b.foot + 4.9 * scale },
      { x: b.x, y: b.foot + 2 * scale },
    );
  }
  const top = Math.max(0, Math.min(...outline.map(p => p.y)));
  if (top >= h) return;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(outline[0].x, h + 1);
  for (const p of outline) ctx.lineTo(p.x, p.y);
  ctx.lineTo(outline[outline.length - 1].x, h + 1);
  ctx.closePath();
  ctx.clip();
  const width = Math.round(24 * scale);
  const height = Math.round(12 * scale);
  const startX = -((-Math.round(terrainOriginX) % width + width) % width);
  const startY = top - ((top - Math.round(terrainOriginY)) % height + height) % height;
  for (let y = startY; y < h; y += height) {
    for (let x = startX; x < w; x += width) {
      ctx.drawImage(atlas, 0, 160, 128, 64, x, y, width, height);
    }
  }
  for (const [i, pier] of piers.entries()) {
    const width = (21 + pier.variant % 3 * 2) * scale;
    if (pier.x + width / 2 < 0 || pier.x - width / 2 > w) continue;
    const neighbor = Math.max(piers[i - 1]?.foot ?? pier.foot, piers[i + 1]?.foot ?? pier.foot);
    const depth = 26 * scale + Math.max(0, neighbor - pier.foot) * .79;
    ctx.drawImage(atlas, (pier.variant % 3) * 64, 224, 64, 128,
      pier.x - width * .50, pier.foot + scale * 2.2, width, depth);
  }
  ctx.restore();
}

function cedarPiers(ctx: CanvasRenderingContext2D, atlas: HTMLImageElement, options: EnvironmentOptions): void {
  const { w, h, scale, ground, terrainOriginX } = options;
  const period = 129 * scale;
  const first = Math.floor((-terrainOriginX - 33 * scale) / period);
  const piers: CedarPier[] = [];
  for (let group = first; terrainOriginX + group * period < w + 33 * scale; group++) {
    for (const [i, offset] of pierOffsets.entries()) {
      const x = terrainOriginX + group * period + offset * scale;
      if (x >= -33 * scale && x <= w + 33 * scale) piers.push(planPier(x, i, options));
    }
  }
  bedrock(ctx, atlas, piers, options);
  for (const { x, left, right, foot, seat, reach, leftJoint, rightJoint, variant } of piers) {
    if (x < -8 * scale || x > w + 8 * scale || Math.min(left, right, seat) > h + scale) continue;
    const rockWidth = (11 + variant % 3) * scale;
    ctx.drawImage(atlas, (variant % 3) * 64, 96, 64, 64,
      x - rockWidth * .51, foot - scale * 1.1, rockWidth, 11.5 * scale);
    cedarLog(ctx, atlas, x + 1.9 * scale, foot + scale * .3,
      x + scale, ground(x + scale) + scale, scale * .72, 3);
    cedarLog(ctx, atlas, x, foot + scale * .2, x, seat, scale * 1.28, variant % 4);
    cedarLog(ctx, atlas, x - reach, left, x, leftJoint, scale * .75, 2);
    cedarLog(ctx, atlas, x, rightJoint, x + reach, right, scale * .75, 1);
    const cap = 1.95 * scale;
    ctx.drawImage(atlas, 141, 4, 11, 9, x - cap / 2, seat - scale * .12, cap, cap * .82);
  }
}

function trail(ctx: CanvasRenderingContext2D, art: PixelEnvironment, options: EnvironmentOptions): void {
  const { contour, scale, terrainOriginX, h } = options;
  const image = art.cedar ?? art.city?.road ?? art.edge;
  if (!image) return;
  const isCity = !!art.city;
  const texel = Math.max(.55, scale * .12);
  const tileWidth = art.cedar ? 128 : image.width;
  const tile = tileWidth * texel;
  const top = art.cedar ? 50 : isCity ? 400 : 3;
  const rows = art.cedar ? 8 : isCity ? 13 : 14;
  const lip = art.cedar || isCity ? 0 : 5 * texel;
  if (art.cedar) cedarPiers(ctx, art.cedar, options);
  else trestles(ctx, options, isCity);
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
    if (art.cedar) {
      ctx.drawImage(art.cedar, 0, 0, 128, 12, 0, scale * .38, b.x - a.x + .5, scale * 1.17);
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
    grovePlane(ctx, art.background, options, .10, 0, art.whitewater, elapsedMs / 1000);
    if (art.clouds) cloudLayer(ctx, art.clouds, options, elapsedMs / 1000);
    ravens(ctx, art.cedar, options, elapsedMs / 1000);
    if (art.near) grovePlane(ctx, art.near, options, .46, h * .12);
  } else {
    plane(ctx, art.background, w, h, camera * scale * .10, 0);
    if (art.clouds) cloudLayer(ctx, art.clouds, options, elapsedMs / 1000);
    birds(ctx, options, elapsedMs / 1000);
    if (art.near) plane(ctx, art.near, w, h, camera * scale * .46, h * .14);
  }
  trail(ctx, art, options);
  ctx.restore();
}
