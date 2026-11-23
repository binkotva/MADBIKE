import { drawRig, type Art } from './art.ts';
import { drawLocation, type CampaignArt } from './campaign-art.ts';
import { drawAirStreaks, drawContact, drawFinish, drawImpact, dustDurationMs, impactDurationMs, type Impact } from './pixel-effects.ts';
import type { Body } from './physics.ts';
import { heightAt, type Point, type Track } from './tracks.ts';

export type HudBounds = { left: number; right: number; top: number; bottom: number };

type Particle = Point & { born: number; wheel: number; direction: number };

export class Renderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private art: Art;
  private readonly campaign: CampaignArt;
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  private width = 1;
  private height = 1;
  private scale = 1;
  private camera: Point = { x: 0, y: 0 };
  private cameraReady = false;
  private frameDelta = 0;
  private anchorX = 0;
  private anchorY = 0;
  private time = 0;
  private particles: Particle[] = [];
  private lastEmission = [-Infinity, -Infinity, -Infinity];
  private airSteps = 0;
  private apexY = 0;
  private airVelocity = { x: 0, y: 0 };
  private impact?: Impact;
  private previousBodies: readonly Body[] | undefined;

  constructor(canvas: HTMLCanvasElement, art: Art, campaign: CampaignArt) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is unavailable');
    this.ctx = ctx;
    this.art = art;
    this.campaign = campaign;
  }

  setArt(art: Art): void {
    this.art = art;
  }

  reset(): void {
    this.time = 0;
    this.particles = [];
    this.lastEmission.fill(-Infinity);
    this.previousBodies = undefined;
    this.airSteps = 0;
    this.impact = undefined;
    this.cameraReady = false;
  }

  get crashAnimating(): boolean {
    return this.impact?.crash === true && !this.reducedMotion.matches;
  }

  advance(delta: number, active: boolean): void {
    this.frameDelta = active ? Math.min(delta, 90) : 0;
    if (this.reducedMotion.matches) {
      this.particles = [];
      this.impact = undefined;
      this.airSteps = 0;
      return;
    }
    if (!active) return;
    this.time += Math.min(delta, 90);
    if (this.impact && this.time - this.impact.born >= impactDurationMs) this.impact = undefined;
    this.particles = this.particles.filter(particle => this.time - particle.born < dustDurationMs);
  }

  observe(bodies: readonly Body[], contactMask: number, track: Track, crashed = false): void {
    const previous = this.previousBodies;
    this.previousBodies = bodies;
    if (this.reducedMotion.matches) return;
    const center = bodies[0];
    if (crashed) {
      if (!this.crashAnimating) {
        this.impact = { x: center.x, y: center.y, born: this.time, strength: 1, crash: true };
      }
      this.airSteps = 0;
      return;
    }
    if (!previous) return;
    if (contactMask & 6) {
      // Ignore solver contact chatter. Only a sustained flight and measurable fall throw gravel.
      const drop = this.apexY - center.y;
      if (this.airSteps >= 8 && drop > .55) {
        const wheel = bodies[(contactMask & 2) ? 1 : 2];
        this.impact = { x: wheel.x, y: heightAt(track, wheel.x), born: this.time,
          strength: Math.min(1, .35 + drop / 8), crash: false };
      }
      this.airSteps = 0;
    } else {
      this.apexY = this.airSteps ? Math.max(this.apexY, center.y) : previous[0].y;
      this.airSteps++;
      this.airVelocity.x = center.x - previous[0].x;
      this.airVelocity.y = center.y - previous[0].y;
    }
    for (const wheel of [1, 2]) {
      if (!(contactMask & (1 << wheel)) || this.time - this.lastEmission[wheel] < 44) continue;
      const dx = bodies[wheel].x - previous[wheel].x;
      const spin = bodies[wheel].angle - previous[wheel].angle;
      if (Math.abs(dx) < 0.015 && Math.abs(spin) < 0.025) continue;
      if (this.particles.filter(particle => particle.wheel === wheel).length >= 12) continue;
      this.particles.push({ x: bodies[wheel].x, y: heightAt(track, bodies[wheel].x),
        born: this.time, wheel, direction: Math.sign(dx) || 1 });
      this.lastEmission[wheel] = this.time;
    }
  }

  draw(track: Track, bodies: readonly Body[], pose: number, hud: readonly HudBounds[] = []): void {
    this.resize();
    const location = Math.floor((track.id - 1) / 10);
    const environment = this.campaign.environments[location];
    if (!environment) return;
    const scene = [0, 1, 2, 0, 1, 1, 0, 1, 2, 2][location];
    // Blend portrait and landscape framing continuously through rotation/resizing.
    const landscape = Math.max(0, Math.min(1, (this.width / this.height - .75) / 1.03));
    this.scale = Math.min(this.width / (56 + 56 * landscape), this.height / 58);
    // Preserve room behind the bike for reversing while exposing more of the route ahead.
    this.anchorX = this.width * .26;
    this.anchorY = this.height * (.74 + .02 * landscape);
    let safeTop = Math.min(160, this.height * .32);
    const riderRadius = 7 * this.scale;
    for (const bounds of hud) {
      const overlapsRider = bounds.right > this.anchorX - riderRadius
        && bounds.left < this.anchorX + riderRadius;
      if (overlapsRider && bounds.bottom > bounds.top) {
        safeTop = Math.max(safeTop, bounds.bottom + 12);
      }
    }
    // Native tracks can spawn or launch the rider far above the local surface.
    // Smooth terrain transitions without delaying the rider's required headroom.
    const airborneFloor = bodies[0].y + 7 - (this.anchorY - safeTop) / this.scale;
    const targetY = Math.max(heightAt(track, bodies[0].x), airborneFloor);
    const blend = 1 - Math.exp(-this.frameDelta / 120);
    const followedY = this.cameraReady ? this.camera.y + (targetY - this.camera.y) * blend : targetY;
    this.camera = { x: bodies[0].x, y: Math.max(followedY, airborneFloor) };
    this.cameraReady = true;
    const origin = this.screen({ x: 0, y: 0 });
    const ground = (x: number) => this.screen({
      x: this.camera.x + (x - this.anchorX) / this.scale,
      y: heightAt(track, this.camera.x + (x - this.anchorX) / this.scale),
    }).y;
    // Include viewport endpoints so the visual surface continues beyond authored bounds.
    const contour = [{ x: -2, y: ground(-2) },
      ...track.points.map(point => this.screen(point)).filter(point => point.x > -2 && point.x < this.width + 4),
      { x: this.width + 4, y: ground(this.width + 4) }];
    drawLocation(this.ctx, this.art, environment, { w: this.width, h: this.height, scene: location,
      camera: this.camera.x, ground, contour, scale: this.scale,
      terrainOriginX: origin.x, terrainOriginY: origin.y });
    const finish = this.screen({ x: track.finishX, y: heightAt(track, track.finishX) });
    drawFinish(this.ctx, this.campaign.effects.finish[scene], finish.x, finish.y, this.scale, this.time);
    for (const particle of this.particles) {
      const position = this.screen(particle);
      drawContact(this.ctx, this.campaign.effects.dust[scene], position.x, position.y,
        this.scale, this.time - particle.born, particle.direction);
    }
    if (this.airSteps >= 8 && !this.reducedMotion.matches) {
      const center = this.screen(bodies[0]);
      drawAirStreaks(this.ctx, center.x, center.y, this.scale, this.airVelocity.x, this.airVelocity.y, this.time);
    }
    this.motorcycle(bodies, pose);
    if (this.impact && !this.reducedMotion.matches) {
      const position = this.screen(this.impact);
      if (!this.impact.crash) {
        const age = this.time - this.impact.born;
        const size = this.scale * (1.1 + this.impact.strength);
        for (const direction of [-1, 1]) {
          drawContact(this.ctx, this.campaign.effects.dust[scene], position.x, position.y, size, age, direction);
        }
      }
      drawImpact(this.ctx, this.impact, position.x, position.y, this.scale, this.time);
    }
  }

  private resize(): void {
    if (this.width !== this.canvas.clientWidth || this.height !== this.canvas.clientHeight) {
      this.cameraReady = false;
    }
    this.width = this.canvas.clientWidth;
    this.height = this.canvas.clientHeight;
    // Keep CSS coordinates intact while bounding backing-store cost on 4K and dense tablets.
    const pixelBudget = 2560 * 1440;
    const dpr = Math.min(window.devicePixelRatio || 1, 2,
      Math.sqrt(pixelBudget / Math.max(1, this.width * this.height)));
    const width = Math.round(this.width * dpr);
    const height = Math.round(this.height * dpr);
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private screen(point: Point): Point {
    return { x: this.anchorX + (point.x - this.camera.x) * this.scale,
      y: this.anchorY - (point.y - this.camera.y) * this.scale };
  }

  private motorcycle(bodies: readonly Body[], pose: number): void {
    const center = this.screen(bodies[0]);
    const front = this.screen(bodies[1]);
    const rear = this.screen(bodies[2]);
    const angle = Math.atan2(front.y - rear.y, front.x - rear.x);
    const cosine = Math.cos(angle);
    const sine = Math.sin(angle);
    // Inverse chassis rotation converts actual solver coordinates into authored local space.
    const local = (point: Point): Point => {
      const screen = this.screen(point);
      const dx = (screen.x - center.x) / this.scale;
      const dy = (screen.y - center.y) / this.scale;
      return { x: dx * cosine + dy * sine, y: -dx * sine + dy * cosine };
    };
    const rearLocal = local(bodies[2]);
    const frontLocal = local(bodies[1]);
    drawRig(this.ctx, this.art, { ...center, scale: this.scale, angle,
      compression: -(rearLocal.y + frontLocal.y) * .5,
      wheels: { rear: { ...rearLocal, angle: -bodies[2].angle - angle },
        front: { ...frontLocal, angle: -bodies[1].angle - angle } },
      rider: { pose } });
  }
}
