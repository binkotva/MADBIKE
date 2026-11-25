import type { EnvironmentOptions } from './art.ts';
import { drawMovingSky } from './sky-motion.ts';

type Plane = 'background' | 'near';

// Each depth plane has one continuous painting. Easing within its overscan
// reserves movement for long courses without ever exposing the painting's edges.
export function chapterPanoramaFrame(image: HTMLImageElement,
  { w, h, camera, scale }: EnvironmentOptions, plane: Plane) {
  const near = plane === 'near';
  const zoom = Math.max(w / image.width, h / image.height) * (near ? 1.22 : 1.12);
  const width = Math.ceil(image.width * zoom);
  const height = Math.ceil(image.height * zoom);
  const margin = (width - w) / 2;
  const travel = camera * scale * (near ? .46 : .08);
  const pan = travel / (1 + Math.abs(travel) / margin);
  const x = -Math.round(margin + pan);
  const y = Math.round((near ? h * .14 : 0) - (height - h) * .38);
  return { x, y, width, height };
}

export function drawChapterPanorama(ctx: CanvasRenderingContext2D, image: HTMLImageElement,
  options: EnvironmentOptions, plane: Plane, sky?: HTMLCanvasElement): void {
  const { x, y, width, height } = chapterPanoramaFrame(image, options, plane);
  ctx.drawImage(image, x, y, width, height);
  drawMovingSky(ctx, sky, x, y, width, height / image.height);
}
