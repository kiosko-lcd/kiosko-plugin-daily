/**
 * For the tests: the real answers recorded from the wikis, JokeAPI and Open
 * Trivia DB (src/fixtures, see NOTICE), a `fetch` that serves them and keeps
 * what was asked, a throwaway cache folder and a fetch context.
 */
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createBaseContext, createHttp, themeById, type Theme, type ThemeFonts } from '@kiosko/sdk';
import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas';
import { AGENT } from './version.ts';
import { http } from './widgets.ts';

process.env.TZ = 'Europe/Madrid';

export const fixture = (name: string): string => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
export const fixtureJson = (name: string): unknown => JSON.parse(fixture(name));

export const tempDir = () => mkdtempSync(join(tmpdir(), 'daily-test-'));

/**
 * The panel's own fonts: Kiosko paints with DejaVu Sans Condensed and DejaVu
 * Sans Mono (from the `dejavu-fonts-ttf` it depends on), but `renderWidget`
 * registers no font, so the other tests paint with whatever the system falls
 * back to (Arial on macOS and Windows). Registered under names of their own;
 * null where the files are not found (the plugin installed on its own).
 */
export const PANEL_FONTS: ThemeFonts | null = (() => {
  let dir = '/usr/share/fonts/truetype/dejavu';
  try {
    dir = join(dirname(createRequire(import.meta.url).resolve('dejavu-fonts-ttf/package.json')), 'ttf');
  } catch {
    /* not installed: the system's, if any */
  }
  const fonts: ThemeFonts = { sans: 'Panel Sans', sansBold: 'Panel Sans Bold', mono: 'Panel Mono', monoBold: 'Panel Mono Bold' };
  const files = ['DejaVuSansCondensed.ttf', 'DejaVuSansCondensed-Bold.ttf', 'DejaVuSansMono.ttf', 'DejaVuSansMono-Bold.ttf'];
  if (!files.every((f) => existsSync(join(dir, f)))) return null;
  Object.values(fonts).forEach((family, i) => GlobalFonts.registerFromPath(join(dir, files[i]!), family));
  return fonts;
})();

/** A theme painted with the panel's own fonts. */
export const panelTheme = (id: string): Theme => ({ ...themeById(id), fonts: PANEL_FONTS! });

export interface Asked {
  url: URL;
  headers: Record<string, string>;
}

const json = (body: string) => new Response(body, { status: 200, headers: { 'content-type': 'application/json' } });

/** A `fetch` that answers with the first route whose test matches the whole URL, 404 otherwise. */
export function fakeFetch(routes: [RegExp, (url: URL) => Response][]) {
  const asked: Asked[] = [];
  const fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const h = init?.headers instanceof Headers ? Object.fromEntries(init.headers.entries()) : ((init?.headers ?? {}) as Record<string, string>);
    asked.push({ url, headers: Object.fromEntries(Object.entries(h).map(([k, v]) => [k.toLowerCase(), v])) });
    const route = routes.find(([re]) => re.test(url.href));
    return route ? route[1](url) : new Response('{"error":"not found"}', { status: 404, headers: { 'content-type': 'application/json' } });
  }) as typeof globalThis.fetch;
  return { fetch, asked };
}

/** A wiki that has no such page (`missingtitle`), as the API answers for tomorrow's. */
export const MISSING = JSON.stringify({ error: { code: 'missingtitle', info: "The page you specified doesn't exist." } });

/** The sources as they answered on 6 and 7 December 2026. */
export function sources() {
  return fakeFetch([
    [/wikiquote\.org.*December_7%2C_2026/, () => json(fixture('wikiquote-2026-12-07.json'))],
    [/wikiquote\.org.*December_6%2C_2026/, () => json(fixture('wikiquote-2026-12-06.json'))],
    [/wiktionary\.org.*2026%2FDecember_7/, () => json(fixture('wiktionary-2026-12-07.json'))],
    [/wiktionary\.org.*2026%2FDecember_6/, () => json(fixture('wiktionary-2026-12-06.json'))],
    [/en\.wikipedia\.org.*Template%3ADid_you_know/, () => json(fixture('dyk-en.json'))],
    [/de\.wikipedia\.org.*Schon_gewusst%2FMontag/, () => json(fixture('dyk-de-montag.json'))],
    [/jokeapi\.dev\/joke\/.*lang=de/, () => json(fixture('jokeapi-de-twopart.json'))],
    [/jokeapi\.dev\/joke\/.*lang=es/, () => json(fixture('jokeapi-es-single.json'))],
    [/jokeapi\.dev\/joke\//, () => json(fixture('jokeapi-en-twopart.json'))],
    [/opentdb\.com\/api\.php\?.*category=9/, () => json(fixture('opentdb-boolean.json'))],
    [/opentdb\.com\/api\.php/, () => json(fixture('opentdb-multiple.json'))],
    [/./, () => json(MISSING)],
  ]);
}

/** Makes the widgets ask through `f`, as at `now`. */
export function useFetch(f: typeof globalThis.fetch, now: () => number): void {
  http.set(createHttp({ agent: AGENT, fetch: f, now }));
}

/** What a widget's `fetch` gets. */
export function fetchCtx<O>(options: O, o: { now: number; cacheDir: string; locale?: string }) {
  return {
    ...createBaseContext({ now: o.now, locale: o.locale ?? 'en', cacheDir: o.cacheDir, dataDir: o.cacheDir }),
    options,
    canvas: { createCanvas, loadImage },
    signal: new AbortController().signal,
    timeoutMs: 20_000,
    sources: {},
  } as never;
}
