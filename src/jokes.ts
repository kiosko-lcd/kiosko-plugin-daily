/**
 * Jokes from JokeAPI (https://v2.jokeapi.dev, MIT licence), in English,
 * German or Spanish (the languages it has of the plugin's), always in its
 * safe mode and with every flag a family panel doesn't want left out.
 */
export const JOKE_HOST = 'v2.jokeapi.dev';
export const JOKE_LANGS = ['en', 'de', 'es'] as const;
export type JokeLang = (typeof JOKE_LANGS)[number];
export const JOKE_CATEGORIES = ['Programming', 'Misc', 'Pun', 'Spooky', 'Christmas'] as const;
export type JokeCategory = (typeof JOKE_CATEGORIES)[number];
const FLAGS = 'nsfw,religious,political,racist,sexist,explicit';

export function jokeUrl(lang: JokeLang, categories: readonly JokeCategory[]): string {
  const cats = categories.filter((c) => (JOKE_CATEGORIES as readonly string[]).includes(c));
  return `https://${JOKE_HOST}/joke/${cats.length ? cats.join(',') : 'Programming,Misc,Pun'}?lang=${lang}&safe-mode&blacklistFlags=${FLAGS}`;
}

export interface Joke {
  /** A one-liner, or the setup of a two-part joke. */
  text: string;
  /** The punchline of a two-part joke, shown after a tap or a while. */
  punchline?: string;
  id: string;
}

interface JokeJson {
  error?: boolean;
  type?: 'single' | 'twopart';
  joke?: string;
  setup?: string;
  delivery?: string;
  id?: number;
  lang?: string;
  safe?: boolean;
  flags?: Record<string, boolean>;
}

/** A joke from JokeAPI's answer; `null` for an error, or one it doesn't call safe. */
export function parseJoke(j: unknown): Joke | null {
  const a = j as JokeJson;
  if (!a || a.error || a.safe === false || Object.values(a.flags ?? {}).some(Boolean)) return null;
  const id = `${a.lang ?? ''}-${a.id ?? ''}`;
  if (a.type === 'twopart' && a.setup && a.delivery) return { text: a.setup.trim(), punchline: a.delivery.trim(), id };
  if (a.type === 'single' && a.joke) return { text: a.joke.trim(), id };
  return null;
}
