/**
 * The five widgets: a quote, a joke, a fact, a word and a question, one of
 * each a day (the joke and the question can show their second part after a
 * tap, or by themselves after a while). Each says where its text comes
 * from, small at the foot, as their licences ask.
 */
import { createHttp, defineWidget, t, type Graphics, type HttpClient, type Localized, type RenderContext } from '@kiosko/sdk';
import { demoFact, demoJoke, demoQuestion, demoQuote, demoWord } from './demo.ts';
import { drawCredit, drawFitted, drawHead, drawLines, fitText, nextReveal, revealed } from './draw.ts';
import { L } from './i18n.ts';
import { JOKE_CATEGORIES, JOKE_LANGS, jokeUrl, parseJoke, type Joke, type JokeCategory, type JokeLang } from './jokes.ts';
import { dayBefore, daily, localDay, tidy, type Asking, type Daily } from './store.ts';
import { parseQuestion, TRIVIA_CATEGORIES, triviaUrl, type Difficulty, type Question, type TriviaCategory } from './trivia.ts';
import { factUrl, parseFacts, parseQuote, parseWord, quoteUrl, wikitextOf, wordUrl, type Quote, type Word } from './wiki.ts';
import { AGENT } from './version.ts';

let shared: HttpClient | undefined;
/** One polite client for the plugin (tests replace it). */
export const http = { get: (): HttpClient => (shared ??= createHttp({ agent: AGENT })), set: (h: HttpClient | undefined) => void (shared = h) };

const CC = 'CC BY-SA 4.0';
const tapHint = L('Tap for the answer', 'Toca para ver la respuesta', 'Tippen für die Antwort', '轻触查看答案', '輕觸查看答案');

/**
 * A page of today, or of yesterday when today's isn't written yet (a time
 * zone ahead of the wiki's): then only as a stand-in, asked again in a while.
 */
async function wikiPage(url: (day: string) => string, now: number, signal: AbortSignal | undefined, asking: Asking): Promise<string> {
  const today = localDay(now);
  for (const day of [today, dayBefore(today)]) {
    const { data } = await http.get().json(url(day), { signal, maxBytes: 512 * 1024 });
    const text = wikitextOf(data);
    if (text) {
      asking.provisional = day !== today;
      return text;
    }
  }
  throw new Error('no page for today nor yesterday');
}

/**
 * When the widget's `fetch` runs again, kept with its data: a minute after
 * midnight for a new day, or when a failure or a stand-in is asked again.
 * Between those, `fetch` asks nothing (and its data stays the same, so the
 * tile isn't painted again).
 */
export interface Timed {
  next?: number;
}
const HOUR = 3_600_000;
const untilNext = (at: number | undefined, now = Date.now()) => Math.max(5_000, (at ?? now + HOUR) - now);
const timed = <T>({ value, next }: Daily<T>): T & Timed => ({ ...value, next });

/**
 * For the joke and the question: whether the clock shows the answer now.
 * It only makes the data change when the answer shows or hides by itself,
 * so the tile is painted then and not every 15 s (`render` reads the clock).
 */
export interface Revealing extends Timed {
  shown?: boolean;
}

/** FNV-1a: picks the same item for the same day everywhere. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

const revealMs = (dflt: number) =>
  t.duration({
    default: dflt,
    label: L('Show the answer by itself after', 'Mostrar la respuesta sola tras', 'Antwort von selbst zeigen nach', '自动显示答案的时间', '自動顯示答案的時間'),
    help: L(
      'Then for 15 s, and again. 0: only with a tap (on a touch screen, or with Tap in the editor’s Screens view).',
      'Después, durante 15 s, y vuelta a empezar. 0: solo con un toque (en una pantalla táctil, o con Tocar en la vista Pantallas del editor).',
      'Dann für 15 s, und wieder von vorn. 0: nur mit einem Tippen (auf einem Touchscreen oder mit „Tippen“ in der Bildschirmansicht des Editors).',
      '然后显示 15 秒，循环往复。0：仅在轻触时显示（触摸屏上，或在编辑器“屏幕”视图中使用“轻触”）。',
      '然後顯示 15 秒，循環往復。0：僅在輕觸時顯示（觸控螢幕上，或在編輯器「螢幕」檢視中使用「輕觸」）。',
    ),
  });

const tapToggle = ({ view }: { view?: unknown }) => ({ view: view === 'answer' ? null : 'answer' });

/* ---------- quote ---------- */

export const quote = defineWidget({
  id: 'quote',
  name: L('Quote of the day', 'Frase del día', 'Zitat des Tages', '每日名言', '每日名言'),
  description: L(
    'Wikiquote’s quote of the day, with its author. In English, the language Wikiquote chooses one in every day.',
    'La frase del día de Wikiquote, con su autor. En inglés, el idioma en que Wikiquote elige una cada día.',
    'Das Zitat des Tages von Wikiquote, mit seinem Autor. Auf Englisch, der Sprache, in der Wikiquote jeden Tag eines auswählt.',
    '维基语录的每日名言及其作者。为英文：维基语录每天都用英文选出一句。',
    '維基語錄的每日名言及其作者。為英文：維基語錄每天都用英文選出一句。',
  ),
  icon: 'quote',
  category: 'info',
  tags: ['quote', 'wikiquote', 'daily'],
  size: { min: { w: 200, h: 90 }, preferred: { w: 480, h: 200 } },
  options: t.object({
    showAuthor: t.boolean({ default: true, label: L('Show the author', 'Mostrar el autor', 'Autor zeigen', '显示作者', '顯示作者') }),
  }),
  intervalMs: HOUR,
  intervalOf: ({ data }: { data: Timed | undefined }) => untilNext(data?.next),
  async fetch(ctx): Promise<Quote & Timed> {
    tidy(ctx.cacheDir, ctx.now);
    const got = await daily(
      ctx.cacheDir,
      'quote-en',
      ctx.now,
      async (asking) => {
        const q = parseQuote(await wikiPage(quoteUrl, ctx.now, ctx.signal, asking));
        if (!q) throw new Error('Wikiquote: no quote in the page');
        return q;
      },
      ctx.signal,
    );
    return timed(got);
  },
  render(g, ctx) {
    const q = ctx.data;
    if (!q) return;
    const { box, theme } = ctx;
    const foot = drawCredit(g, ctx, [`Wikiquote · ${CC}`, 'Wikiquote']);
    const showAuthor = ctx.options.showAuthor && !!q.author;
    const authorSize = Math.round(Math.max(10, Math.min(26, box.h * 0.09)));
    const room = box.h - foot - (showAuthor ? authorSize * 1.6 : 0);
    const { size, lines } = fitText(g, ctx, `“${q.text}”`, box.w, room, theme.fonts.sans, Math.min(88, room / 2));
    const used = lines.length * size * 1.22;
    const top = box.y + Math.max(0, (room - used) / 2);
    drawLines(g, ctx, lines, box.x, top, size, theme.fonts.sans, theme.colors.ink);
    if (showAuthor) {
      const font = { size: authorSize, family: theme.fonts.sans, color: theme.colors.inkDim };
      drawFitted(g, ctx.kit, `— ${q.author}`, box.x, top + used + authorSize * 1.2, box.w, font);
    }
  },
  demo: ({ locale }) => ({ data: demoQuote(locale) }),
});

/* ---------- joke ---------- */

const jokeLanguage = t.enum(['auto', ...JOKE_LANGS] as const, {
  default: 'auto',
  label: L('Language of the jokes', 'Idioma de los chistes', 'Sprache der Witze', '笑话语言', '笑話語言'),
  help: L(
    'JokeAPI has them in English, German and Spanish. Automatic: Kiosko’s language when it is one of those, English otherwise (Chinese ones there are none).',
    'JokeAPI los tiene en inglés, alemán y español. Automático: el idioma de Kiosko si es uno de esos; si no, inglés (en chino no hay).',
    'JokeAPI hat sie auf Englisch, Deutsch und Spanisch. Automatisch: Kioskos Sprache, wenn es eine davon ist, sonst Englisch (chinesische gibt es keine).',
    'JokeAPI 只有英文、德文和西班牙文笑话。自动：若 Kiosko 的语言是其中之一则使用该语言，否则用英文（没有中文笑话）。',
    'JokeAPI 只有英文、德文和西班牙文笑話。自動：若 Kiosko 的語言是其中之一則使用該語言，否則用英文（沒有中文笑話）。',
  ),
  labels: {
    auto: L('Automatic', 'Automático', 'Automatisch', '自动', '自動'),
    en: L('English', 'Inglés', 'Englisch', '英文', '英文'),
    de: L('German', 'Alemán', 'Deutsch', '德文', '德文'),
    es: L('Spanish', 'Español', 'Spanisch', '西班牙文', '西班牙文'),
  },
});

const CATEGORY_NAMES: Record<JokeCategory, Localized> = {
  Programming: L('Programming', 'Programación', 'Programmieren', '编程', '程式設計'),
  Misc: L('Miscellaneous', 'Variados', 'Verschiedenes', '杂项', '雜項'),
  Pun: L('Puns', 'Juegos de palabras', 'Wortspiele', '双关语', '雙關語'),
  Spooky: L('Spooky', 'De miedo', 'Gruselig', '恐怖', '恐怖'),
  Christmas: L('Christmas', 'Navidad', 'Weihnachten', '圣诞', '聖誕'),
};

/** The hint under a hidden answer: on its own line, where a tap is possible or nothing else would show it. */
function drawHint(g: Graphics, ctx: RenderContext<any, any>, y: number, size: number): void {
  const font = { size, family: ctx.theme.fonts.sans, color: ctx.theme.colors.inkFaint };
  drawFitted(g, ctx.kit, ctx.t(tapHint), ctx.box.x, y, ctx.box.w, font);
}

export const joke = defineWidget({
  id: 'joke',
  name: L('Joke of the day', 'Chiste del día', 'Witz des Tages', '每日笑话', '每日笑話'),
  description: L(
    'A joke a day from JokeAPI, family-safe, in English, German or Spanish. A two-part one keeps its punchline for a tap, or for a while later.',
    'Un chiste al día de JokeAPI, apto para todos, en inglés, alemán o español. Si tiene dos partes, guarda el remate para un toque o para un rato después.',
    'Ein Witz am Tag von JokeAPI, familientauglich, auf Englisch, Deutsch oder Spanisch. Bei zweiteiligen kommt die Pointe nach einem Tippen oder etwas später.',
    '每天一则来自 JokeAPI 的笑话，适合全家，有英文、德文或西班牙文。两段式笑话的包袱会在轻触后或稍后揭晓。',
    '每天一則來自 JokeAPI 的笑話，適合全家，有英文、德文或西班牙文。兩段式笑話的笑點會在輕觸後或稍後揭曉。',
  ),
  icon: 'laugh',
  category: 'fun',
  tags: ['joke', 'daily', 'fun'],
  size: { min: { w: 200, h: 90 }, preferred: { w: 480, h: 200 } },
  options: t.object({
    language: jokeLanguage,
    categories: t.list(t.enum(JOKE_CATEGORIES, { labels: CATEGORY_NAMES }), {
      default: ['Programming', 'Misc', 'Pun'],
      label: L('Kinds of jokes', 'Tipos de chistes', 'Arten von Witzen', '笑话类型', '笑話類型'),
      help: L('Always in JokeAPI’s safe mode.', 'Siempre en el modo seguro de JokeAPI.', 'Immer im sicheren Modus von JokeAPI.', '始终使用 JokeAPI 的安全模式。', '始終使用 JokeAPI 的安全模式。'),
    }),
    revealMs: revealMs(45_000),
  }),
  intervalMs: HOUR,
  // Again for the new day, and when the punchline shows or hides by itself.
  intervalOf: ({ data, options }: { data: (Joke & Revealing) | undefined; options: { revealMs: number } }) => {
    const now = Date.now();
    return untilNext(Math.min(data?.next ?? now + HOUR, data?.punchline && options.revealMs ? nextReveal(options.revealMs, now) : Infinity), now);
  },
  async fetch(ctx): Promise<Joke & Revealing> {
    const lang = (ctx.options.language === 'auto' ? ctx.pickLanguage(JOKE_LANGS) : ctx.options.language) as JokeLang;
    const cats = [...ctx.options.categories].sort();
    const got = await daily(
      ctx.cacheDir,
      `joke-${lang}-${cats.join('.')}`,
      ctx.now,
      async () => {
        const { data } = await http.get().json(jokeUrl(lang, cats as JokeCategory[]), { signal: ctx.signal, noCache: true, maxBytes: 64 * 1024 });
        const j = parseJoke(data);
        if (!j) throw new Error('JokeAPI: no joke in its answer');
        return j;
      },
      ctx.signal,
    );
    const j = timed(got);
    return j.punchline && ctx.options.revealMs ? { ...j, shown: revealed(null, ctx.options.revealMs, ctx.now) } : j;
  },
  // Painted again when the data changes: the new day's, or the punchline by itself (see intervalOf).
  redraw: 'never',
  viewMs: 30_000,
  tap: (ctx) => (ctx.data?.punchline ? tapToggle(ctx) : { pass: true }),
  render(g, ctx) {
    const j = ctx.data;
    if (!j) return;
    const { box, theme } = ctx;
    const foot = drawCredit(g, ctx, ['JokeAPI (v2.jokeapi.dev)', 'JokeAPI']);
    const room = box.h - foot;
    if (!j.punchline) {
      const { size, lines } = fitText(g, ctx, j.text, box.w, room, theme.fonts.sans, Math.min(80, room / 2));
      drawLines(g, ctx, lines, box.x, box.y + Math.max(0, (room - lines.length * size * 1.22) / 2), size, theme.fonts.sans, theme.colors.ink);
      return;
    }
    // The setup over the top part, the punchline (or the hint) under it.
    const show = revealed(ctx.view, ctx.options.revealMs, ctx.now);
    const a = fitText(g, ctx, j.text, box.w, room * 0.58, theme.fonts.sans, Math.min(72, room / 3));
    const used = drawLines(g, ctx, a.lines, box.x, box.y, a.size, theme.fonts.sans, theme.colors.ink);
    const rest = room - used - a.size * 0.5;
    if (show) {
      const b = fitText(g, ctx, j.punchline, box.w, rest, theme.fonts.sansBold, Math.min(a.size * 1.1, rest / 1.3));
      drawLines(g, ctx, b.lines, box.x, box.y + used + a.size * 0.5, b.size, theme.fonts.sansBold, theme.colors.accent);
    } else if (ctx.touch || !ctx.options.revealMs) {
      const size = Math.round(Math.max(9, Math.min(18, rest / 2)));
      drawHint(g, ctx, box.y + used + a.size * 0.5 + size, size);
    }
  },
  demo: ({ locale }) => ({ data: demoJoke(locale), options: { revealMs: 0 } }),
});

/* ---------- fact ---------- */

const FACT_LANGS = ['en', 'de'] as const;

export interface Fact {
  text: string;
  lang: 'en' | 'de';
}

export const fact = defineWidget({
  id: 'fact',
  name: L('Did you know…?', '¿Sabías que…?', 'Schon gewusst?', '你知道吗？', '你知道嗎？'),
  description: L(
    'A curious fact a day, from the "Did you know…?" of the English Wikipedia or the "Schon gewusst?" of the German one: things just written there.',
    'Un dato curioso al día, del «Did you know…?» de la Wikipedia en inglés o del «Schon gewusst?» de la alemana: cosas recién escritas allí.',
    'Eine kuriose Tatsache am Tag, aus „Did you know…?“ der englischen oder „Schon gewusst?“ der deutschen Wikipedia: gerade dort Geschriebenes.',
    '每天一条趣闻，来自英文维基百科的“你知道吗？”或德文维基百科的“Schon gewusst?”栏目：都是刚写好的新条目。',
    '每天一條趣聞，來自英文維基百科的「你知道嗎？」或德文維基百科的「Schon gewusst?」欄目：都是剛寫好的新條目。',
  ),
  icon: 'lightbulb',
  category: 'info',
  tags: ['fact', 'wikipedia', 'daily', 'trivia'],
  size: { min: { w: 200, h: 90 }, preferred: { w: 480, h: 200 } },
  options: t.object({
    language: t.enum(['auto', ...FACT_LANGS] as const, {
      default: 'auto',
      label: L('From the Wikipedia in', 'De la Wikipedia en', 'Aus der Wikipedia auf', '来自哪种语言的维基百科', '來自哪種語言的維基百科'),
      help: L(
        'English or German, the two that pick such facts every day in a form the plugin can read. Automatic: German in German, English otherwise.',
        'Inglés o alemán, las dos que eligen datos así cada día de una forma que el plugin puede leer. Automático: alemán en alemán; si no, inglés.',
        'Englisch oder Deutsch, die beiden, die jeden Tag solche Fakten in einer für das Plugin lesbaren Form auswählen. Automatisch: Deutsch auf Deutsch, sonst Englisch.',
        '英文或德文：只有这两种维基百科每天以插件能读取的形式挑选此类趣闻。自动：界面为德文时用德文，否则用英文。',
        '英文或德文：只有這兩種維基百科每天以外掛能讀取的形式挑選此類趣聞。自動：介面為德文時用德文，否則用英文。',
      ),
      labels: { auto: L('Automatic', 'Automático', 'Automatisch', '自动', '自動'), en: L('English', 'Inglés', 'Englisch', '英文', '英文'), de: L('German', 'Alemán', 'Deutsch', '德文', '德文') },
    }),
  }),
  intervalMs: HOUR,
  intervalOf: ({ data }: { data: Timed | undefined }) => untilNext(data?.next),
  async fetch(ctx): Promise<Fact & Timed> {
    const lang = (ctx.options.language === 'auto' ? ctx.pickLanguage(FACT_LANGS) : ctx.options.language) as 'en' | 'de';
    const got = await daily(
      ctx.cacheDir,
      `fact-${lang}`,
      ctx.now,
      async (asking) => {
        const facts = parseFacts(lang, await wikiPage((day) => factUrl(lang, day), ctx.now, ctx.signal, asking));
        if (!facts.length) throw new Error('Wikipedia: no facts in the page');
        return { text: facts[hash(localDay(ctx.now)) % facts.length]!, lang };
      },
      ctx.signal,
    );
    return timed(got);
  },
  render(g, ctx) {
    const f = ctx.data;
    if (!f) return;
    const { box, theme } = ctx;
    const foot = drawCredit(g, ctx, [`Wikipedia (${f.lang}) · ${CC}`, 'Wikipedia']);
    const head = drawHead(g, ctx, f.lang === 'de' ? 'Schon gewusst?' : 'Did you know…');
    const room = box.h - foot - head;
    const { size, lines } = fitText(g, ctx, f.text, box.w, room, theme.fonts.sans, Math.min(80, room / 2));
    drawLines(g, ctx, lines, box.x, box.y + head + Math.max(0, (room - lines.length * size * 1.22) / 2), size, theme.fonts.sans, theme.colors.ink);
  },
  demo: ({ locale }) => ({ data: demoFact(locale) }),
});

/* ---------- word ---------- */

const POS: Record<string, Localized> = {
  n: L('noun', 'sustantivo', 'Substantiv', '名词', '名詞'),
  v: L('verb', 'verbo', 'Verb', '动词', '動詞'),
  adj: L('adjective', 'adjetivo', 'Adjektiv', '形容词', '形容詞'),
  adv: L('adverb', 'adverbio', 'Adverb', '副词', '副詞'),
  interj: L('interjection', 'interjección', 'Interjektion', '感叹词', '感嘆詞'),
  phrase: L('phrase', 'locución', 'Wendung', '短语', '片語'),
  prep: L('preposition', 'preposición', 'Präposition', '介词', '介詞'),
  pron: L('pronoun', 'pronombre', 'Pronomen', '代词', '代名詞'),
  conj: L('conjunction', 'conjunción', 'Konjunktion', '连词', '連接詞'),
};

export const word = defineWidget({
  id: 'word',
  name: L('Word of the day', 'Palabra del día', 'Wort des Tages', '每日一词', '每日一詞'),
  description: L(
    'Wiktionary’s English word of the day, with what kind of word it is and its first meaning, in English: for whoever is learning it.',
    'La palabra del día de Wiktionary en inglés, con su categoría y su primera acepción, en inglés: para quien lo está aprendiendo.',
    'Das englische Wort des Tages von Wiktionary, mit Wortart und erster Bedeutung, auf Englisch: für alle, die es lernen.',
    '维基词典的每日英文单词，附词性和第一个释义（英文），适合学习英语的人。',
    '維基詞典的每日英文單字，附詞性和第一個釋義（英文），適合學習英語的人。',
  ),
  icon: 'book-a',
  category: 'info',
  tags: ['word', 'wiktionary', 'english', 'learning', 'daily'],
  size: { min: { w: 200, h: 90 }, preferred: { w: 480, h: 200 } },
  options: t.object({}),
  intervalMs: HOUR,
  intervalOf: ({ data }: { data: Timed | undefined }) => untilNext(data?.next),
  async fetch(ctx): Promise<Word & Timed> {
    const got = await daily(
      ctx.cacheDir,
      'word-en',
      ctx.now,
      async (asking) => {
        const w = parseWord(await wikiPage(wordUrl, ctx.now, ctx.signal, asking));
        if (!w) throw new Error('Wiktionary: no word in the page');
        return w;
      },
      ctx.signal,
    );
    return timed(got);
  },
  render(g, ctx) {
    const w = ctx.data;
    if (!w) return;
    const { box, kit, theme } = ctx;
    const foot = drawCredit(g, ctx, [`Wiktionary · ${CC}`, 'Wiktionary']);
    const room = box.h - foot;
    const wordSize = Math.round(Math.min(kit.fitSize(g, w.word, box.w * 0.9, { size: Math.min(72, room * 0.34), family: theme.fonts.sansBold }, 12), room * 0.34));
    drawFitted(g, kit, w.word, box.x, box.y + wordSize * 0.9, box.w, { size: wordSize, family: theme.fonts.sansBold, color: theme.colors.ink });
    let y = box.y + wordSize * 1.15;
    const pos = POS[w.pos];
    if (pos) {
      const s = Math.round(Math.max(9, wordSize * 0.36));
      drawFitted(g, kit, ctx.t(pos), box.x, y + s, box.w, { size: s, family: theme.fonts.sans, color: theme.colors.accent, smallCaps: true, tracking: 0.5 });
      y += s * 1.6;
    }
    const left = box.y + room - y;
    const { size, lines } = fitText(g, ctx, w.definition, box.w, left, theme.fonts.sans, Math.min(32, left / 1.5));
    drawLines(g, ctx, lines, box.x, y, size, theme.fonts.sans, theme.colors.inkDim);
  },
  demo: ({ locale }) => ({ data: demoWord(locale) }),
});

/* ---------- trivia ---------- */

const TRIVIA_NAMES: Record<TriviaCategory, Localized> = {
  any: L('Any', 'Cualquiera', 'Beliebig', '任意', '任意'),
  general: L('General knowledge', 'Cultura general', 'Allgemeinwissen', '常识', '常識'),
  books: L('Books', 'Libros', 'Bücher', '书籍', '書籍'),
  film: L('Film', 'Cine', 'Film', '电影', '電影'),
  music: L('Music', 'Música', 'Musik', '音乐', '音樂'),
  science: L('Science and nature', 'Ciencia y naturaleza', 'Wissenschaft und Natur', '科学与自然', '科學與自然'),
  computers: L('Computers', 'Informática', 'Computer', '计算机', '電腦'),
  maths: L('Mathematics', 'Matemáticas', 'Mathematik', '数学', '數學'),
  sports: L('Sports', 'Deportes', 'Sport', '体育', '體育'),
  geography: L('Geography', 'Geografía', 'Geografie', '地理', '地理'),
  history: L('History', 'Historia', 'Geschichte', '历史', '歷史'),
  animals: L('Animals', 'Animales', 'Tiere', '动物', '動物'),
};

export const trivia = defineWidget({
  id: 'trivia',
  name: L('Question of the day', 'Pregunta del día', 'Frage des Tages', '每日一问', '每日一問'),
  description: L(
    'A quiz question a day from the Open Trivia Database, with its choices; the answer comes after a tap, or by itself after a while. In English, its only language.',
    'Una pregunta de concurso al día de Open Trivia Database, con sus opciones; la respuesta sale tras un toque, o sola al cabo de un rato. En inglés, su único idioma.',
    'Eine Quizfrage am Tag aus der Open Trivia Database, mit Antwortmöglichkeiten; die Lösung kommt nach einem Tippen oder nach einer Weile von selbst. Auf Englisch, ihrer einzigen Sprache.',
    '每天一道来自 Open Trivia Database 的问答题及选项；答案在轻触后或稍后自动显示。仅有英文。',
    '每天一道來自 Open Trivia Database 的問答題及選項；答案在輕觸後或稍後自動顯示。僅有英文。',
  ),
  icon: 'circle-help',
  category: 'fun',
  tags: ['trivia', 'quiz', 'question', 'daily'],
  size: { min: { w: 220, h: 110 }, preferred: { w: 480, h: 240 } },
  options: t.object({
    category: t.enum(Object.keys(TRIVIA_CATEGORIES) as TriviaCategory[], { default: 'general', label: L('Topic', 'Tema', 'Thema', '主题', '主題'), labels: TRIVIA_NAMES }),
    difficulty: t.enum(['any', 'easy', 'medium', 'hard'] as const, {
      default: 'any',
      label: L('Difficulty', 'Dificultad', 'Schwierigkeit', '难度', '難度'),
      labels: {
        any: L('Any', 'Cualquiera', 'Beliebig', '任意', '任意'),
        easy: L('Easy', 'Fácil', 'Leicht', '简单', '簡單'),
        medium: L('Medium', 'Media', 'Mittel', '中等', '中等'),
        hard: L('Hard', 'Difícil', 'Schwer', '困难', '困難'),
      },
    }),
    revealMs: revealMs(45_000),
  }),
  intervalMs: HOUR,
  // Again for the new day, and when the answer shows or hides by itself.
  intervalOf: ({ data, options }: { data: (Question & Revealing) | undefined; options: { revealMs: number } }) => {
    const now = Date.now();
    return untilNext(Math.min(data?.next ?? now + HOUR, options.revealMs ? nextReveal(options.revealMs, now) : Infinity), now);
  },
  async fetch(ctx): Promise<Question & Revealing> {
    const { category, difficulty } = ctx.options;
    const got = await daily(
      ctx.cacheDir,
      `trivia-${category}-${difficulty}`,
      ctx.now,
      async () => {
        const { data } = await http.get().json(triviaUrl(category as TriviaCategory, difficulty as Difficulty), { signal: ctx.signal, noCache: true, maxBytes: 64 * 1024 });
        const q = parseQuestion(data);
        if (!q) throw new Error('Open Trivia DB: no question in its answer');
        return q;
      },
      ctx.signal,
    );
    const q = timed(got);
    return ctx.options.revealMs ? { ...q, shown: revealed(null, ctx.options.revealMs, ctx.now) } : q;
  },
  // Painted again when the data changes: the new day's, or the answer by itself (see intervalOf).
  redraw: 'never',
  viewMs: 30_000,
  tap: tapToggle,
  render(g, ctx) {
    const q = ctx.data;
    if (!q) return;
    const { box, kit, theme } = ctx;
    const foot = drawCredit(g, ctx, [`Open Trivia DB · ${CC}`, 'Open Trivia DB']);
    const show = revealed(ctx.view, ctx.options.revealMs, ctx.now);
    const room = box.h - foot;
    const hint = !show && (ctx.touch || !ctx.options.revealMs);
    const hs = Math.round(Math.max(9, Math.min(18, room * 0.07)));
    const avail = room - (hint ? hs * 1.5 : 0);
    // The choices, two a row when they fit, under the question; the block centred.
    const n = q.answers.length;
    const cols = n > 2 && box.w >= 300 ? 2 : 1;
    const rows = Math.ceil(n / cols);
    const qa = fitText(g, ctx, q.question, box.w, avail * 0.5, theme.fonts.sans, Math.min(64, avail / 4));
    const qh = qa.lines.length * qa.size * 1.22;
    const gap = qa.size * 0.35;
    const rowH = Math.min((avail - qh - gap) / rows, qa.size * 1.5);
    let size = Math.round(Math.max(9, Math.min(qa.size * 0.9, rowH * 0.72)));
    // A little smaller rather than cut, down to two thirds: each choice in its column, measured in
    // bold as the right one is drawn.
    const labels = q.answers.map((a, i) => (q.boolean ? a : `${String.fromCharCode(65 + i)}  ${a}`));
    const roomAt = (s: number) => box.w / cols - Math.ceil(s * 0.9) - 6;
    const least = Math.max(9, Math.round(size * 0.66));
    while (size > least && labels.some((l) => kit.measureTracked(g, l, { size, family: theme.fonts.sansBold }) > roomAt(size))) size--;
    const top = box.y + Math.max(0, (avail - qh - gap - rows * rowH) / 2);
    drawLines(g, ctx, qa.lines, box.x, top, qa.size, theme.fonts.sans, theme.colors.ink);
    const first = top + qh + gap;
    // A gutter before each choice, where the tick goes.
    const gutter = Math.ceil(size * 0.9);
    labels.forEach((label, i) => {
      const x = box.x + (i % cols) * (box.w / cols) + gutter;
      const y = first + Math.floor(i / cols) * rowH + size;
      const right = show && i === q.correct;
      const font = { size, family: right ? theme.fonts.sansBold : theme.fonts.sans, color: !show ? theme.colors.inkDim : right ? theme.colors.ok : theme.colors.inkFaint };
      kit.drawTracked(g, kit.truncate(g, label, box.w / cols - gutter - 6, font), x, y, font);
      if (right) {
        // A tick, drawn: the fonts have no symbols.
        g.save();
        g.strokeStyle = theme.colors.ok;
        g.lineWidth = Math.max(1.5, size / 8);
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(x - size * 0.8, y - size * 0.35);
        g.lineTo(x - size * 0.55, y - size * 0.1);
        g.lineTo(x - size * 0.2, y - size * 0.7);
        g.stroke();
        g.restore();
      }
    });
    if (hint) drawHint(g, ctx, Math.min(first + rows * rowH + hs * 1.3, box.y + room - hs * 0.3), hs);
  },
  demo: ({ locale }) => ({ data: demoQuestion(locale), options: { revealMs: 0 } }),
});
