import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { renderWidget, tapWidget } from '@kiosko/sdk/testing';
import { http } from './widgets.ts';
import { fact, joke, quote, trivia, word } from './widgets.ts';
import { fetchCtx, sources, tempDir, useFetch } from './test-helpers.ts';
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
  useFetch(sources().fetch, () => MON);
  await run(trivia, { category: 'film', difficulty: 'any', revealMs: 0 }, MON, 'en', dir);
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
  assert.deepEqual(trivia.redraw && typeof trivia.redraw === 'function' ? trivia.redraw({ options: { ...opts, revealMs: 45_000 } } as never) : null, { everyMs: 15_000 });
  assert.equal(typeof trivia.redraw === 'function' ? trivia.redraw({ options: opts } as never) : null, 'never');
});

test('a two-part joke keeps its punchline for a tap; a one-liner passes the tap on', async () => {
  const two = { text: 'Why was the river rich?', punchline: 'Because it had two banks.', id: 'en-1' };
  const opts = { language: 'auto', categories: ['Misc'], revealMs: 0 };
  assert.deepEqual(await tapWidget(joke, { fx: 0.5, fy: 0.5 }, { data: two, options: opts }), { view: 'answer' });
  assert.ok(!renderWidget(joke, { data: two, options: opts }).texts.some((t) => t.includes('banks')));
  assert.ok(renderWidget(joke, { data: two, options: opts, view: 'answer' }).texts.some((t) => t.includes('banks')));
  assert.deepEqual(await tapWidget(joke, { fx: 0.5, fy: 0.5 }, { data: { text: 'A one-liner here.', id: 'en-2' }, options: opts }), { pass: true });
});

test('each widget credits its source, and every text stays in its box from a small tile to a bar', () => {
  const credits: [unknown, RegExp][] = [
    [quote, /^Wikiquote/],
    [joke, /^JokeAPI/],
    [fact, /^Wikipedia/],
    [word, /^Wiktionary/],
    [trivia, /^Open Trivia DB/],
  ];
  for (const [w, credit] of credits) {
    const wd = w as typeof quote;
    for (const size of [wd.size!.min!, wd.size!.preferred!, { w: 320, h: 240 }, { w: 1920, h: 462 }, { w: 180, h: 640 }, { w: 600, h: 800 }]) {
      // Every language at the smallest size, two elsewhere (`kiosko plugins check` paints the rest).
      for (const locale of size === wd.size!.min ? ['en', 'es', 'de', 'zh-CN', 'zh-TW'] : ['es', 'zh-TW']) {
        const r = renderWidget(wd, { size, locale, theme: size.w === 600 ? 'ink' : 'midnight' });
        assert.equal(r.error, undefined, `${wd.id} ${size.w}×${size.h} ${locale}`);
        assert.equal(r.outside, 0, `${wd.id} ${size.w}×${size.h} ${locale}`);
        assert.ok(r.texts.some((t) => credit.test(t)), `${wd.id} ${size.w}×${size.h}: ${r.texts.join(' | ')}`);
      }
    }
  }
});

test('the quote with its author, or without when asked', () => {
  assert.ok(renderWidget(quote).texts.includes('— Benjamin Franklin'));
  assert.ok(!renderWidget(quote, { options: { showAuthor: false } }).texts.includes('— Benjamin Franklin'));
});
