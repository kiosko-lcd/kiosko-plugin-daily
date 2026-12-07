/**
 * The Wikimedia pages of the day, read through the MediaWiki API as
 * wikitext and turned into plain text: Wikiquote's quote of the day,
 * Wiktionary's word of the day, and Wikipedia's "Did you know…?" (English)
 * and "Schon gewusst?" (German). All under CC BY-SA 4.0: the widgets credit
 * them.
 */

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WOCHENTAGE = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];

const api = (host: string, page: string) => `https://${host}/w/api.php?action=parse&page=${encodeURIComponent(page.replace(/ /g, '_'))}&prop=wikitext&format=json&formatversion=2&redirects=1`;

/** A local day `YYYY-MM-DD` as a Date at noon (so no zone moves it). */
const noon = (day: string) => new Date(`${day}T12:00:00`);

export const quoteUrl = (day: string) => {
  const d = noon(day);
  return api('en.wikiquote.org', `Wikiquote:Quote of the day/${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`);
};
export const wordUrl = (day: string) => {
  const d = noon(day);
  return api('en.wiktionary.org', `Wiktionary:Word of the day/${d.getFullYear()}/${MONTHS[d.getMonth()]} ${d.getDate()}`);
};
export const factUrl = (lang: 'en' | 'de', day: string) =>
  lang === 'de' ? api('de.wikipedia.org', `Wikipedia:Hauptseite/Schon gewusst/${WOCHENTAGE[noon(day).getDay()]}`) : api('en.wikipedia.org', 'Template:Did you know');

export const WIKI_HOSTS = ['en.wikiquote.org', 'en.wiktionary.org', 'en.wikipedia.org', 'de.wikipedia.org'];

/** The wikitext of an API answer, or `null` when the page isn't there (tomorrow's isn't written yet). */
export function wikitextOf(answer: unknown): string | null {
  const a = answer as { parse?: { wikitext?: unknown }; error?: { code?: string } };
  return typeof a?.parse?.wikitext === 'string' ? a.parse.wikitext : null;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', shy: '', ndash: '–', mdash: '—', hellip: '…' };
const entities = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });

/** Splits a template's inside at its own `|`, not those of links or templates inside it. */
export function params(inside: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (let i = 0; i < inside.length; i++) {
    const two = inside.slice(i, i + 2);
    if (two === '{{' || two === '[[') {
      depth++;
      cur += two;
      i++;
    } else if (two === '}}' || two === ']]') {
      depth--;
      cur += two;
      i++;
    } else if (inside[i] === '|' && depth === 0) {
      out.push(cur);
      cur = '';
    } else cur += inside[i];
  }
  out.push(cur);
  return out;
}

/** The first `{{name…}}` of a text, whole (its braces balanced), or null. */
export function template(text: string, name: string): string | null {
  const start = text.search(new RegExp(`\\{\\{\\s*${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[|}\\n]`));
  if (start < 0) return null;
  let depth = 0;
  for (let i = start; i < text.length - 1; i++) {
    if (text.startsWith('{{', i)) {
      depth++;
      i++;
    } else if (text.startsWith('}}', i)) {
      depth--;
      i++;
      if (depth === 0) return text.slice(start + 2, i - 1);
    }
  }
  return null;
}

/** Wikitext to plain text: links to their words, a few templates to theirs, the rest dropped. `<br>` becomes a line break. */
export function plainOf(wikitext: string): string {
  let s = wikitext.replace(/<!--[\s\S]*?-->/g, '').replace(/<ref[^>]*\/>|<ref[\s\S]*?<\/ref>/gi, '');
  s = s.replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>\s*<p>/gi, '\n').replace(/<[^>]+>/g, '');
  // Links: [[File:…]] dropped, [[a|b]] → b, [[a]] → a (without its section).
  s = s.replace(/\[\[(?:File|Image|Datei|Bild):[^\]]*(?:\[\[[^\]]*\]\][^\]]*)*\]\]/gi, '');
  s = s.replace(/\[\[([^\]|]*)\|([^\]]*)\]\]/g, '$2').replace(/\[\[([^\]#]*)(?:#[^\]]*)?\]\]/g, '$1');
  // Templates, innermost first: {{l|en|word|…}} → word, {{B.C.E.}} → BCE; labels and the rest dropped.
  for (let guard = 0; guard < 50 && /\{\{[^{}]*\}\}/.test(s); guard++) {
    s = s.replace(/\{\{([^{}]*)\}\}/g, (_m, inside: string) => {
      const p = params(inside).map((x) => x.trim());
      const name = p[0]!.toLowerCase();
      if ((name === 'l' || name === 'm' || name === 'term') && p[2]) return p[2];
      if (name === 'b.c.e.' || name === 'bce') return 'BCE';
      if (name === 'c.e.' || name === 'ce') return 'CE';
      if (name === 'w' && p[1]) return p[2] ?? p[1];
      return '';
    });
  }
  s = s.replace(/'{2,}/g, '');
  s = entities(s);
  return s
    .split('\n')
    .map((l) => l.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

export interface Quote {
  text: string;
  author: string;
}

/** Wikiquote's quote of the day: its `quote` and `author`. */
export function parseQuote(wikitext: string): Quote | null {
  const t = template(wikitext, 'Wikiquote:Quote of the day/Template');
  if (!t) return null;
  const named = Object.fromEntries(params(t).slice(1).map((p) => {
    const i = p.indexOf('=');
    return i < 0 ? ['', ''] : [p.slice(0, i).trim(), p.slice(i + 1)];
  }));
  const text = plainOf(named.quote ?? '');
  const author = plainOf(named.author ?? '');
  return text ? { text, author } : null;
}

export interface Word {
  word: string;
  /** Wiktionary's code (`n`, `v`, `adj`…). */
  pos: string;
  /** The first sense, in English. */
  definition: string;
}

/** Wiktionary's word of the day: `{{WOTD|word|pos|definition|…|Month|Day}}`, the first sense. */
export function parseWord(wikitext: string): Word | null {
  const t = template(wikitext, 'WOTD');
  if (!t) return null;
  const positional = params(t).slice(1).filter((p) => !/^\s*[a-z_]+\s*=/i.test(p));
  const [word, pos, def] = positional;
  if (!word?.trim() || !def) return null;
  // Sub-senses come after the first line ("# …"): the first sense is enough on a panel.
  const first = def.split(/\n#/)[0]!;
  const definition = plainOf(first).replace(/\n/g, ' ').replace(/^[;:,.\s]+/, '');
  return definition ? { word: plainOf(word), pos: (pos ?? '').trim(), definition } : null;
}

/** The hooks of "Did you know…?" (English, `* ... that …?`) or "Schon gewusst?" (German, `* …`). */
export function parseFacts(lang: 'en' | 'de', wikitext: string): string[] {
  const body = lang === 'de' ? (/<onlyinclude>([\s\S]*?)<\/onlyinclude>/.exec(wikitext)?.[1] ?? wikitext) : wikitext;
  const out: string[] = [];
  for (const line of body.split('\n')) {
    if (!line.startsWith('*')) continue;
    let s = plainOf(line.replace(/^\*+\s*/, '')).replace(/\n/g, ' ');
    if (lang === 'en') {
      if (!/^\.\.\. that /.test(s)) continue;
      s = s.replace(/\s*\((?:pictured|illustrated)\)/g, '').replace(/^\.\.\. /, '… ');
    } else {
      s = s.replace(/\s*\((?:im Bild|Bild)\)/g, '');
      // A hook that is only a title (an italic name with nothing said about it) tells nothing.
      if (s.split(/\s+/).length < 5) continue;
    }
    if (s) out.push(s);
  }
  return out;
}
