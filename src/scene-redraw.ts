/** Retain a stationary canvas while preserving its final frame and invalidations. */
export class SceneRedraw {
  private dirty = true;
  private wasActive = false;

  invalidate(): void {
    this.dirty = true;
  }

  shouldDraw(active: boolean, hidden: boolean): boolean {
    if (hidden) {
      this.dirty = true;
      return false;
    }
    const draw = this.dirty || active || this.wasActive;
    this.dirty = false;
    this.wasActive = active;
    return draw;
  }
}
