import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import type { Theme } from '@kiosko/sdk';
import { renderWidget, tapWidget } from '@kiosko/sdk/testing';
import { http } from './widgets.ts';
import { fact, joke, quote, trivia, word } from './widgets.ts';
import { fakeFetch, fetchCtx, fixture, PANEL_FONTS, panelTheme, sources, tempDir, useFetch } from './test-helpers.ts';
import { AGENT } from './version.ts';

const MON = Date.parse('2026-12-07T09:00:00');
afterEach(() => http.set(undefined));

const run = <O>(w: { fetch?: (ctx: never) => Promise<unknown> }, options: O, now = MON, locale = 'en', cacheDir = tempDir()) => w.fetch!(fetchCtx(options, { now, cacheDir, locale }));

test('the quote of the day from Wikiquote, asked once a day, with a User-Agent that says who asks', async () => {
  const f = sources();
  useFetch(f.fetch, () => MON);
  const dir = tempDir();
  const q = (await run(quote, { showAuthor: true }, MON, 'en', dir)) as { author: string };
  assert.equal(q.author, 'Willa Cather');
  await run(quote, { showAuthor: true }, MON + 3_600_000, 'en', dir);
  assert.equal(f.asked.length, 1);
  assert.match(f.asked[0]!.headers['user-agent']!, new RegExp(`^${AGENT.replace(/[./]/g, '\\$&')} Kiosko`));
  assert.doesNotMatch(f.asked[0]!.headers['user-agent']!, /@/);
});

test('early in the morning ahead of the wiki’s day, yesterday’s page', async () => {
  const f = sources();
  const tue = Date.parse('2026-12-08T00:30:00');
  useFetch(f.fetch, () => tue);
  const w = (await run(word, {}, tue)) as { word: string };
  assert.equal(w.word, 'archisynagogue');
  assert.equal(f.asked.length, 2);
  assert.match(f.asked[0]!.url.href, /December_8/);
});

test('yesterday’s page only stands in: asked again in 20 min, and today’s replaces it once written', async () => {
  const tue = Date.parse('2026-12-08T00:30:00');
  const dir = tempDir();
  const before = sources();
  useFetch(before.fetch, () => tue);
  const w = (await run(word, {}, tue, 'en', dir)) as { word: string; next: number };
  assert.equal(w.next, tue + 20 * 60_000);
  // The clock moves between building the data and asking: within a second.
  const wait = word.intervalOf!({ options: {}, data: { ...w, next: Date.now() + 20 * 60_000 } } as never)!;
  assert.ok(Math.abs(wait - 20 * 60_000) < 1_000, String(wait));
  // Wiktionary writes 8 December's page (another day's recorded page plays it).
  const after = fakeFetch([[/December_8/, () => new Response(fixture('wiktionary-2026-12-06.json'), { headers: { 'content-type': 'application/json' } })]]);
  useFetch(after.fetch, () => tue + 20 * 60_000);
  const again = (await run(word, {}, tue + 20 * 60_000, 'en', dir)) as { word: string; next: number };
  assert.notEqual(again.word, w.word);
  assert.equal(after.asked.length, 1);
  assert.equal(again.next, Date.parse('2026-12-09T00:01:00'));
});

test('the new day a minute after midnight, not up to an hour later', async () => {
  const f = sources();
  useFetch(f.fetch, () => MON);
  const q = (await run(quote, { showAuthor: true }, MON)) as { next: number };
  assert.equal(q.next, Date.parse('2026-12-08T00:01:00'));
  const now = Date.now();
  const ms = quote.intervalOf!({ options: { showAuthor: true }, data: { text: 'x', author: 'y', next: now + 3_600_000 * 7 } } as never)!;
  assert.ok(Math.abs(ms - 3_600_000 * 7) < 1_000, String(ms));
  // Never under 5 s, and an hour when it doesn't know.
  assert.equal(quote.intervalOf!({ options: { showAuthor: true }, data: { text: 'x', author: 'y', next: now - 1 } } as never), 5_000);
  assert.ok(Math.abs(quote.intervalOf!({ options: { showAuthor: true }, data: undefined } as never)! - 3_600_000) < 1_000);
});

test('the answer by itself: the data changes when it shows or hides, and the next fetch is then, not every 15 s', async () => {
  const f = sources();
  const dir = tempDir();
  const opts = { category: 'film', difficulty: 'any', revealMs: 45_000 };
  // 45 s of question, then 15 s of answer, from a whole minute.
  const t0 = Date.parse('2026-12-07T09:00:00');
  const at = async (ms: number) => {
    useFetch(f.fetch, () => t0 + ms);
    return (await run(trivia, opts, t0 + ms, 'en', dir)) as { shown: boolean };
  };
  assert.equal((await at(0)).shown, false);
  assert.equal((await at(44_000)).shown, false);
  assert.equal((await at(45_000)).shown, true);
  assert.equal((await at(60_000)).shown, false);
  assert.equal(f.asked.length, 1, 'one question a day; the rest from the cache folder');
  const until = (now: number) => {
    const real = Date.now;
    Date.now = () => now;
    try {
      return trivia.intervalOf!({ options: opts, data: { ...QUESTION, next: Date.parse('2026-12-08T00:01:00') } } as never);
    } finally {
      Date.now = real;
    }
  };
  assert.equal(until(t0), 45_000);
  assert.equal(until(t0 + 30_000), 15_000);
  assert.equal(until(t0 + 45_000), 15_000);
  assert.equal(until(t0 + 50_000), 10_000);
  // Only with a tap: the next day.
  const real = Date.now;
  Date.now = () => t0;
  try {
    assert.equal(trivia.intervalOf!({ options: { ...opts, revealMs: 0 }, data: { ...QUESTION, next: Date.parse('2026-12-08T00:01:00') } } as never), Date.parse('2026-12-08T00:01:00') - t0);
    // A one-liner joke has nothing to reveal.
    assert.equal(joke.intervalOf!({ options: { language: 'en', categories: ['Misc'], revealMs: 45_000 }, data: { text: 'One.', id: 'x', next: t0 + 3_600_000 } } as never), 3_600_000);
  } finally {
    Date.now = real;
  }
  assert.equal(joke.redraw, 'never');
});

test('jokes in the language of Kiosko when JokeAPI has it, English otherwise; in the chosen one when set', async () => {
  const f = sources();
  useFetch(f.fetch, () => MON);
  const opts = { language: 'auto', categories: ['Pun', 'Misc'], revealMs: 45_000 };
  assert.equal(((await run(joke, opts, MON, 'de')) as { punchline: string }).punchline, 'Kleopapier.');
  assert.match(f.asked.at(-1)!.url.href, /\/joke\/Misc,Pun\?lang=de&safe-mode/);
  await run(joke, opts, MON, 'zh-CN');
  assert.match(f.asked.at(-1)!.url.href, /lang=en/);
  await run(joke, { ...opts, language: 'es' }, MON, 'en');
  assert.match(f.asked.at(-1)!.url.href, /lang=es/);
});

test('a fact of the day from the English or the German Wikipedia, the same one all day', async () => {
  const f = sources();
  useFetch(f.fetch, () => MON);
  const en = (await run(fact, { language: 'auto' }, MON, 'es')) as { text: string; lang: string };
  assert.equal(en.lang, 'en');
  assert.match(en.text, /^… that /);
  const de = (await run(fact, { language: 'auto' }, MON, 'de')) as { text: string; lang: string };
  assert.equal(de.lang, 'de');
  const again = (await run(fact, { language: 'auto' }, MON + 7_200_000, 'de')) as { text: string };
  assert.equal(again.text, de.text);
});

test('a question of the chosen topic', async () => {
  const f = sources();
  useFetch(f.fetch, () => MON);
  const q = (await run(trivia, { category: 'general', difficulty: 'any', revealMs: 0 }, MON)) as { boolean: boolean };
  assert.equal(q.boolean, true);
  assert.match(f.asked[0]!.url.href, /category=9/);
});

test('when a source is down the first time, the error; later, what it showed last', async () => {
  const dir = tempDir();
  useFetch((async () => new Response('busy', { status: 503 })) as typeof fetch, () => MON);
  await assert.rejects(run(trivia, { category: 'film', difficulty: 'any', revealMs: 0 }, MON, 'en', dir));
  // Kiosko tries again a minute later: not asked again before its time.
  const back = sources();
  useFetch(back.fetch, () => MON + 60_000);
  await assert.rejects(run(trivia, { category: 'film', difficulty: 'any', revealMs: 0 }, MON + 60_000, 'en', dir), /asking again at/);
  assert.equal(back.asked.length, 0);
  useFetch(back.fetch, () => MON + 20 * 60_000);
  await run(trivia, { category: 'film', difficulty: 'any', revealMs: 0 }, MON + 20 * 60_000, 'en', dir);
  assert.equal(back.asked.length, 1);
  const tue = MON + 86_400_000;
  useFetch((async () => new Response('busy', { status: 503 })) as typeof fetch, () => tue);
  const q = (await run(trivia, { category: 'film', difficulty: 'any', revealMs: 0 }, tue, 'en', dir)) as { question: string };
  assert.match(q.question, /Blade Runner/);
});

const QUESTION = { question: 'Who did the score to the original Blade Runner?', answers: ['Kitaro', 'Vangelis', 'Yanni', 'Enya'], correct: 1, category: 'Film', difficulty: 'medium', boolean: false };

test('the question’s answer after a tap, and back with another; the hint only where a tap is possible or nothing else shows it', async () => {
  const opts = { category: 'film', difficulty: 'any', revealMs: 0 };
  assert.deepEqual(await tapWidget(trivia, { fx: 0.5, fy: 0.5 }, { data: QUESTION, options: opts }), { view: 'answer' });
  assert.deepEqual(await tapWidget(trivia, { fx: 0.5, fy: 0.5 }, { data: QUESTION, options: opts, view: 'answer' }), { view: null });
  const hidden = renderWidget(trivia, { data: QUESTION, options: opts, touch: true });
  assert.ok(hidden.texts.includes('Tap for the answer'), hidden.texts.join(' | '));
  const shown = renderWidget(trivia, { data: QUESTION, options: opts, view: 'answer', touch: true });
  assert.ok(!shown.texts.includes('Tap for the answer'));
  assert.ok(shown.texts.some((t) => t.includes('Vangelis')));
  assert.ok(shown.texts.includes('Open Trivia DB · CC BY-SA 4.0'), shown.texts.join(' | '));
  // By the clock, on a screen without touch: no hint at all.
  const clock = renderWidget(trivia, { data: QUESTION, options: { ...opts, revealMs: 45_000 }, now: 0 });
  assert.ok(!clock.texts.includes('Tap for the answer'));
  assert.equal(trivia.redraw, 'never');
});

test('the right answer shows whole, a little smaller rather than cut', { skip: PANEL_FONTS ? false : 'DejaVu not found' }, () => {
  const r = renderWidget(trivia, { data: QUESTION, options: { category: 'film', difficulty: 'any', revealMs: 0 }, view: 'answer', size: { w: 480, h: 240 }, theme: panelTheme('midnight') });
  assert.ok(r.texts.includes('B  Vangelis'), r.texts.join(' | '));
  assert.equal(r.outside, 0);
});

test('a two-part joke keeps its punchline for a tap; a one-liner passes the tap on', async () => {
  const two = { text: 'Why was the river rich?', punchline: 'Because it had two banks.', id: 'en-1' };
  const opts = { language: 'auto', categories: ['Misc'], revealMs: 0 };
  assert.deepEqual(await tapWidget(joke, { fx: 0.5, fy: 0.5 }, { data: two, options: opts }), { view: 'answer' });
  assert.ok(!renderWidget(joke, { data: two, options: opts }).texts.some((t) => t.includes('banks')));
  assert.ok(renderWidget(joke, { data: two, options: opts, view: 'answer' }).texts.some((t) => t.includes('banks')));
  assert.deepEqual(await tapWidget(joke, { fx: 0.5, fy: 0.5 }, { data: { text: 'A one-liner here.', id: 'en-2' }, options: opts }), { pass: true });
});

/** What goes wrong painting every widget from a small tile to a bar (an error, a pixel past its box, no credit), with the system's fonts or the given theme's. */
function problems(theme: (id: string) => string | Theme = (id) => id): string[] {
  const credits: [unknown, RegExp][] = [
    [quote, /^Wikiquote/],
    [joke, /^JokeAPI/],
    [fact, /^Wikipedia/],
    [word, /^Wiktionary/],
    [trivia, /^Open Trivia DB/],
  ];
  const out: string[] = [];
  for (const [w, credit] of credits) {
    const wd = w as typeof quote;
    for (const size of [wd.size!.min!, wd.size!.preferred!, { w: 320, h: 240 }, { w: 1920, h: 462 }, { w: 180, h: 640 }, { w: 600, h: 800 }]) {
      // Every language at the smallest size, two elsewhere (`kiosko plugins check` paints the rest).
      for (const locale of size === wd.size!.min ? ['en', 'es', 'de', 'zh-CN', 'zh-TW'] : ['es', 'zh-TW']) {
        const r = renderWidget(wd, { size, locale, theme: theme(size.w === 600 ? 'ink' : 'midnight') });
        const where = `${wd.id} ${size.w}×${size.h} ${locale}`;
        if (r.error) out.push(`${where}: ${r.error}`);
        else if (r.outside > 0) out.push(`${where}: ${r.outside} px out`);
        if (!r.texts.some((t) => credit.test(t))) out.push(`${where}: no credit in ${r.texts.join(' | ')}`);
      }
    }
  }
  return out;
}

test('each widget credits its source, and every text stays in its box from a small tile to a bar', () => {
  assert.deepEqual(problems(), []);
});

// Text is kept in by its ink, not its advance: a "T" paints before its start in some fonts.
test('and with the panel’s own fonts, the same on every system', { skip: PANEL_FONTS ? false : 'DejaVu not found' }, () => {
  assert.deepEqual(problems(panelTheme), []);
});

test('the quote with its author, or without when asked', () => {
  assert.ok(renderWidget(quote).texts.includes('— Benjamin Franklin'));
  assert.ok(!renderWidget(quote, { options: { showAuthor: false } }).texts.includes('— Benjamin Franklin'));
});
