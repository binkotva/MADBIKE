import assert from 'node:assert/strict';
import test from 'node:test';
import { advectSkyRow } from '../src/sky-motion.ts';

function fixture() {
  const source = Uint32Array.from({ length: 40 }, (_, x) => (0xff000000 | (x * 4) * 0x010101) >>> 0);
  const matte = new Uint8ClampedArray(source.length * 4);
  for (let x = 5; x < 18; x++) matte[x * 4] = 4;
  for (let x = 22; x < 33; x++) matte[x * 4 + 1] = 2;
  return { source, matte, output: source.slice() };
}

test('wind, celestial drift and fixed silhouettes use separate parts of the native painting', () => {
  const { source, output, matte } = fixture();
  advectSkyRow(source, output, matte, 0, source.length, .75, -.5);
  assert.equal(output[10], source[7]);
  assert.equal(output[26], source[27]);
  for (const x of [0, 1, 4, 19, 20, 35, 39]) assert.equal(output[x], source[x]);

  advectSkyRow(source, output, matte, 0, source.length, 0, 0);
  assert.deepEqual(output, source);
});

test('fractional wind interpolates native colour without introducing translucent pixels', () => {
  const { source, output, matte } = fixture();
  advectSkyRow(source, output, matte, 0, source.length, .125, 0);
  assert.equal(output[10], 0xff262626);
  assert.equal(output[26], source[26]);
});
