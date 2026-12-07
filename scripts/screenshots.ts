/**
 * The pictures of the README and the store (docs/*.png), painted by Kiosko's
 * own compositor with each widget's sample, at the sizes panels have: a
 * card per widget, a 1920×462 bar and a Kindle page in the e-ink theme.
 *
 *   node --conditions=source scripts/screenshots.ts
 */
import { writeFileSync } from 'node:fs';
import { Registry, composeWidget, normalize } from '@kiosko/core';
import { themeById } from '@kiosko/sdk';
import core from '@kiosko/plugin-core';
import plugin from '../src/index.ts';

const registry = new Registry();
registry.add(core);
registry.add(plugin);
// 19:42:45: the clock shows the question's answer (revealMs 45 s, then 15 s of answer).
const now = Date.parse('2026-12-07T19:42:45');

const shots: [string, string, number, number, string, string, Record<string, unknown>?][] = [
  ['quote.png', 'daily/quote', 480, 200, 'en', 'midnight'],
  ['joke.png', 'daily/joke', 480, 200, 'es', 'midnight', { revealMs: 0 }],
  ['fact.png', 'daily/fact', 480, 200, 'de', 'graphite'],
  ['word.png', 'daily/word', 480, 200, 'en', 'paper'],
  ['trivia.png', 'daily/trivia', 480, 240, 'en', 'midnight'],
  ['trivia-bar.png', 'daily/trivia', 1920, 462, 'zh-Hans', 'midnight', { revealMs: 45_000 }],
  ['quote-kindle.png', 'daily/quote', 600, 800, 'en', 'ink'],
];
for (const [file, type, width, height, locale, themeId, options] of shots) {
  const cfg = normalize({ locale, theme: themeId });
  const r = composeWidget({ cfg, registry, theme: themeById(themeId), type, width, height, now, ...(options ? { options } : {}) });
  writeFileSync(new URL(`../docs/${file}`, import.meta.url), r.canvas.toBuffer('image/png'));
  console.log(`docs/${file}`);
}
