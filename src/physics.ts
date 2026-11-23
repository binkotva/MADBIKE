import { GameLevel } from './vendor/GameLevel.ts';
import { GamePhysics } from './vendor/GamePhysics.ts';
import { LevelLoader } from './vendor/LevelLoader.ts';
import { FileStream } from './vendor/utils/FileStream.ts';
import type { Point, Track } from './tracks.ts';

export type Controls = Readonly<{ throttle: number; lean: number }>;
export type Body = Point & Readonly<{ angle: number }>;
export type Observation = Readonly<{ status: number; wheelContact: boolean }>;
export const NEUTRAL: Controls = { throttle: 0, lean: 0 };

export class Physics {
  readonly core: GamePhysics;
  readonly track: Track;

  constructor(archive: ArrayBuffer, track: Track) {
    this.track = track;
    const loader = new LevelLoader(new FileStream(track.sourceArchive ?? archive));
    if (!loader.levelNames[track.group]?.[track.index] || loader.levelNames[track.group][track.index] !== track.name) {
      throw new Error('Source track identity mismatch');
    }
    const level = new GameLevel();
    level.pointPositions = track.points.map(point => [Math.round(point.x * 32768), Math.round(point.y * 32768)]);
    level.pointsCount = level.pointPositions.length;
    level.startPosX = Math.round(track.spawn.x * 32768);
    level.startPosY = Math.round(track.spawn.y * 32768);
    level.finishPosX = Math.round(track.finishX * 32768);
    level.startFlagPoint = track.points.findIndex(point => point.x === track.startX);
    level.finishFlagPoint = track.points.findIndex(point => point.x === track.finishX);
    if (level.startFlagPoint < 1 || level.finishFlagPoint <= level.startFlagPoint) {
      throw new Error('Invalid course flags');
    }
    loader.prepareLevelGeometry(level);
    this.core = new GamePhysics(loader);
    this.core.setMode(1);
    // The original Play menu applies the starting 100 cc league after boot mode selects 175 cc.
    this.core.setMotoLeague(0);
    this.core.syncRenderStateFromSimulation();
  }

  step(input: Controls): Observation {
    this.core.setInputDirection(input.throttle, input.lean);
    const status = this.core.updatePhysics();
    this.core.syncRenderStateFromSimulation();
    return { status, wheelContact: this.core.wheelContactThisStep };
  }

  get bodies(): readonly Body[] {
    return this.core.bikeParts.map((part) => {
      const state = part.motoComponents[5];
      // The retained perspective collision path shifts the surface up by 2 units.
      // Translate every body equally for a rendered contour at its authored height.
      return { x: state.xF16 / 65536, y: state.yF16 / 65536 - 2, angle: state.angleF16 / 65536 };
    });
  }
}
