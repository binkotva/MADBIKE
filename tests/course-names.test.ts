import test from 'node:test';
import assert from 'node:assert/strict';
import { courseNames, courseName } from '../src/course-names.ts';

test('every campaign position has a unique editorial label in both locales', () => {
  assert.equal(courseNames.length, 100);
  for (const locale of ['ru', 'en'] as const) {
    const names = Array.from({ length: 100 }, (_, index) => courseName(index + 1, locale));
    assert.equal(new Set(names).size, 100);
    assert.ok(names.every(name => name.trim().length > 0));
  }
  assert.throws(() => courseName(0, 'en'));
  assert.throws(() => courseName(101, 'ru'));
});


test('the first 30 English labels identify their actual original source courses', async () => {
  const { tracks } = await import('./fixtures/courses.ts');
  assert.deepEqual(courseNames.slice(0, 30).map(name => name.en), tracks.slice(0, 30).map(track => track.name));
});
