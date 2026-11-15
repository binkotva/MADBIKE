import test from 'node:test';
import assert from 'node:assert/strict';
import { InputState } from '../src/input-state.ts';

test('Alternative maps only keyboard owners and preserves touch action feedback', () => {
  const input = new InputState();
  input.setLayout('alternative');
  input.keyDown('ArrowRight');
  input.keyDown('ArrowUp');
  assert.deepEqual(input.sample(), { throttle: 1, lean: 1 });
  assert.equal(input.pressed('ArrowUp'), true);
  input.pointerDown(8, 'ArrowLeft');
  assert.deepEqual(input.sample(), { throttle: 1, lean: 0 });
  input.keyUp('ArrowUp');
  assert.deepEqual(input.sample(), { throttle: 1, lean: -1 });
});

test('a boundary requires release and fresh input, not autorepeat or an old contact', () => {
  const input = new InputState();
  input.keyDown('ArrowUp');
  input.pointerDown(2, 'ArrowRight');
  input.setLayout('alternative');
  input.keyDown('ArrowUp', true);
  input.keyDown('ArrowLeft', true);
  input.pointerDown(2, 'ArrowRight');
  assert.deepEqual(input.sample(), { throttle: 0, lean: 0 });
  input.keyUp('ArrowUp');
  input.pointerEnd(2);
  input.keyDown('ArrowUp');
  input.pointerDown(2, 'ArrowUp');
  assert.deepEqual(input.sample(), { throttle: 1, lean: 1 });
});

for (const lean of ['ArrowLeft', 'ArrowRight']) {
  for (const gasFirst of [true, false]) {
    test(`gas and ${lean}, gas first=${gasFirst}, independent releases`, () => {
      for (const releaseGasFirst of [true, false]) {
        const input = new InputState();
        const actions = gasFirst ? [[1, 'ArrowUp'], [2, lean]] : [[2, lean], [1, 'ArrowUp']];
        for (const [id, action] of actions) input.pointerDown(Number(id), String(action));
        const direction = lean === 'ArrowLeft' ? -1 : 1;
        assert.deepEqual(input.sample(), { throttle: 1, lean: direction });
        input.pointerEnd(releaseGasFirst ? 1 : 2);
        assert.deepEqual(input.sample(), releaseGasFirst ? { throttle: 0, lean: direction } : { throttle: 1, lean: 0 });
        input.pointerEnd(releaseGasFirst ? 2 : 1);
        assert.deepEqual(input.sample(), { throttle: 0, lean: 0 });
      }
    });
  }
}

test('two contacts and a keyboard hold share an action until the last owner releases', () => {
  const input = new InputState();
  input.pointerDown(4, 'ArrowUp');
  input.pointerDown(9, 'ArrowUp');
  input.keyDown('ArrowUp');
  input.pointerEnd(4);
  input.pointerEnd(4); // Cancellation followed by lost capture is idempotent.
  input.keyUp('ArrowUp');
  assert.equal(input.sample().throttle, 1);
  input.pointerEnd(9);
  assert.equal(input.sample().throttle, 0);
});

test('lifecycle clear removes every owner and late releases cannot affect a new attempt', () => {
  const input = new InputState();
  input.keyDown('ArrowLeft');
  input.pointerDown(1, 'ArrowUp');
  input.pointerDown(2, 'ArrowRight');
  input.clear();
  assert.deepEqual(input.sample(), { throttle: 0, lean: 0 });
  input.pointerDown(3, 'ArrowUp');
  input.pointerEnd(1);
  input.pointerEnd(2);
  input.keyUp('ArrowLeft');
  assert.deepEqual(input.sample(), { throttle: 1, lean: 0 });
});

test('keyboard chords and opposing directions retain existing axis behavior', () => {
  const input = new InputState();
  input.keyDown('ArrowUp'); input.keyDown('ArrowRight');
  assert.deepEqual(input.sample(), { throttle: 1, lean: 1 });
  input.keyDown('ArrowDown'); input.keyDown('ArrowLeft');
  assert.deepEqual(input.sample(), { throttle: 0, lean: 0 });
  input.keyUp('ArrowDown'); input.keyUp('ArrowRight');
  assert.deepEqual(input.sample(), { throttle: 1, lean: -1 });
});
