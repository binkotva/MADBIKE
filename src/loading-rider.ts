import type { RigArt } from './art.ts';
import { drawRiderPreview, loadDecorativeCity, type DecorativeCity, type RiderPlacement } from './campaign-art.ts';

type PreviewOptions = {
  fullScene?: boolean;
  riderSlot?: HTMLCanvasElement;
  loadCity?: () => Promise<DecorativeCity | undefined>;
};

export class LoadingRider {
  private readonly canvas: HTMLCanvasElement;
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  private art: RigArt | undefined;
  private city: DecorativeCity | undefined;
  private readonly fullScene: boolean;
  private readonly riderSlot: HTMLCanvasElement | undefined;
  private placement: RiderPlacement | undefined;
  private request = 0;
  private previousTime: number | undefined;
  private lastDrawTime: number | undefined;
  private elapsed = 0;
  private stopped = false;
  private readonly visibility: ResizeObserver;

  constructor(canvas: HTMLCanvasElement, options: PreviewOptions = {}) {
    this.canvas = canvas;
    this.fullScene = options.fullScene ?? false;
    this.riderSlot = options.riderSlot;
    this.visibility = new ResizeObserver(this.refresh);
    this.visibility.observe(canvas);
    if (this.riderSlot) this.visibility.observe(this.riderSlot);
    document.addEventListener('visibilitychange', this.refresh);
    this.reducedMotion.addEventListener('change', this.refresh);
    void (options.loadCity ?? loadDecorativeCity)().then(city => {
      if (this.stopped) return;
      this.city = city;
      this.refresh();
    }).catch(() => { /* Decorative assets must not block the existing rider. */ });
  }

  start(art: RigArt): void {
    if (this.stopped) return;
    this.art = art;
    this.refresh();
  }

  stop(): void {
    this.stopped = true;
    this.visibility.disconnect();
    cancelAnimationFrame(this.request);
    document.removeEventListener('visibilitychange', this.refresh);
    this.reducedMotion.removeEventListener('change', this.refresh);
  }

  private refresh = (): void => {
    cancelAnimationFrame(this.request);
    this.previousTime = undefined;
    this.lastDrawTime = undefined;
    if (this.stopped || !this.art || document.hidden || this.canvas.getClientRects().length === 0) return;
    if (this.fullScene) {
      this.canvas.width = Math.max(1, Math.round(this.canvas.clientWidth));
      this.canvas.height = Math.max(1, Math.round(this.canvas.clientHeight));
    }
    if (this.riderSlot) {
      const scene = this.canvas.getBoundingClientRect();
      const slot = this.riderSlot.getBoundingClientRect();
      // Match the original object-fit: contain box without stretching the rig.
      const fit = Math.min(slot.width / this.riderSlot.width, slot.height / this.riderSlot.height);
      const width = this.riderSlot.width * fit;
      const height = this.riderSlot.height * fit;
      this.placement = { x: slot.x - scene.x + (slot.width - width) / 2,
        y: slot.y - scene.y + (slot.height - height) / 2, width, height };
    }
    drawRiderPreview(this.canvas, this.art, this.reducedMotion.matches ? 0 : this.elapsed, this.city, this.fullScene, this.placement);
    if (!this.reducedMotion.matches) this.request = requestAnimationFrame(this.draw);
  };

  private draw = (now: number): void => {
    if (this.stopped || !this.art || document.hidden || this.canvas.getClientRects().length === 0) return;
    if (this.previousTime !== undefined) this.elapsed += Math.min(Math.max(now - this.previousTime, 0), 50);
    this.previousTime = now;
    this.request = requestAnimationFrame(this.draw);
    // Keep wall-time motion while bounding decorative work on high-refresh displays.
    if (this.lastDrawTime !== undefined && now - this.lastDrawTime < 1000 / 30 - .1) return;
    this.lastDrawTime = now;
    drawRiderPreview(this.canvas, this.art, this.elapsed, this.city, this.fullScene, this.placement);
  };
}

/** Fill the existing window while keeping the illustration's layout and scale. */
export function startRiderScene(root: HTMLElement, slot: HTMLCanvasElement, art: RigArt): LoadingRider {
  const canvas = document.createElement('canvas');
  canvas.className = 'city-scene-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  root.classList.add('city-scene');
  slot.classList.add('city-rider-slot');
  root.append(canvas);
  const animation = new LoadingRider(canvas, { fullScene: true, riderSlot: slot });
  animation.start(art);
  return animation;
}
