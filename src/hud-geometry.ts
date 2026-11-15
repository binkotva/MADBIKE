import type { HudBounds } from './renderer.ts';

type MeasuredElement = { getBoundingClientRect(): HudBounds };

/** Canvas-local HUD rectangles, refreshed only after layout inputs change. */
export class HudGeometry {
  private readonly canvas: MeasuredElement;
  private readonly obstacles: readonly MeasuredElement[];
  private bounds: readonly HudBounds[] = [];
  private dirty = true;

  constructor(canvas: MeasuredElement, obstacles: readonly MeasuredElement[]) {
    this.canvas = canvas;
    this.obstacles = obstacles;
  }

  invalidate(): void {
    this.dirty = true;
  }

  read(): readonly HudBounds[] {
    if (!this.dirty) return this.bounds;
    const origin = this.canvas.getBoundingClientRect();
    this.bounds = this.obstacles.map(node => {
      const bounds = node.getBoundingClientRect();
      return {
        left: bounds.left - origin.left,
        right: bounds.right - origin.left,
        top: bounds.top - origin.top,
        bottom: bounds.bottom - origin.top,
      };
    });
    this.dirty = false;
    return this.bounds;
  }
}
