import { drawRig, tireRadius, type Art } from './art.ts';
import { drawLocation, type CampaignArt } from './campaign-art.ts';
import { terrainContourMargin } from './pixel-environment.ts';
import { drawContact, drawFinish, drawCrash, contactDurationMs, impactDurationMs, type Impact } from './pixel-effects.ts';
import type { Body } from './physics.ts';
import riderKeys from './scenery/rider-motion.json' with { type: 'json' };
import type { RiderPose } from './render-motion.ts';
import { heightAt, type Point, type Track } from './tracks.ts';

export type HudBounds = { left: number; right: number; top: number; bottom: number };

type Particle = Point & { born: number; wheel: number; direction: number; size: number; slope: number };

// The point directly below the axle can be far from the tire on a steep bank.
function tireContact(track: Track, wheel: Point): Point & { slope: number } {
  const { points } = track;
  let closest = { x: wheel.x, y: heightAt(track, wheel.x), slope: 0 };
  let distance = wheel.x < points[0].x || wheel.x > points[points.length - 1].x
    ? (wheel.y - closest.y) ** 2 : Infinity;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    if (b.x < wheel.x - tireRadius) continue;
    if (a.x > wheel.x + tireRadius) break;
    const dx = b.x - a.x, dy = b.y - a.y;
    const lengthSquared = dx * dx + dy * dy;
    if (!lengthSquared) continue;
    const along = Math.max(0, Math.min(1, ((wheel.x - a.x) * dx + (wheel.y - a.y) * dy) / lengthSquared));
    const x = a.x + along * dx, y = a.y + along * dy;
    const gap = (wheel.x - x) ** 2 + (wheel.y - y) ** 2;
    if (gap < distance) {
      closest = { x, y, slope: -Math.atan2(dy, dx) };
      distance = gap;
    }
  }
  return closest;
}

// Cache the texture coordinate at every native vertex once per course.
const courseDistances = new WeakMap<readonly Point[], Float64Array>();

function distanceAtContourStart(points: readonly Point[], next: number, x: number, y: number): number {
  let lengths = courseDistances.get(points);
  if (!lengths) {
    lengths = new Float64Array(points.length);
    for (let i = 1; i < points.length; i++) {
      lengths[i] = lengths[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    }
    courseDistances.set(points, lengths);
  }
  if (next === 0) return x - points[0].x;
  const previous = points[next - 1];
  return lengths[next - 1] + Math.hypot(x - previous.x, y - previous.y);
}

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
  private impact?: Impact;
  private riderPose: RiderPose = { ...riderKeys.neutral };
  private riderTravel = 0;
  private riderDrive = 0;
  private lastLanding = -Infinity;
  private riderGrounded = true;
  private riderCrashed = false;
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
    this.riderPose = { ...riderKeys.neutral };
    this.riderTravel = 0;
    this.riderDrive = 0;
    this.lastLanding = -Infinity;
    this.riderGrounded = true;
    this.riderCrashed = false;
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
    this.particles = this.particles.filter(particle => this.time - particle.born < contactDurationMs);
  }

  observe(bodies: readonly Body[], contactMask: number, track: Track, crashed = false): void {
    const previous = this.previousBodies;
    this.previousBodies = bodies;
    if (this.reducedMotion.matches) return;
    const center = bodies[0];
    this.riderCrashed = crashed;
    this.riderGrounded = !!(contactMask & 6);
    if (previous) {
      const travel = center.x - previous[0].x;
      const acceleration = Math.max(-1, Math.min(1, (travel - this.riderTravel) * 160));
      this.riderDrive += (acceleration - this.riderDrive) * .14;
      this.riderTravel = travel;
    }
    if (crashed) {
      if (!this.crashAnimating) {
        this.impact = { x: center.x, y: center.y, born: this.time, crash: true };
      }
      this.airSteps = 0;
      return;
    }
    if (!previous) return;
    if (contactMask & 6) {
      if (this.airSteps >= 5) this.lastLanding = this.time;
      // Ignore solver contact chatter. Only sustained flight with a measurable drop produces a landing burst.
      const drop = this.apexY - center.y;
      if (this.airSteps >= 8 && drop > .55) {
        const wheel = bodies[(contactMask & 2) ? 1 : 2];
        this.impact = { ...tireContact(track, wheel), born: this.time,
          strength: Math.min(1, .35 + drop / 8), crash: false };
      }
      this.airSteps = 0;
    } else {
      this.apexY = this.airSteps ? Math.max(this.apexY, center.y) : previous[0].y;
      this.airSteps++;
    }
    for (const wheel of [1, 2]) {
      if (!(contactMask & (1 << wheel))) continue;
      const dx = bodies[wheel].x - previous[wheel].x;
      const spin = bodies[wheel].angle - previous[wheel].angle;
      // Coasting throws a little surface material. A spinning drive wheel can spray in place.
      const driven = wheel === 2;
      const slip = driven ? Math.abs(spin) * tireRadius : 0;
      const speed = Math.max(Math.abs(dx), slip);
      if (speed < .035) continue;
      const energy = Math.min(1, speed / .48);
      const interval = driven ? 190 - 85 * energy : 300 - 105 * energy;
      if (this.time - this.lastEmission[wheel] < interval) continue;
      const direction = Math.abs(dx) >= .025 ? Math.sign(dx) : -Math.sign(spin);
      this.particles.push({ ...tireContact(track, bodies[wheel]), born: this.time, wheel, direction,
        size: driven ? .75 + .55 * energy : .52 + .35 * energy });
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
    const openingTrail = track.id === 1;
    this.anchorY = this.height * (.60 + .02 * landscape);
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
    const worldX = (x: number) => bodies[0].x + (x - this.anchorX) / this.scale;
    // A corner outside the viewport can still paint a tilted ledge inside it.
    const margin = environment.groundMaterial ? Math.ceil(terrainContourMargin * this.scale) : 0;
    const leftPixel = -2 - margin, rightPixel = this.width + 4 + margin;
    const left = worldX(leftPixel);
    const right = worldX(rightPixel);
    let lo = 0, hi = track.points.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (track.points[mid].x <= left) lo = mid + 1;
      else hi = mid;
    }
    const localGround = heightAt(track, bodies[0].x);
    // Reserve landing room near the bike. On the opening trail the distant valley
    // can sit closer to the bottom edge until the rider approaches it.
    const ahead = worldX(this.width);
    const marginSlope = openingTrail ? this.height * .06 / (ahead - bodies[0].x) : 0;
    const landingRoom = (x: number, ground: number) => this.height * .90 - this.anchorY
      - (localGround - ground) * this.scale + (x - bodies[0].x) * marginSlope;
    let landingMargin = Math.min(landingRoom(bodies[0].x, localGround), landingRoom(ahead, heightAt(track, ahead)));
    for (let i = lo; i < track.points.length && track.points[i].x < ahead; i++) {
      const point = track.points[i];
      if (point.x >= bodies[0].x) landingMargin = Math.min(landingMargin, landingRoom(point.x, point.y));
    }
    // Restore the original 74–76% opening composition wherever the downhill remains visible.
    const lowerRoad = Math.max(0, Math.min(this.height * .14, landingMargin));
    const targetY = Math.max(localGround + lowerRoad / this.scale, airborneFloor);
    const blend = 1 - Math.exp(-this.frameDelta / 120);
    const followedY = this.cameraReady ? this.camera.y + (targetY - this.camera.y) * blend : targetY;
    this.camera = { x: bodies[0].x, y: Math.max(followedY, airborneFloor) };
    this.cameraReady = true;
    const origin = this.screen({ x: 0, y: 0 });
    const ground = (x: number) => origin.y - heightAt(track, worldX(x)) * this.scale;
    const contour = [{ x: leftPixel, y: ground(leftPixel) }];
    for (let i = lo; i < track.points.length && track.points[i].x < right; i++) {
      contour.push(this.screen(track.points[i]));
    }
    contour.push({ x: rightPixel, y: ground(rightPixel) });
    drawLocation(this.ctx, this.art, environment, { w: this.width, h: this.height, scene: location, trackId: track.id,
      camera: this.camera.x, ground, contour, scale: this.scale,
      contourDistance: distanceAtContourStart(track.points, lo, left, heightAt(track, left)),
      terrainOriginX: origin.x, terrainOriginY: origin.y }, this.time);
    const finish = this.screen({ x: track.finishX, y: heightAt(track, track.finishX) });
    drawFinish(this.ctx, this.campaign.effects.finish[scene], finish.x, finish.y, this.scale, this.time);
    for (const particle of this.particles) {
      const position = this.screen(particle);
      drawContact(this.ctx, this.campaign.effects.contact, location, position.x, position.y,
        this.scale * particle.size, this.time - particle.born, particle.direction, particle.slope);
    }
    if (this.impact && !this.impact.crash) {
      const position = this.screen(this.impact);
      const age = (this.time - this.impact.born) * contactDurationMs / impactDurationMs;
      const size = this.scale * (.95 + this.impact.strength * .75);
      for (const direction of [-1, 1]) {
        drawContact(this.ctx, this.campaign.effects.contact, location, position.x, position.y,
          size, age, direction, this.impact.slope);
      }
    }
    this.motorcycle(bodies, pose);
    if (this.impact?.crash) {
      const position = this.screen(this.impact);
      drawCrash(this.ctx, this.impact.born, position.x, position.y, this.scale, this.time);
    }
  }

  private resize(): void {
    if (this.width !== this.canvas.clientWidth || this.height !== this.canvas.clientHeight) {
      this.cameraReady = false;
    }
    this.width = this.canvas.clientWidth;
    this.height = this.canvas.clientHeight;
    // Keep CSS coordinates intact while bounding backing-store cost on 4K and dense tablets.
    const pixelBudget = 1600 * 900;
    const density = Math.min(window.devicePixelRatio || 1, 2,
      Math.sqrt(pixelBudget / Math.max(1, this.width * this.height)));
    // On large displays use whole-number enlargement (e.g. 720p at 3x on a 4K monitor).
    const dpr = density <= .5 ? 1 / Math.ceil(1 / density) : density;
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

  private poseForRide(angle: number): RiderPose {
    if (this.reducedMotion.matches) return riderKeys.neutral;
    const landingAge = this.time - this.lastLanding;
    let target: RiderPose;
    let duration: number;
    if (this.riderCrashed) {
      target = riderKeys.crash; duration = riderKeys.crash.duration;
    } else if (!this.riderGrounded && this.airSteps > 3) {
      const key = this.airSteps < 14 ? riderKeys.release : riderKeys.flight;
      target = key; duration = key.duration;
    } else if (landingAge < riderKeys.landing.duration) {
      target = riderKeys.landing; duration = 45;
    } else if (landingAge < riderKeys.landing.duration + riderKeys.recovery.duration) {
      target = riderKeys.recovery; duration = 75;
    } else {
      const slope = angle < 0 ? riderKeys.climb : riderKeys.descent;
      const slopeWeight = Math.min(1, Math.abs(angle) / .65);
      const drive = this.riderDrive < -.04 ? riderKeys.brake : riderKeys.drive;
      const driveWeight = Math.min(.65, Math.abs(this.riderTravel) * 1.8 + Math.abs(this.riderDrive) * .5);
      target = { ...riderKeys.neutral };
      for (const key of ['hipX', 'hipY', 'torso', 'head'] as const) {
        target[key] += (slope[key] - riderKeys.neutral[key]) * slopeWeight
          + (drive[key] - riderKeys.neutral[key]) * driveWeight;
      }
      duration = 120;
    }
    const blend = 1 - Math.exp(-this.frameDelta / duration);
    for (const key of ['hipX', 'hipY', 'torso', 'head'] as const) {
      this.riderPose[key] += (target[key] - this.riderPose[key]) * blend;
    }
    return this.riderPose;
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
      rider: { pose, motion: this.poseForRide(angle) } });
  }
}
