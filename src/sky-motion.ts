// The matte travels with the panorama. Its red channel is cloud travel, in
// native pixels; green is the smaller orbit of the painted sun or moon.
export type SkyMotion = {
  frame(elapsedMs: number): HTMLCanvasElement;
};

function nativeCanvas(width: number, height: number, readback = false) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: readback })!;
  return { canvas, context };
}

// The original pixels are sampled from the same row. The artist-authored matte
// eases to zero at ridges, rooftops and the shore and bounds horizontal travel.
export function advectSkyRow(source: Uint32Array, output: Uint32Array, matte: Uint8ClampedArray,
  start: number, width: number, wind: number, orbit: number): void {
  for (let i = start; i < start + width; i++) {
    const red = matte[i * 4], green = matte[i * 4 + 1];
    if (!(red || green)) continue;
    const sample = i - (red * wind + green * orbit);
    const left = Math.floor(sample);
    const fraction = Math.round((sample - left) * 256);
    const a = source[left], b = source[Math.min(left + 1, start + width - 1)];
    if (a === b || fraction === 0) {
      output[i] = a;
      continue;
    }
    // Temporal interpolation within a source pixel keeps slow motion smooth.
    // The completed native raster is scaled nearest-neighbour with the terrain.
    const inv = 256 - fraction;
    const rb = (((a & 0xff00ff) * inv + (b & 0xff00ff) * fraction) >>> 8) & 0xff00ff;
    const g = (((a & 0xff00) * inv + (b & 0xff00) * fraction) >>> 8) & 0xff00;
    output[i] = (a & 0xff000000) | rb | g;
  }
}

export function createSkyMotion(background: HTMLImageElement, mask: HTMLImageElement): SkyMotion {
  const { width, height } = mask;
  const scratch = nativeCanvas(width, height, true);
  scratch.context.drawImage(mask, 0, 0);
  const matte = scratch.context.getImageData(0, 0, width, height).data;
  scratch.context.drawImage(background, 0, 0);
  const original = scratch.context.getImageData(0, 0, width, height);
  const source = new Uint32Array(original.data.buffer);
  const plate = nativeCanvas(width, height);
  const pixels = plate.context.createImageData(width, height);
  pixels.data.set(original.data);
  const output = new Uint32Array(pixels.data.buffer);
  let previousTick = -1;
  return {
    frame(elapsedMs) {
      const tick = Math.floor(elapsedMs * .024);
      if (tick === previousTick) return plate.canvas;
      previousTick = tick;
      const seconds = tick / 24;
      const orbit = Math.sin(seconds / 53);
      const highWind = Math.sin(seconds / 13);
      const lowWind = Math.sin(seconds / 21) * .69;
      for (let y = 0; y < height; y++) {
        // Higher banks catch stronger wind. Smooth bounded displacement preserves
        // the composition even in the non-repeating coastal panorama.
        const layer = y / height;
        const wind = highWind + (lowWind - highWind) * layer;
        advectSkyRow(source, output, matte, y * width, width, wind, orbit);
      }
      plate.context.putImageData(pixels, 0, 0);
      return plate.canvas;
    },
  };
}

export function drawMovingSky(ctx: CanvasRenderingContext2D, sky: HTMLCanvasElement | undefined,
  x: number, y: number, width: number, pixelHeight: number): void {
  if (sky) ctx.drawImage(sky, x, y, width, sky.height * pixelHeight);
}
