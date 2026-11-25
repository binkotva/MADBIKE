import type { EnvironmentOptions } from './art.ts';

export type PaintedSite = { trackId: number; image: HTMLImageElement; left: number; top: number; width: number; height: number };
export type RoadArt = { body?: HTMLImageElement; ledge: HTMLImageElement; site?: PaintedSite };

// Seven world units separate the wheel hubs. At this scale the 768-pixel
// ledge strip spans four motorcycles, the ratio in the owner's foreground study.
const rockPixel = .062;
const contactRow = 12;

function wrap(value: number, period: number): number {
  return value - Math.floor(value / period) * period;
}

function drawRock(ctx: CanvasRenderingContext2D, body: HTMLImageElement, options: EnvironmentOptions,
  texel: number, origin: number): void {
  const { contour, terrainOriginY, w, h } = options;
  const top = Math.max(0, Math.floor(Math.min(...contour.map(point => point.y))));
  if (top >= h) return;
  const stone = ctx.createPattern(body, 'repeat');
  if (!stone) return;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(contour[0].x, contour[0].y);
  for (let i = 1; i < contour.length; i++) ctx.lineTo(contour[i].x, contour[i].y);
  const bottom = Math.max(h, ...contour.map(point => point.y));
  ctx.lineTo(contour[contour.length - 1].x, bottom);
  ctx.lineTo(contour[0].x, bottom);
  ctx.closePath();
  ctx.clip('evenodd');
  // One fill keeps adjoining tiles continuous at fractional device scales.
  ctx.transform(texel, 0, 0, texel, origin, terrainOriginY);
  ctx.fillStyle = stone;
  ctx.fillRect(-origin / texel, (top - terrainOriginY) / texel, w / texel, (h - top) / texel);
  ctx.restore();
}

export function drawRoadShelf(ctx: CanvasRenderingContext2D, art: RoadArt, options: EnvironmentOptions): void {
  const { contour, scale, terrainOriginX, trackId = 0, w, h } = options;
  const texel = rockPixel * scale;
  const origin = terrainOriginX - ((trackId * 179) % art.ledge.width) * texel;
  if (art.body) drawRock(ctx, art.body, options, texel, origin);

  // A registered outcrop belongs to these world coordinates on its original
  // course. Its rock face sits under the same riding surface as the rest of the chapter.
  const site = art.site;
  if (site && site.trackId === trackId) {
    const x = terrainOriginX + site.left * scale;
    const y = options.terrainOriginY - site.top * scale;
    if (x < w && x + site.width * scale > 0 && y < h && y + site.height * scale > 0) {
      ctx.drawImage(site.image, x, y, site.width * scale, site.height * scale);
    }
  }

  // Only the outer shelf bends with the trail. The terrace faces and isolated
  // outcrops beneath it are painted once in world space. At sheer cuts the
  // exposed face takes over from the snow, soil or loose gravel of the tread.
  const period = art.ledge.width * texel;
  for (let i = 1; i < contour.length; i++) {
    const a = contour[i - 1], b = contour[i];
    const dx = b.x - a.x;
    if (dx <= 0 || b.x <= 0 || a.x >= w || Math.min(a.y, b.y) - contactRow * texel >= h
      || Math.max(a.y, b.y) + art.ledge.height * texel < 0) continue;
    const grade = (b.y - a.y) / dx;
    const exposure = Math.min(1, Math.max(0, (1.6 - Math.abs(grade)) / .95));
    if (exposure === 0) continue;
    ctx.save();
    ctx.globalAlpha *= exposure;
    ctx.transform(1, grade, 0, 1, a.x, a.y);
    let offset = wrap(a.x - origin, period);
    for (let x = 0; x < dx - .00001;) {
      const span = Math.min(dx - x, period - offset);
      ctx.drawImage(art.ledge, offset / texel, 0, span / texel, art.ledge.height,
        x, -contactRow * texel, span + .05, art.ledge.height * texel);
      x += span;
      offset = 0;
    }
    ctx.restore();
  }
}
