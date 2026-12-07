import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { daily, dayBefore, localDay, RETRY_MS, tidy } from './store.ts';
import { tempDir } from './test-helpers.ts';

const at = (s: string) => Date.parse(s);

test('local days, and the day before across a month and a year', () => {
  assert.equal(localDay(at('2026-12-07T23:30:00')), '2026-12-07');
  assert.equal(dayBefore('2026-12-01'), '2026-11-30');
  assert.equal(dayBefore('2027-01-01'), '2026-12-31');
});

test('one value a day: asked once, kept for the rest of the day, asked again the next', async () => {
  const dir = tempDir();
  let asked = 0;
  const get = async () => `value ${++asked}`;
  assert.deepEqual(await daily(dir, 'k', at('2026-12-07T08:00:00'), get), { value: 'value 1', day: '2026-12-07' });
  assert.deepEqual(await daily(dir, 'k', at('2026-12-07T22:00:00'), get), { value: 'value 1', day: '2026-12-07' });
  assert.equal(asked, 1);
  assert.equal((await daily(dir, 'k', at('2026-12-08T00:05:00'), get)).value, 'value 2');
  // Another key (other options) is its own.
  assert.equal((await daily(dir, 'other', at('2026-12-08T00:06:00'), get)).value, 'value 3');
});

test('a failure keeps the last value and asks again only after a while; with none, the error', async () => {
  const dir = tempDir();
  await daily(dir, 'k', at('2026-12-07T08:00:00'), async () => 'monday');
  let asked = 0;
  const fail = async (): Promise<string> => {
    asked++;
    throw new Error('HTTP 503');
  };
  const t = at('2026-12-08T08:00:00');
  assert.deepEqual(await daily(dir, 'k', t, fail), { value: 'monday', day: '2026-12-07' });
  assert.deepEqual(await daily(dir, 'k', t + 60_000, fail), { value: 'monday', day: '2026-12-07' });
  assert.equal(asked, 1, 'not again before the retry time');
  assert.equal((await daily(dir, 'k', t + RETRY_MS + 1, async () => 'tuesday')).value, 'tuesday');
  await assert.rejects(daily(tempDir(), 'k', t, fail), /HTTP 503/);
});

test('tidy forgets entries older than a week and leaves other files alone', async () => {
  const dir = tempDir();
  await daily(dir, 'old', at('2026-11-20T08:00:00'), async () => 'x');
  await daily(dir, 'new', at('2026-12-06T08:00:00'), async () => 'y');
  writeFileSync(join(dir, 'notes.json'), 'not json');
  tidy(dir, at('2026-12-07T08:00:00'));
  assert.deepEqual(readdirSync(dir).sort(), ['new.json', 'notes.json']);
  tidy(join(dir, 'nowhere'), Date.now());
  assert.equal(existsSync(join(dir, 'nowhere')), false);
});
