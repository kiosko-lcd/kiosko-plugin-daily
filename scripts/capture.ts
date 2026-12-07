/**
 * Records the answers the tests read (src/fixtures): the wiki pages of 6 and
 * 7 December 2026 (Wikiquote, Wiktionary), the English "Did you know…?" of
 * today and the German "Schon gewusst?" of Monday, and the six JokeAPI jokes
 * the tests name, asked by number. Twelve requests, one at a time.
 *
 * Open Trivia DB gives questions at random, so its two answers
 * (opentdb-*.json) were recorded once, on 7 December 2026, and are not
 * asked again here.
 *
 *   node --conditions=source scripts/capture.ts
 */
import { writeFileSync } from 'node:fs';
import { factUrl, quoteUrl, wordUrl } from '../src/wiki.ts';
import { AGENT } from '../src/version.ts';

const UA = `${AGENT} Kiosko (+https://kioskolcd.dev)`;
const joke = (lang: string, id: number) => `https://v2.jokeapi.dev/joke/Any?lang=${lang}&idRange=${id}`;

const take: [string, string][] = [
  [quoteUrl('2026-12-06'), 'wikiquote-2026-12-06.json'],
  [quoteUrl('2026-12-07'), 'wikiquote-2026-12-07.json'],
  [wordUrl('2026-12-06'), 'wiktionary-2026-12-06.json'],
  [wordUrl('2026-12-07'), 'wiktionary-2026-12-07.json'],
  [factUrl('en', '2026-12-07'), 'dyk-en.json'],
  [factUrl('de', '2026-12-07'), 'dyk-de-montag.json'],
  [joke('en', 131), 'jokeapi-en-single.json'],
  [joke('en', 181), 'jokeapi-en-twopart.json'],
  [joke('de', 21), 'jokeapi-de-single.json'],
  [joke('de', 13), 'jokeapi-de-twopart.json'],
  [joke('es', 3), 'jokeapi-es-single.json'],
  [joke('es', 6), 'jokeapi-es-twopart.json'],
];
for (const [url, file] of take) {
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}`);
  writeFileSync(new URL(`../src/fixtures/${file}`, import.meta.url), await res.text());
  console.log(`src/fixtures/${file}`);
  await new Promise((r) => setTimeout(r, 1000));
}
