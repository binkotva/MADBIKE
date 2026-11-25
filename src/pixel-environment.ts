import { drawMovingSky, type SkyMotion } from './sky-motion.ts';
import { drawCityViaduct } from './city-viaduct.ts';
import { drawRoadShelf, type RoadArt } from './road-shelf.ts';
import { drawForestOpening } from './forest-opening.ts';
import { chapterPanoramaFrame, drawChapterPanorama } from './chapter-panorama.ts';
import type { EnvironmentOptions } from './art.ts';
import { drawEnvironmentLife } from './environment-life.ts';

export type PixelEnvironment = {
  background: HTMLImageElement;
  sky?: SkyMotion;
  near?: HTMLImageElement;
  city?: { opaqueHeight: number; baseColor: string; road?: HTMLImageElement; supports?: HTMLImageElement };
  clouds?: HTMLImageElement;
  whitewater?: HTMLImageElement;
  edge?: HTMLImageElement;
  soil?: HTMLImageElement;
  roadArt?: RoadArt;
  groundMaterial?: HTMLImageElement;
  groundCover?: 'snow';
  courseMaterial?: { trackId: number; image: HTMLImageElement };
  opening?: HTMLImageElement;
  earth?: string;
  cedar?: HTMLImageElement;
  distantHaze?: { color: string; ramp?: readonly [number, number] };
  atmosphere?: { image: HTMLImageElement; theme: string };
  life?: { image: HTMLImageElement; theme: string };
};

function tileLeft(offset: number, width: number): number {
  return -((offset % width + width) % width);
}

// Each atlas column is a distinct 40 × 100 waterfall on the full ravine painting.
const waterfallAnchors = [[186, 215], [426, 296], [512, 246], [60, 203]] as const;
const forestCloudBanks = [[24, 28, 225, 58, 3.4], [286, 14, 110, 34, 2.1],
  [442, 61, 110, 34, 4.2], [592, 99, 92, 33, 2.8]] as const;

function forestBackdrop(ctx: CanvasRenderingContext2D, art: PixelEnvironment,
  options: EnvironmentOptions, elapsedMs: number): void {
  const { x, y, width, height } = chapterPanoramaFrame(art.background, options, 'background');
  const sx = width / art.background.width, sy = height / art.background.height;
  drawChapterPanorama(ctx, art.background, options, 'background', art.sky?.frame(elapsedMs));

  if (art.whitewater) {
    const frame = Math.floor(elapsedMs / 80) % 16;
    for (const [column, [ax, ay]] of waterfallAnchors.entries()) {
      const left = x + ax * sx, top = y + ay * sy;
      if (left + 40 * sx <= 0 || left >= options.w || top + 100 * sy <= 0 || top >= options.h) continue;
      ctx.drawImage(art.whitewater, column * 40, frame * 100, 40, 100, left, top, 40 * sx, 100 * sy);
    }
  }

  if (art.clouds) {
    // The cloud atlas starts 126 source pixels inside the original painting.
    for (const [bx, by, bw, bh, speed] of forestCloudBanks) {
      const drift = 24 * Math.sin(elapsedMs / 1000 * speed / 24);
      ctx.drawImage(art.clouds, bx, by, bw, bh,
        Math.round(x + (126 + bx + drift) * sx), Math.round(y + by * sy), bw * sx, bh * sy);
    }
  }

  if (art.near) drawChapterPanorama(ctx, art.near, options, 'near');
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

// The upper 96 atlas rows depict the worn rock shelf. The rest is seamless
// two-axis bedrock. Both are registered in world units, including on resize.
const shelfRows = 96;
const contactRow = 26;
const terrainTexel = .22;
export const terrainContourMargin = 2 * contactRow * terrainTexel;

// A narrow rind crosses the contact line. Deeper rock belongs to the stationary
// wall. Only the last few source rows blend into it.
const dustRear = 4;
const dustFace = 3;

function direction(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.atan2(b.y - a.y, b.x - a.x);
}

function naturalSlope(ctx: CanvasRenderingContext2D, atlas: HTMLImageElement,
  options: EnvironmentOptions, sandstone = false, snow = false): void {
  const { w, h, scale, terrainOriginX, terrainOriginY, contour } = options;
  const coverRear = snow ? 8 : dustRear;
  const coverFace = snow ? 8 : dustFace;
  const top = Math.max(0, Math.floor(Math.min(...contour.map(point => point.y))));
  const texel = scale * terrainTexel;
  if (top - contactRow * texel >= h) return;
  const width = atlas.width * texel;
  const wallRows = atlas.height - shelfRows;
  const height = wallRows * texel;
  ctx.save();
  // The four authored detail layers on course 14 sit over the common canyon.
  // Soften their deep mineral seams while preserving the opaque riding edge.
  if (sandstone) ctx.globalAlpha *= .67;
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

  ctx.restore();

  // Only the tread turns with the trail. Its tangent and normal form a rigid
  // frame, so every painted texel stays square even on a vertical climb.
  let distance = options.contourDistance * scale;
  for (let i = 1; i < contour.length; i++) {
    const a = contour[i - 1], b = contour[i];
    const run = b.x - a.x, rise = b.y - a.y;
    const length = Math.hypot(run, rise);
    const phase = distance;
    distance += length;
    const underside = sandstone ? shelfRows / 2 : contactRow + coverFace;
    if (run <= 0 || Math.min(a.y, b.y) - contactRow * texel >= h
      || Math.max(a.y, b.y) + (underside - contactRow) * texel < 0) continue;

    const angle = direction(a, b);
    // Each pair of adjoining pieces meets on its angle bisector. Extend the
    // painting to the join and clip it there without remapping its pixels.
    const leftJoin = i > 1 ? Math.tan((angle - direction(contour[i - 2], a)) / 2) : 0;
    const rightJoin = i + 1 < contour.length ? Math.tan((angle - direction(b, contour[i + 1])) / 2) : 0;
    const upper = -contactRow * texel, lower = (underside - contactRow) * texel;
    const leftTop = leftJoin * upper, leftBottom = leftJoin * lower;
    const rightTop = length + rightJoin * upper, rightBottom = length + rightJoin * lower;
    ctx.save();
    ctx.transform(run / length, rise / length, rise ? -rise / length : 0, run / length, a.x, a.y);
    const overlap = contactRow * texel;
    // Limit each painted extension to the thickness of the material. A
    // hairpin's angle bisectors can otherwise project far beyond its tip.
    const start = i === 1 ? -overlap : Math.max(-overlap, Math.min(leftTop, leftBottom));
    const end = i === contour.length - 1 ? length + overlap : Math.min(length + overlap, Math.max(rightTop, rightBottom));
    if (leftJoin || rightJoin) {
      ctx.beginPath();
      ctx.moveTo(i === 1 ? start : leftTop, upper);
      ctx.lineTo(i === contour.length - 1 ? end : rightTop, upper);
      ctx.lineTo(i === contour.length - 1 ? end : rightBottom, lower);
      ctx.lineTo(i === 1 ? start : leftBottom, lower);
      ctx.closePath();
      ctx.clip();
    }

    const paint = (row: number, count: number, offsetRows: number) => {
      for (let x = start; x < end - 1e-6;) {
        const offset = ((phase + x) % width + width) % width;
        const span = Math.min(end - x, width - offset);
        if (span < 1e-6) { x += 1e-6; continue; }
        ctx.drawImage(atlas, offset / texel, row, span / texel, count,
          x, offsetRows * texel, span, count * texel);
        x += span;
      }
    };

    if (sandstone) paint(48, 48, -contactRow);
    // Exposed stone carries the wheel across cuts in the loose material. Use a
    // quieter mineral row on the wall and retain the same two-texel footprint
    // around the contact even when there is no sand at all.
    paint(sandstone ? contactRow : 28, 2, -1);

    const cosine = run / length;
    const radius = 3.5 * scale;
    const segmentGrade = Math.abs(rise / run);
    const step = 2 * texel;
    const first = Math.floor((phase + start) / step);
    const last = Math.ceil((phase + end) / step);
    const lowerEdge: number[] = [];
    let hasDust = false;
    ctx.beginPath();
    for (let index = first; index <= last; index++) {
      const u = index * step - phase;
      const x = a.x + u * cosine;
      let grade = segmentGrade;
      if (x < a.x + radius || x > b.x - radius) {
        const y = options.ground(x);
        const gradeAt = (r: number) => Math.max(Math.abs(y - options.ground(x - r)),
          Math.abs(y - options.ground(x + r))) / r;
        grade = Math.max(gradeAt(radius), gradeAt(.7 * scale));
      }
      const t = Math.max(0, Math.min(1, (1.25 - grade) / .95));
      const coverage = t * t * (3 - 2 * t);
      // The projecting edge breaks into grains at two different scales.
      // These positions belong to the trail, so a camera crop cannot reseed them.
      const grain = Math.sin(index * .47) * .10 + Math.sin(index * 1.79) * .12;
      const rear = Math.round(coverRear * (snow ? .85 + grain * .6 : .68 + grain) * coverage);
      const face = Math.round(coverFace * (snow ? .85 - grain * .6 : .7 - grain * .8) * coverage);
      lowerEdge.push(face * texel);
      hasDust ||= rear + face > 0;
      if (index === first) ctx.moveTo(u, -rear * texel);
      else ctx.lineTo(u, -rear * texel);
    }
    if (hasDust) {
      for (let index = last; index >= first; index--) {
        ctx.lineTo(index * step - phase, lowerEdge[index - first]);
      }
      ctx.closePath();
      ctx.clip();
      paint(contactRow - coverRear, coverRear + coverFace, -coverRear);
    }
    ctx.restore();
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
  if (!art.city && (art.roadArt || art.groundMaterial)) return;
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
  if (art.city) drawCityViaduct(ctx, options, art.city.supports);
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
      forestVerge(ctx, art.cedar, options, elapsedMs / 1000);
      if (art.roadArt) drawRoadShelf(ctx, art.roadArt, options);
      else if (art.groundMaterial) naturalSlope(ctx, art.groundMaterial, options);
    }
  } else {
    const sky = art.sky?.frame(elapsedMs);
    drawChapterPanorama(ctx, art.background, options, 'background', sky);
    if (art.atmosphere && (!art.life || art.life.theme === 'coast')) chapterAtmosphere(ctx, art.atmosphere, options, elapsedMs);
    if (art.near) drawChapterPanorama(ctx, art.near, options, 'near');
    const shelf = art.courseMaterial?.trackId === options.trackId ? art.courseMaterial : undefined;
    if (art.distantHaze) {
      const { color, ramp } = art.distantHaze;
      if (ramp) {
        // Dust gathers over the terraced pit below the sky in the source painting.
        const frame = chapterPanoramaFrame(art.background, options, 'background');
        const veil = ctx.createLinearGradient(0, frame.y + frame.height * ramp[0], 0, frame.y + frame.height * ramp[1]);
        veil.addColorStop(0, 'transparent');
        veil.addColorStop(1, color);
        ctx.fillStyle = veil;
      } else ctx.fillStyle = color;
      ctx.fillRect(0, 0, w, h);
    }
    if (art.roadArt) drawRoadShelf(ctx, art.roadArt, options);
    if (shelf) naturalSlope(ctx, shelf.image, options, true);
    else if (!art.roadArt && art.groundMaterial) naturalSlope(ctx, art.groundMaterial, options, false, art.groundCover === 'snow');
  }
  trail(ctx, art, options);
  if (art.city && art.roadArt) drawRoadShelf(ctx, art.roadArt, options);
  if (art.life) drawEnvironmentLife(ctx, art.life.image, art.life.theme, options, elapsedMs);
  ctx.restore();
}
