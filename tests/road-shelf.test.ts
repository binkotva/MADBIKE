import test from 'node:test';
import assert from 'node:assert/strict';
import { drawRoadShelf } from '../src/road-shelf.ts';
import type { EnvironmentOptions } from '../src/art.ts';

function frame(offset: number, steepness = 0, bridge = false) {
  const rock = { width: 768, height: 320 } as HTMLImageElement;
  const ledge = { width: 768, height: 128 } as HTMLImageElement;
  const calls: { source: HTMLImageElement; rect: number[] }[] = [];
  const fills: { originX: number; originY: number; bottom: number }[] = [];
  let world = { x: 0, y: 0, scale: 1 };
  const context = { globalAlpha: 1, save() {}, restore() {}, beginPath() {}, moveTo() {},
    lineTo() {}, closePath() {}, clip() {},
    createPattern(image: HTMLImageElement, repeat: string) {
      assert.equal(image, rock);
      assert.equal(repeat, 'repeat');
      return {};
    },
    transform(a: number, _b: number, _c: number, _d: number, x: number, y: number) {
      world = { x, y, scale: a };
    },
    fillRect(_x: number, y: number, _width: number, height: number) {
      fills.push({ originX: world.x, originY: world.y, bottom: world.y + (y + height) * world.scale });
    },
    drawImage(source: HTMLImageElement, ...rect: number[]) { calls.push({ source, rect }); } };
  const options: EnvironmentOptions = { w: 390, h: 844, camera: offset, trackId: 21, scene: 2, scale: 7,
    terrainOriginX: -offset, terrainOriginY: 300, ground: x => 300 + x * steepness,
    contour: [{ x: -2, y: 300 - 2 * steepness }, { x: 394, y: 300 + 394 * steepness }],
    contourDistance: 0 };
  drawRoadShelf(context as unknown as CanvasRenderingContext2D, { body: bridge ? undefined : rock, ledge }, options);
  return { rock: fills,
    ledge: calls.filter(c => c.source === ledge).map(c => c.rect) };
}

test('riding shelf exposes its complete painted face and registers contact row twelve on the route', () => {
  const view = frame(0);
  assert.ok(view.ledge.length && view.rock.length);
  for (const rect of view.ledge) {
    assert.equal(rect[3], 128);
    assert.equal(rect[5], -12 * rect[7] / 128);
    assert.ok(rect[0] >= 0 && rect[0] + rect[2] <= 768 + 1e-7);
  }
  assert.equal(view.rock.length, 1);
  assert.equal(view.rock[0].bottom, 844);
  assert.equal(frame(0, 0, true).rock.length, 0);
  assert.equal(frame(0, 2).ledge.length, 0);
  assert.ok(frame(0, 2).rock.length);
});

test('camera travel moves the stone and resumes the same authored shelf at the same world position', () => {
  const first = frame(0), moved = frame(17);
  assert.equal(moved.rock[0].originX, first.rock[0].originX - 17);
  assert.equal(moved.rock[0].originY, first.rock[0].originY);
  const firstSource = first.ledge[0][0], movedSource = moved.ledge[0][0];
  assert.ok(Math.abs((movedSource - firstSource) * .062 * 7 - 17) < 1e-8);
});
