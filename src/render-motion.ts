import type { Body } from './physics.ts';

export type MotionFrame = Readonly<{ bodies: readonly Body[]; pose: number }>;

// Presentation snapshots only: never feed interpolated coordinates back into physics.
export class RenderMotion {
  private previous: MotionFrame;
  private current: MotionFrame;
  private presented: MotionFrame;

  constructor(bodies: readonly Body[], pose: number) {
    this.current = { bodies, pose };
    this.previous = this.current;
    this.presented = this.current;
  }

  get frame(): MotionFrame { return this.presented; }

  capture(bodies: readonly Body[], pose: number): void {
    this.previous = this.current;
    this.current = { bodies, pose };
  }

  // The scheduler discards its remainder on suspension. Resume from the frozen image.
  rebase(): void {
    this.previous = this.presented;
  }

  sample(fraction: number): MotionFrame {
    const alpha = Math.max(0, Math.min(1, fraction));
    if (alpha === 1) {
      this.presented = this.current;
      return this.presented;
    }
    const bodies = this.current.bodies.map((body, index) => {
      const from = this.previous.bodies[index];
      const angleDelta = Math.atan2(Math.sin(body.angle - from.angle), Math.cos(body.angle - from.angle));
      return {
        x: from.x + (body.x - from.x) * alpha,
        y: from.y + (body.y - from.y) * alpha,
        angle: from.angle + angleDelta * alpha,
      };
    });
    this.presented = { bodies, pose: this.previous.pose + (this.current.pose - this.previous.pose) * alpha };
    return this.presented;
  }
}

// Joint keys exported from the saved, layered Aseprite document. These values
// only deform the original artwork; no visual state is returned to the solver.
export type RiderPose = { hipX: number; hipY: number; torso: number; head: number };
