import { drawMovingSky } from './sky-motion.ts';
import type { EnvironmentOptions } from './art.ts';

// Keep the headland, horizon and sun in one continuous view. The nearby shore
// has its own faster parallax, while the distant painting pans within its edges.
export function drawCoastPanorama(ctx: CanvasRenderingContext2D, image: HTMLImageElement,
  { w, h, camera, scale }: EnvironmentOptions, sky?: HTMLCanvasElement): void {
  const zoom = Math.max(w / image.width, h / image.height) * 1.12;
  const width = Math.ceil(image.width * zoom);
  const height = Math.ceil(image.height * zoom);
  const margin = (width - w) / 2;
  const pan = margin * Math.tanh(camera * scale * .08 / margin);
  const x = -Math.round(margin + pan), y = -Math.round((height - h) * .38);
  ctx.drawImage(image, x, y, width, height);
  drawMovingSky(ctx, sky, x, y, width, height / image.height);
}
