/**
 * One of each a day: a quote, a joke, a curious fact, a word to learn and a
 * quiz question, from sources whose licences let them be shown with a
 * credit (Wikiquote, Wikipedia, Wiktionary, JokeAPI, Open Trivia DB). Each
 * is asked once a day and kept, so a restart or a second screen asks nothing.
 */
import { definePlugin } from '@kiosko/sdk';
import { L, LANGUAGES } from './i18n.ts';
import { JOKE_HOST } from './jokes.ts';
import { TRIVIA_HOST } from './trivia.ts';
import { VERSION } from './version.ts';
import { WIKI_HOSTS } from './wiki.ts';
import { fact, joke, quote, trivia, word } from './widgets.ts';

export { fact, joke, quote, trivia, word } from './widgets.ts';

export default definePlugin({
  id: 'daily',
  name: L('Of the day', 'Del día', 'Des Tages', '每日', '每日'),
  version: VERSION,
  description: L(
    'One of each a day: a quote (Wikiquote), a joke (JokeAPI, family-safe), a curious fact (Wikipedia’s “Did you know…?”), an English word with its meaning (Wiktionary) and a quiz question whose answer comes after a tap or a while (Open Trivia DB). Each in the languages its source has, said in each option. No key, no account.',
    'Uno de cada al día: una frase (Wikiquote), un chiste (JokeAPI, apto para todos), un dato curioso (el «¿Sabías que…?» de Wikipedia), una palabra en inglés con su significado (Wiktionary) y una pregunta de concurso cuya respuesta sale tras un toque o al cabo de un rato (Open Trivia DB). Cada uno en los idiomas que tiene su fuente, dicho en cada opción. Sin clave ni cuenta.',
    'Eins von jedem am Tag: ein Zitat (Wikiquote), ein Witz (JokeAPI, familientauglich), eine kuriose Tatsache („Schon gewusst?“ der Wikipedia), ein englisches Wort mit Bedeutung (Wiktionary) und eine Quizfrage, deren Antwort nach einem Tippen oder nach einer Weile kommt (Open Trivia DB). Jeweils in den Sprachen der Quelle, in jeder Option angegeben. Ohne Schlüssel, ohne Konto.',
    '每天各一：一句名言（维基语录）、一则笑话（JokeAPI，适合全家）、一条趣闻（维基百科“你知道吗？”）、一个英文单词及释义（维基词典），以及一道问答题，答案在轻触后或稍后揭晓（Open Trivia DB）。各自使用其来源提供的语言，每个选项中都有说明。无需密钥或账号。',
    '每天各一：一句名言（維基語錄）、一則笑話（JokeAPI，適合全家）、一條趣聞（維基百科「你知道嗎？」）、一個英文單字及釋義（維基詞典），以及一道問答題，答案在輕觸後或稍後揭曉（Open Trivia DB）。各自使用其來源提供的語言，每個選項中都有說明。無需金鑰或帳號。',
  ),
  author: 'Loksly',
  license: 'MIT',
  homepage: 'https://github.com/kiosko-lcd/kiosko-plugin-daily#readme',
  repository: 'https://github.com/kiosko-lcd/kiosko-plugin-daily',
  icon: 'sun',
  sdk: '^0.2.24',
  platforms: ['linux', 'darwin', 'win32'],
  languages: LANGUAGES,
  // The four wikis' API, JokeAPI and Open Trivia DB. Nothing else.
  permissions: { network: [...WIKI_HOSTS, JOKE_HOST, TRIVIA_HOST] },
  resources: {
    memoryMb: 30,
    cpu: 'low',
    note: L(
      'Only text: what each widget shows today is kept in a small file of its cache folder.',
      'Solo texto: lo que enseña hoy cada widget se guarda en un fichero pequeño de su carpeta de caché.',
      'Nur Text: was jedes Widget heute zeigt, liegt in einer kleinen Datei seines Cache-Ordners.',
      '只有文字：每个小组件当天显示的内容保存在缓存文件夹中的一个小文件里。',
      '只有文字：每個小工具當天顯示的內容保存在快取資料夾中的一個小檔案裡。',
    ),
  },
  widgets: [quote, joke, fact, word, trivia],
});
