import test from 'node:test';
import assert from 'node:assert/strict';
import { drawRig, rigParts, tireRadius, type RigArt } from '../src/art.ts';
import { drawContact, drawFinish } from '../src/pixel-effects.ts';
import riderKeys from '../src/scenery/rider-motion.json' with { type: 'json' };

type Matrix = [number, number, number, number, number, number];
function commandSink() {
  let matrix: Matrix = [1, 0, 0, 1, 0, 0];
  const stack: Matrix[] = [];
  const draws: { source: unknown; matrix: Matrix; args: number[] }[] = [];
  const multiply = ([a, b, c, d, e, f]: Matrix) => {
    const [g, h, i, j, k, l] = matrix;
    matrix = [g * a + i * b, h * a + j * b, g * c + i * d, h * c + j * d,
      g * e + i * f + k, h * e + j * f + l];
  };
  const context = {
    imageSmoothingEnabled: true,
    save() { stack.push([...matrix]); },
    restore() { matrix = stack.pop()!; },
    translate(x: number, y: number) { multiply([1, 0, 0, 1, x, y]); },
    scale(x: number, y: number) { multiply([x, 0, 0, y, 0, 0]); },
    rotate(angle: number) {
      multiply([Math.cos(angle), Math.sin(angle), -Math.sin(angle), Math.cos(angle), 0, 0]);
    },
    drawImage(source: unknown, ...args: number[]) { draws.push({ source, matrix: [...matrix], args }); },
  };
  return { context: context as unknown as CanvasRenderingContext2D, draws, stack };
}
const art = Object.fromEntries(rigParts.map(part => [part, { part }])) as unknown as RigArt;
function point(matrix: Matrix, x: number, y: number): number[] {
  return [matrix[0] * x + matrix[2] * y + matrix[4], matrix[1] * x + matrix[3] * y + matrix[5]];
}
function close(actual: number[], expected: number[]): void {
  actual.forEach((value, index) => assert.ok(Math.abs(value - expected[index]) < 1e-8,
    `${value} matches ${expected[index]}`));
}

test('pixel rig preserves interpolated solver wheel centers and physical tire radii under chassis rotation', () => {
  for (const angle of [-2.4, -.63, 0, .81, 2.7]) {
    const sink = commandSink();
    const wheels = { rear: { x: -3.4763, y: .2137, angle: 7.3 }, front: { x: 3.5167, y: -.1961, angle: -9.2 } };
    drawRig(sink.context, art, { x: 123.123, y: 231.456, scale: 9.7, angle, compression: .3,
      wheels, rider: { pose: .83 } });
    for (const [part, target, sourceX, radius] of [
      ['rear-wheel', wheels.rear, 86, 53], ['front-wheel', wheels.front, 283, 54],
    ] as const) {
      const draw = sink.draws.find(draw => draw.source === art[part])!;
      const actual = point(draw.matrix, sourceX + draw.args[0], 195 + draw.args[1]);
      close(actual, [123.123 + (target.x * Math.cos(angle) - target.y * Math.sin(angle)) * 9.7,
        231.456 + (target.x * Math.sin(angle) + target.y * Math.cos(angle)) * 9.7]);
      assert.ok(Math.abs(Math.hypot(draw.matrix[0], draw.matrix[1]) * radius - tireRadius * 9.7) < 1e-8);
    }
    assert.equal(sink.stack.length, 0, 'all canvas state restored');
    assert.deepEqual(sink.draws.map(draw => draw.source), rigParts.map(part => art[part]), 'authored layer order');
  }
});

test('pixel rider keeps hand on grip and foot on peg across lean and compression', () => {
  for (const motion of Object.values(riderKeys)) for (const pose of [-2, -1, 0, 1, 2]) for (const compression of [-.5, 0, .16, .32, 1]) {
    const sink = commandSink();
    drawRig(sink.context, art, { x: 0, y: 0, scale: 1, angle: 0, compression,
      wheels: { rear: { x: -3.5, y: -compression, angle: 0 }, front: { x: 3.5, y: -compression, angle: 0 } },
      rider: { pose, motion } });
    for (const [part, anchor] of [['forearm', [242, 103]], ['shin', [174, 190]]] as const) {
      const draw = sink.draws.find(draw => draw.source === art[part])!;
      close(point(draw.matrix, anchor[0] + draw.args[0], anchor[1] + draw.args[1]),
        [(anchor[0] - 184.5) * 7 / 197, (anchor[1] - 195) * 7 / 197]);
    }
  }
});

test('authored effect timing ends tire spray at 480 ms and loops the flag at 800 ms', () => {
  const image = {} as HTMLImageElement;
  const sink = commandSink();
  for (const age of [-1, 0, 59, 60, 419, 420, 479, 480]) {
    drawContact(sink.context, image, 8, 13.25, 27.5, 2, age, -1, -.38);
  }
  assert.deepEqual(sink.draws.map(draw => draw.args[0]), [0, 0, 48, 288, 336, 336]);
  for (const draw of sink.draws) {
    close(point(draw.matrix, draw.args[4] + 43, draw.args[5] + 24), [13.25, 27.5]);
    assert.deepEqual(draw.args.slice(1, 4), [8 * 28, 48, 28]);
    assert.ok(draw.matrix[0] < 0 && draw.matrix[1] > 0, 'spray reflects and follows the bank');
  }
  sink.draws.length = 0;
  for (const age of [0, 99, 100, 799, 800]) drawFinish(sink.context, image, 1, 2, 3, age);
  assert.deepEqual(sink.draws.map(draw => draw.args[0]), [0, 0, 160, 1120, 0]);
  for (const draw of sink.draws) {
    close(point(draw.matrix, draw.args[4] + 32, draw.args[5] + 280), [1, 2]);
    assert.ok(draw.args[5] < -250, 'the flag rises above the 197-pixel rider reference');
    assert.deepEqual(draw.args.slice(2, 4), [160, 288]);
  }
});
