import type { Point } from './tracks.ts';
import type { RiderPose } from './render-motion.ts';

export const bikeParts = ['rear-wheel', 'front-wheel', 'shock', 'swingarm', 'chassis', 'fork', 'handlebar'] as const;
export const riderParts = ['thigh', 'shin', 'torso', 'upper-arm', 'forearm', 'helmet'] as const;
export const rigParts = [...bikeParts, ...riderParts] as const;
export type RigArt = Readonly<Record<typeof rigParts[number], HTMLImageElement | HTMLCanvasElement>>;
export type Art = RigArt;
type Context = CanvasRenderingContext2D;
type Wheel = Point & { angle: number };
type RigOptions = {
  x: number;
  y: number;
  scale: number;
  angle: number;
  compression: number;
  wheels: { rear: Wheel; front: Wheel };
  rider: { pose: number; motion?: RiderPose };
};
export type EnvironmentOptions = {
  trackId?: number;
  w: number;
  h: number;
  scene: number;
  camera: number;
  scale: number;
  ground: (x: number) => number;
  contour: readonly Point[];
  /** World distance from the first track vertex to the clipped contour start. */
  contourDistance: number;
  terrainOriginX: number;
  terrainOriginY: number;
};

// Exact source-pixel anchors from pixel-v6/rig/anchors.json. Every part keeps
// its full 371×265 transparent canvas. Only wheels use the physical tire radius.
export const rigPixelSize = 7 / 197;
export const tireRadius = 1.75 + 19660 / 65536;
const origin = { x: 184.5, y: 195 };
const anchors = {
  swingarm: [[144, 190], [86, 195]],
  shock: [[129, 151], [143, 185]],
  fork: [[244, 122], [283, 195]],
  handlebar: [[244, 122], [242, 103]],
  torso: [[137, 122], [164, 79]],
  'upper-arm': [[164, 79], [190, 104]],
  forearm: [[190, 104], [242, 103]],
  thigh: [[137, 122], [181, 136]],
  shin: [[181, 136], [174, 190]],
} as const;

function segment(context: Context, art: RigArt, name: keyof typeof anchors, a: Point, b: Point): void {
  const [start, end] = anchors[name];
  const sourceLength = Math.hypot(end[0] - start[0], end[1] - start[1]);
  const scale = Math.hypot(b.x - a.x, b.y - a.y) / sourceLength;
  const angle = Math.atan2(b.y - a.y, b.x - a.x) - Math.atan2(end[1] - start[1], end[0] - start[0]);
  context.save();
  context.translate(a.x, a.y);
  context.rotate(angle);
  context.scale(scale, scale);
  context.drawImage(art[name], -start[0], -start[1]);
  context.restore();
}

function joint(a: Point, b: Point, firstLength: number, secondLength: number, side: number): Point {
  const distance = Math.max(.001, Math.hypot(b.x - a.x, b.y - a.y));
  const along = Math.min(firstLength, Math.max(-firstLength,
    (firstLength ** 2 - secondLength ** 2 + distance ** 2) / (2 * distance)));
  const across = Math.sqrt(Math.max(0, firstLength ** 2 - along ** 2)) * side;
  return {
    x: a.x + ((b.x - a.x) * along - (b.y - a.y) * across) / distance,
    y: a.y + ((b.y - a.y) * along + (b.x - a.x) * across) / distance,
  };
}

function wheel(context: Context, art: RigArt, name: 'rear-wheel' | 'front-wheel', target: Wheel): void {
  const centerX = name === 'rear-wheel' ? 86 : 283;
  const radius = name === 'rear-wheel' ? 53 : 54;
  const scale = tireRadius / (radius * rigPixelSize);
  context.save();
  context.translate(target.x, target.y);
  context.rotate(target.angle);
  context.scale(scale, scale);
  context.drawImage(art[name], -centerX, -195);
  context.restore();
}

export function drawRig(context: Context, art: RigArt, options: RigOptions): void {
  const { x, y, scale, angle, compression, wheels, rider } = options;
  const sourceWheel = (value: Wheel): Wheel => ({
    x: origin.x + value.x / rigPixelSize,
    y: origin.y + value.y / rigPixelSize,
    angle: value.angle,
  });
  const rear = sourceWheel(wheels.rear);
  const front = sourceWheel(wheels.front);
  const lean = Math.max(-1, Math.min(1, rider.pose));
  const bend = Math.max(0, Math.min(1, compression / .32));
  const hip = { x: rider.motion?.hipX ?? 137, y: (rider.motion?.hipY ?? 122) + bend * 3 };
  const neutralTorsoAngle = Math.atan2(-43, 27);
  const torsoAngle = neutralTorsoAngle + (rider.motion?.torso ?? 0) + lean * .12 + bend * .06;
  const shoulder = {
    x: hip.x + Math.cos(torsoAngle) * Math.hypot(27, 43),
    y: hip.y + Math.sin(torsoAngle) * Math.hypot(27, 43),
  };
  const grip = { x: 242, y: 103 };
  const peg = { x: 174, y: 190 };
  const knee = joint(hip, peg, Math.hypot(44, 14), Math.hypot(-7, 54), -1);
  const elbow = joint(shoulder, grip, Math.hypot(26, 25), Math.hypot(52, -1), 1);
  const rotation = torsoAngle - neutralTorsoAngle;
  const neck = {
    x: hip.x + 29 * Math.cos(rotation) + 52 * Math.sin(rotation),
    y: hip.y + 29 * Math.sin(rotation) - 52 * Math.cos(rotation),
  };

  context.save();
  context.imageSmoothingEnabled = false;
  context.translate(x, y);
  context.rotate(angle);
  context.scale(scale * rigPixelSize, scale * rigPixelSize);
  context.translate(-origin.x, -origin.y);
  wheel(context, art, 'rear-wheel', rear);
  wheel(context, art, 'front-wheel', front);
  // The lower shock mount follows the actual swingarm, including rebound.
  const swingAngle = Math.atan2(rear.y - 190, rear.x - 144) - Math.atan2(5, -58);
  const swingScale = Math.hypot(rear.x - 144, rear.y - 190) / Math.hypot(-58, 5);
  const shockMount = {
    x: 144 + (-Math.cos(swingAngle) + 5 * Math.sin(swingAngle)) * swingScale,
    y: 190 + (-Math.sin(swingAngle) - 5 * Math.cos(swingAngle)) * swingScale,
  };
  segment(context, art, 'shock', { x: 129, y: 151 }, shockMount);
  segment(context, art, 'swingarm', { x: 144, y: 190 }, rear);
  context.drawImage(art.chassis, 0, 0);
  segment(context, art, 'fork', { x: 244, y: 122 }, front);
  segment(context, art, 'handlebar', { x: 244, y: 122 }, grip);
  segment(context, art, 'thigh', hip, knee);
  segment(context, art, 'shin', knee, peg);
  segment(context, art, 'torso', hip, shoulder);
  segment(context, art, 'upper-arm', shoulder, elbow);
  segment(context, art, 'forearm', elbow, grip);
  context.translate(neck.x, neck.y);
  context.rotate((rider.motion?.head ?? 0) + lean * .08 - angle * .2);
  context.drawImage(art.helmet, -166, -70);
  context.restore();
}
