import type { Track } from './tracks.ts';
import { heightAt } from './tracks.ts';
import { locale } from './i18n.ts';

export type RouteProgressMode = 'distance' | 'minimap';

/** Route position, not elapsed time or an estimate of remaining riding time. */
export function routeFraction(track: Track, x: number): number {
  const start = track.startX ?? track.spawn.x;
  const length = track.finishX - start;
  return length > 0 ? Math.max(0, Math.min(1, (x - start) / length)) : 0;
}

/** Both candidates use the same live position and normalized course contour. */
export class RouteProgress {
  readonly element = document.createElement('div');
  private readonly fill: HTMLElement;
  private readonly value: HTMLElement;
  private readonly path: SVGPathElement;
  private readonly marker: SVGCircleElement;
  private track?: Track;
  private percent = -1;
  private lowestPoint = 0;
  private elevationRange = 1;
  private mode: RouteProgressMode = 'distance';

  constructor() {
    this.element.className = 'route-progress';
    this.element.dataset.mode = this.mode;
    this.element.innerHTML = `<div class="route-progress-label"><span class="route-caption"></span><span class="route-remaining">100%</span></div>
      <div class="route-progress-bar" aria-hidden="true"><i></i></div>
      <svg class="route-minimap" viewBox="0 0 320 48" aria-hidden="true"><path/><circle r="4"/></svg>`;
    this.fill = this.element.querySelector('i')!;
    this.value = this.element.querySelector<HTMLElement>('.route-remaining')!;
    this.path = this.element.querySelector('path')!;
    this.marker = this.element.querySelector('circle')!;
    this.element.hidden = true;
  }

  setMode(mode: RouteProgressMode): void {
    this.mode = mode;
    this.element.dataset.mode = mode;
  }

  setTrack(track: Track): void {
    if (track === this.track) return;
    this.track = track;
    this.element.querySelector('.route-caption')!.textContent = locale === 'ru' ? 'До финиша' : 'To finish';
    this.percent = -1;
    const start = track.startX ?? track.spawn.x;
    const points = [{ x: start, y: heightAt(track, start) },
      ...track.points.filter(point => point.x > start && point.x < track.finishX),
      { x: track.finishX, y: heightAt(track, track.finishX) }];
    this.lowestPoint = Math.min(...points.map(point => point.y));
    this.elevationRange = Math.max(1, Math.max(...points.map(point => point.y)) - this.lowestPoint);
    const d = points.map((point, index) => `${index ? 'L' : 'M'}${(8 + routeFraction(track, point.x) * 304).toFixed(1)},${(40 - (point.y - this.lowestPoint) / this.elevationRange * 32).toFixed(1)}`).join(' ');
    this.path.setAttribute('d', d);
  }

  update(x: number, visible: boolean): void {
    this.element.hidden = !visible;
    if (!visible || !this.track) return;
    const fraction = routeFraction(this.track, x);
    const percent = Math.ceil((1 - fraction) * 100);
    if (percent !== this.percent) {
      this.percent = percent;
      this.value.textContent = `${percent}%`;
      this.fill.style.width = `${percent}%`;
    }
    if (this.mode === 'minimap') {
      // The marker follows route elevation, not the rider's jump height.
      const start = this.track.startX ?? this.track.spawn.x;
      const routeX = start + fraction * (this.track.finishX - start);
      this.marker.setAttribute('cx', String(8 + fraction * 304));
      this.marker.setAttribute('cy', String(40 - (heightAt(this.track, routeX) - this.lowestPoint) / this.elevationRange * 32));
    }
  }
}
