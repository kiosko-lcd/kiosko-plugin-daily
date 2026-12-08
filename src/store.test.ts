import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { HttpError } from '@kiosko/sdk';
import { daily, dayBefore, localDay, nextDayAt, RETRY_MAX_MS, RETRY_MS, tidy } from './store.ts';
import { tempDir } from './test-helpers.ts';

const at = (s: string) => Date.parse(s);
/** Without `next`, for the tests that check only what is shown. */
const shown = async <T>(p: Promise<{ value: T; day: string }>) => (({ value, day }) => ({ value, day }))(await p);

test('local days, and the day before across a month and a year', () => {
  assert.equal(localDay(at('2026-12-07T23:30:00')), '2026-12-07');
  assert.equal(dayBefore('2026-12-01'), '2026-11-30');
  assert.equal(dayBefore('2027-01-01'), '2026-12-31');
});

test('one value a day: asked once, kept for the rest of the day, asked again the next', async () => {
  const dir = tempDir();
  let asked = 0;
  const get = async () => `value ${++asked}`;
  assert.deepEqual(await daily(dir, 'k', at('2026-12-07T08:00:00'), get), { value: 'value 1', day: '2026-12-07', next: at('2026-12-08T00:01:00') });
  assert.deepEqual(await shown(daily(dir, 'k', at('2026-12-07T22:00:00'), get)), { value: 'value 1', day: '2026-12-07' });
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
  assert.deepEqual(await daily(dir, 'k', t, fail), { value: 'monday', day: '2026-12-07', next: t + RETRY_MS });
  assert.deepEqual(await shown(daily(dir, 'k', t + 60_000, fail)), { value: 'monday', day: '2026-12-07' });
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

test('a source failing with nothing to show is not asked every minute: 20 min, then twice as long each time, up to 6 h', async () => {
  const dir = tempDir();
  let asked = 0;
  const fail = async (): Promise<string> => {
    asked++;
    throw new Error('Wikiquote: no quote in the page');
  };
  let t = at('2026-12-08T08:00:00');
  await assert.rejects(daily(dir, 'k', t, fail), /no quote in the page$/);
  // Kiosko asks again a minute later (its retry after a failed fetch): the error, from the file.
  await assert.rejects(daily(dir, 'k', t + 60_000, fail), (e: Error) => e.message === `Wikiquote: no quote in the page (asking again at ${new Date(t + RETRY_MS).toISOString()})`);
  assert.equal(asked, 1);
  const waits: number[] = [];
  for (let i = 0; i < 6; i++) {
    t += RETRY_MS * 2 ** i;
    await assert.rejects(daily(dir, 'k', t, fail));
    await assert.rejects(daily(dir, 'k', t + 1_000, fail), (e: Error) => {
      waits.push(Date.parse(/at (\S+)\)$/.exec(e.message)![1]!) - t);
      return true;
    });
  }
  assert.equal(asked, 7);
  assert.deepEqual(waits, [2, 4, 8, 16, 18, 18].map((n) => Math.min(RETRY_MS * n, RETRY_MAX_MS)));
  // Back: the value, and the failures forgotten.
  t += RETRY_MAX_MS;
  assert.equal((await daily(dir, 'k', t, async () => 'back')).value, 'back');
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(join(dir, 'k.json'), 'utf8'))).sort(), ['day', 'value']);
});

test('a 429 or a 503 that says how long waits that long; giving up (the tile went away) is not a failure', async () => {
  const dir = tempDir();
  const t = at('2026-12-08T08:00:00');
  const later = t + 3 * 3_600_000;
  await assert.rejects(daily(dir, 'k', t, async () => Promise.reject(new HttpError('HTTP 429', { status: 429, url: 'https://opentdb.com/', retryAt: later }))));
  await assert.rejects(daily(dir, 'k', later - 1, async () => 'too soon'), /asking again at/);
  assert.equal((await daily(dir, 'k', later, async () => 'ok')).value, 'ok');
  const other = tempDir();
  const abort = new AbortController();
  abort.abort();
  await assert.rejects(daily(other, 'k', t, async () => Promise.reject(new DOMException('aborted', 'AbortError')), abort.signal));
  assert.equal((await daily(other, 'k', t + 1, async () => 'asked at once')).value, 'asked at once');
});

test('two widgets with the same key at once (other options): one request, the same answer', async () => {
  const dir = tempDir();
  let asked = 0;
  const get = async () => {
    asked++;
    await new Promise((r) => setTimeout(r, 20));
    return { joke: asked };
  };
  const t = at('2026-12-08T08:00:00');
  const [a, b] = await Promise.all([daily(dir, 'joke-en-Misc', t, get), daily(dir, 'joke-en-Misc', t, get)]);
  assert.equal(asked, 1);
  assert.deepEqual(a.value, b.value);
  // Once it is over, the next read is from the file, as before.
  assert.deepEqual((await daily(dir, 'joke-en-Misc', t + 1, get)).value, { joke: 1 });
  assert.equal(asked, 1);
});

test('a stand-in (yesterday’s page) is asked again in 20 min, and at once on the next day; the new day a minute after midnight', async () => {
  const dir = tempDir();
  const t = at('2026-12-08T00:30:00');
  const stand = await daily(dir, 'word', t, async (a) => {
    a.provisional = true;
    return 'yesterday’s word';
  });
  assert.deepEqual(stand, { value: 'yesterday’s word', day: '2026-12-08', next: t + RETRY_MS });
  let asked = 0;
  const today = async () => {
    asked++;
    return 'today’s word';
  };
  assert.equal((await daily(dir, 'word', t + 60_000, today)).value, 'yesterday’s word');
  assert.equal(asked, 0);
  assert.deepEqual(await daily(dir, 'word', t + RETRY_MS, today), { value: 'today’s word', day: '2026-12-08', next: at('2026-12-09T00:01:00') });
  // A stand-in late in the evening: asked at the new day, not 20 min later.
  const late = at('2026-12-08T23:55:00');
  const e = await daily(tempDir(), 'word', late, async (a) => {
    a.provisional = true;
    return 'x';
  });
  assert.equal(e.next, at('2026-12-09T00:01:00'));
  // Summer time: the night of the change, still a minute after midnight.
  assert.equal(nextDayAt(at('2027-03-27T22:00:00')), at('2027-03-28T00:01:00'));
  assert.equal(nextDayAt(at('2027-10-30T22:00:00')), at('2027-10-31T00:01:00'));
});

test('a broken or foreign cache file is asked again, not a TypeError', async () => {
  const dir = tempDir();
  writeFileSync(join(dir, 'k.json'), '{"day": 3}');
  assert.equal((await daily(dir, 'k', at('2026-12-08T08:00:00'), async () => 'fine')).value, 'fine');
});
