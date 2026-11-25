import type { EnvironmentOptions } from './art.ts';

// Source coordinates in the native ironwork atlas. A texel keeps its world size
// when the rider accelerates, the camera reverses, or the screen rotates.
const texelSize = .145;
const spans = [22, 26, 20] as const;
const viaductSection = spans.reduce((total, span) => total + span, 0);

function drawBent(ctx: CanvasRenderingContext2D, atlas: HTMLImageElement,
  x: number, y: number, texel: number, w: number, h: number, variant: number): void {
  const left = Math.round(x - 24 * texel);
  const right = Math.round(x + 24 * texel);
  if (left >= w || right <= 0 || y >= h) return;
  const top = y + 4 * texel;
  const shaftTop = top + 22 * texel;
  const repeat = 48 * texel;
  const first = Math.max(0, Math.floor(-shaftTop / repeat));
  for (let i = first; shaftTop + i * repeat < h; i++) {
    const sy = Math.round(shaftTop + i * repeat);
    const bottom = Math.round(shaftTop + (i + 1) * repeat);
    ctx.drawImage(atlas, 0, 48, 48, 48, left, sy, right - left, bottom - sy);
  }
  if (shaftTop > -3 * texel) {
    ctx.drawImage(atlas, 0, variant * 24, 48, 24,
      left, Math.round(top), right - left, Math.round(top + 24 * texel) - Math.round(top));
  }
}

function drawFascia(ctx: CanvasRenderingContext2D, atlas: HTMLImageElement,
  { contour, scale, terrainOriginX, h }: EnvironmentOptions): void {
  const texel = texelSize * scale;
  const repeat = 96 * texel;
  for (let i = 1; i < contour.length; i++) {
    const a = contour[i - 1], b = contour[i];
    const dx = b.x - a.x;
    if (dx <= 0 || Math.min(a.y, b.y) >= h || Math.max(a.y, b.y) + 24 * texel < 0) continue;
    ctx.save();
    ctx.transform(1, (b.y - a.y) / dx, 0, 1, a.x, a.y);
    // The unchanged driving cap covers the top of the web. Each adjoining
    // course segment resumes the native rivet spacing at its own world X.
    const phase = ((a.x - terrainOriginX) % repeat + repeat) % repeat;
    let dest = 0;
    let column = Math.min(96, phase / texel);
    while (dest < dx) {
      const length = Math.min(dx - dest, (96 - column) * texel);
      ctx.drawImage(atlas, 48 + column, 0, length / texel, 16, dest, 7 * texel, length + .4, 16 * texel);
      dest += length;
      column = 0;
    }
    ctx.restore();
  }
}

export function drawCityViaduct(ctx: CanvasRenderingContext2D, options: EnvironmentOptions,
  atlas?: HTMLImageElement): void {
  const { w, h, scale, ground, terrainOriginX, contour } = options;
  const section = viaductSection * scale;
  const texel = scale * texelSize;
  // Clip battered column heads where the native route cuts sharply down into
  // a valley. No element of the supporting structure is rideable.
  if (atlas) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(contour[0].x, contour[0].y);
    for (const point of contour.slice(1)) ctx.lineTo(point.x, point.y);
    const bottom = Math.max(h, ...contour.map(point => point.y));
    ctx.lineTo(contour.at(-1)!.x, bottom);
    ctx.lineTo(contour[0].x, bottom);
    ctx.closePath();
    ctx.clip();
  }
  const first = Math.floor((-terrainOriginX - 24 * texel) / section);
  const last = Math.floor((w - terrainOriginX + 24 * texel) / section);
  for (let i = first; i <= last; i++) {
    let x = terrainOriginX + i * section;
    for (const [j, span] of spans.entries()) {
      const end = x + span * scale;
      const y = ground(x);
      if (atlas) {
        drawBent(ctx, atlas, x, y, texel, w, h, j % 2);
        // Add an intermediate bent at a large unsupported summit. The samples
        // belong to this fixed bay, including while its ends are off camera.
        let summitX = x, rise = 0;
        const endY = ground(end);
        for (let sample = 2; sample <= 6; sample++) {
          const t = sample / 8;
          const sx = x + (end - x) * t;
          const aboveSpan = y + (endY - y) * t - ground(sx);
          if (aboveSpan > rise) { summitX = sx; rise = aboveSpan; }
        }
        if (rise > scale * 9) drawBent(ctx, atlas, summitX, ground(summitX), texel, w, h, 1);
      } else if (x >= -scale && x <= w + scale && y < h) {
        ctx.fillStyle = '#273144';
        ctx.fillRect(Math.round(x - scale * .65), y, Math.ceil(scale * 1.3), h - y);
      }
      x = end;
    }
  }
  if (atlas) {
    drawFascia(ctx, atlas, options);
    ctx.restore();
  }
}
