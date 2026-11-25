import type { EnvironmentOptions } from './art.ts';

export type AtmosphereParticle = {
  id: string;
  x: number;
  y: number;
  size: number;
  column: number;
  frame: number;
  opacity: number;
};

type Field = {
  spacingX: number;
  spacingY: number;
  drift: number;
  fall: number;
  parallax: number;
  column: number;
  opacity: number;
  size: number;
  lowerBand?: number;
};

const snowFields: readonly Field[] = [
  { spacingX: 19, spacingY: 17, drift: 1.2, fall: 1.4, parallax: .16, column: 0, opacity: .8, size: 2 },
  { spacingX: 26, spacingY: 21, drift: 2.1, fall: 3, parallax: .34, column: 1, opacity: .95, size: 2.5 },
];

// These are art-direction tuning values, in world units per active second.
// Each chapter streams the same authored cell atlas, with a different motion.
const fields: Readonly<Record<string, readonly Field[]>> = {
  alpine: snowFields,
  forest: [{ spacingX: 36, spacingY: 27, drift: .4, fall: -.12, parallax: .24, column: 5, opacity: .48, size: .8, lowerBand: .32 }],
  canyon: [{ spacingX: 34, spacingY: 23, drift: 4.5, fall: .15, parallax: .22, column: 3, opacity: .4, size: 1, lowerBand: .34 }],
  quarry: [{ spacingX: 37, spacingY: 24, drift: .8, fall: 1.2, parallax: .25, column: 3, opacity: .32, size: .85, lowerBand: .3 }],
  volcanic: [{ spacingX: 32, spacingY: 25, drift: .8, fall: -.8, parallax: .20, column: 4, opacity: .57, size: .9, lowerBand: .18 }],
  autumn: [{ spacingX: 38, spacingY: 26, drift: 1.8, fall: 1.3, parallax: .32, column: 2, opacity: .8, size: 1.25, lowerBand: .16 }],
  glacier: [{ spacingX: 24, spacingY: 19, drift: 5, fall: .5, parallax: .23, column: 0, opacity: .55, size: 1, lowerBand: .48 }],
  dawn: [{ spacingX: 42, spacingY: 28, drift: .5, fall: -.16, parallax: .16, column: 5, opacity: .4, size: .75, lowerBand: .30 }],
};

const flocks: Readonly<Record<string, { period: number; duration: number; column: number; count: number }>> = {
  forest: { period: 27, duration: 10, column: 6, count: 2 },
  canyon: { period: 31, duration: 13, column: 6, count: 1 },
  coast: { period: 20, duration: 12, column: 7, count: 3 },
  dawn: { period: 25, duration: 11, column: 6, count: 2 },
};

function noise(column: number, row: number, seed: number): number {
  let value = Math.imul(column, 374761393) ^ Math.imul(row, 668265263) ^ seed;
  value = Math.imul(value ^ (value >>> 13), 1274126177);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967296;
}

export function atmosphereParticles(theme: string, options: EnvironmentOptions,
  elapsedMs: number): AtmosphereParticle[] {
  const { w, h, scale, terrainOriginX, terrainOriginY, ground } = options;
  if (w <= 0 || h <= 0 || scale <= 0) return [];
  const particles: AtmosphereParticle[] = [];
  const seconds = elapsedMs / 1000;
  for (const [layer, field] of (fields[theme] ?? []).entries()) {
    const cellWidth = field.spacingX * scale;
    const cellHeight = field.spacingY * scale;
    const originX = terrainOriginX * field.parallax + seconds * field.drift * scale;
    const originY = terrainOriginY * field.parallax + seconds * field.fall * scale;
    const size = 16 * Math.max(.5, scale * .09) * field.size;
    const firstColumn = Math.floor((-originX - size) / cellWidth);
    const lastColumn = Math.ceil((w - originX) / cellWidth);
    const firstRow = Math.floor((-originY - size) / cellHeight);
    const lastRow = Math.ceil((h - originY) / cellHeight);
    for (let row = firstRow; row <= lastRow; row++) {
      for (let column = firstColumn; column <= lastColumn; column++) {
        const seed = noise(column, row, layer * 7351 + 31);
        const x = originX + (column + .1 + seed * .8) * cellWidth;
        const y = originY + (row + .1 + noise(column, row, layer * 4567 + 79) * .8) * cellHeight;
        if (x + size < 0 || x > w || y + size < 0 || y > h) continue;
        const clearance = ground(x + size / 2) - y - size;
        // Snow belongs to the air; the road and its next landing stay unobscured.
        if (clearance <= 4) continue;
        const bandFade = field.lowerBand === undefined ? 1
          : Math.max(0, Math.min(1, (y - h * field.lowerBand) / (5 * scale)));
        const gust = theme === 'canyon' || theme === 'quarry'
          ? .2 + .8 * Math.max(0, Math.sin(seconds * .4 + column * .7)) ** 2
          : theme === 'glacier' ? .12 + .88 * Math.max(0, Math.sin(seconds * .32 + .7)) ** 3
          : theme === 'autumn' ? Math.max(0, Math.sin(seconds * Math.PI / 9 + .4)) ** 2 : 1;
        const opacity = field.opacity * bandFade * gust * Math.min(1, (clearance - 4) / (3 * scale));
        if (opacity < .025) continue;
        particles.push({ id: `${layer}:${column}:${row}`, x, y, size,
          column: field.column, frame: (Math.floor(elapsedMs / 125) + Math.floor(seed * 8)) % 8, opacity });
      }
    }
  }
  const flock = flocks[theme];
  if (flock) {
    const cycle = (seconds + 2) % flock.period;
    if (cycle < flock.duration) {
      const progress = cycle / flock.duration;
      const size = Math.max(12, scale * 1.9);
      for (let bird = 0; bird < flock.count; bird++) {
        const x = -size * 5 + progress * (w + size * 10) - bird * size * 1.65;
        const y = h * .2 + bird * size * .45 + Math.sin(seconds * .35) * size * .3;
        if (x + size < 0 || x > w || y + size >= ground(x + size / 2) - 4) continue;
        particles.push({ id: `bird:${bird}`, x, y, size, column: flock.column,
          frame: (Math.floor(elapsedMs / 125) + bird * 2) % 8, opacity: theme === 'coast' ? .8 : .48 });
      }
    }
  }
  return particles;
}

export function drawEnvironmentLife(ctx: CanvasRenderingContext2D, image: HTMLImageElement,
  theme: string, options: EnvironmentOptions, elapsedMs: number): void {
  ctx.save();
  for (const particle of atmosphereParticles(theme, options, elapsedMs)) {
    ctx.globalAlpha = particle.opacity;
    ctx.drawImage(image, particle.column * 16, particle.frame * 16, 16, 16,
      Math.round(particle.x), Math.round(particle.y), particle.size, particle.size);
  }
  ctx.restore();
}
