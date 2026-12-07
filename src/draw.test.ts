import { test } from 'node:test';
import assert from 'node:assert/strict';
import { revealed, STEP_MS } from './draw.ts';

test('the answer: after a tap always; by the clock, revealMs of question then 15 s of answer; never by itself with 0', () => {
  assert.equal(revealed('answer', 0, 0), true);
  assert.equal(revealed(undefined, 0, 123_456_789), false);
  const shown: boolean[] = [];
  for (let i = 0; i < 8; i++) shown.push(revealed(undefined, 45_000, i * STEP_MS));
  assert.deepEqual(shown, [false, false, false, true, false, false, false, true]);
});
