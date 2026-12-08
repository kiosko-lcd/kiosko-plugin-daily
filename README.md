# kiosko-plugin-daily

One of each a day on the panel: a **quote** (Wikiquote), a **joke** (JokeAPI, family-safe), a **curious fact** (Wikipedia's "Did you know…?"), an **English word** with its meaning (Wiktionary) and a **quiz question** whose answer comes after a tap or a while (Open Trivia DB). Each in the languages its source has, said in each widget. No key, no account.

A plugin for [Kiosko](https://github.com/kiosko-lcd/kiosko), the widget mosaic for small USB LCD panels.

![The question of the day on a 1920×462 bar, its answer showing](docs/trivia-bar.png)

## Install

In Kiosko, **Plugins → Install from npm** → `kiosko-plugin-daily`, then restart Kiosko. Or from a terminal:

```sh
npm install --prefix ~/.config/kiosko/plugins kiosko-plugin-daily
```

(macOS: `~/Library/Application Support/Kiosko/plugins`, Windows: `%APPDATA%\Kiosko\plugins`.)

## Requirements

Nothing to sign up for: internet access to the sources of the widgets you use.

## What it does on your machine

- **Internet**: `en.wikiquote.org`, `en.wiktionary.org`, `en.wikipedia.org` and `de.wikipedia.org` (their API, one page each), `v2.jokeapi.dev` and `opentdb.com`. Only the sources of the widgets on your screens, and only while they can be seen. Nothing about you is sent: the requests name the plugin and Kiosko, nothing else.
- **Once a day**: what each widget shows today is asked once, a minute after local midnight, and kept, so a restart, a second screen or a second tile with the same options asks nothing (two tiles asking at once share one request). A wiki whose page for today isn't written yet (your day starts before its own) shows yesterday's meanwhile and is asked again every 20 minutes until it is. A source that fails keeps yesterday's text on the tile, or says why on a new install, and is asked again in 20 minutes, then twice as long after each failure up to 6 hours; one that answers 429 or 503 is left alone as long as it says. In between, nothing is asked and the tile isn't painted again: the joke's punchline and the question's answer are painted only when they show or hide.
- **Files**: only in its cache folder (RAM on Linux): one small file per widget and options, forgotten after a week unused. Nothing in its data folder.

## Widgets

Each widget credits its source at its foot (`Wikiquote · CC BY-SA 4.0`; just the name on a small tile). The texts are big: as big as the tile lets them be, without cutting a word.

### Quote of the day — `daily/quote`

Wikiquote's quote of the day, with its author. **In English**, the language Wikiquote chooses one in every day. Option: show the author (on).

![Quote of the day](docs/quote.png) ![On a Kindle page, in the e-ink theme](docs/quote-kindle.png)

### Joke of the day — `daily/joke`

A joke a day from JokeAPI, always in its safe mode and without the jokes it flags as NSFW, religious, political, racist, sexist or explicit. A two-part joke keeps its punchline for later: **a tap** shows it (on a touch screen, or with **Tap** in the editor's Screens view), or it shows **by itself** after a while.

| Option | |
|---|---|
| Language of the jokes | Automatic (Kiosko's language when JokeAPI has it, English otherwise), English, German or Spanish. JokeAPI has none in Chinese. |
| Kinds of jokes | Programming, miscellaneous and puns (default); also spooky and Christmas ones. |
| Show the answer by itself after | 45 s (then 15 s of punchline, and again). 0: only with a tap. |

![A joke, its punchline waiting for a tap](docs/joke.png)

### Did you know…? — `daily/fact`

A curious fact a day, from the "Did you know…?" of the English Wikipedia or the "Schon gewusst?" of the German one: hooks of articles just written there, one of the day's, the same all day. Option: from the Wikipedia in English or German (automatic: German in German, English otherwise); the other Wikipedias don't publish theirs in a form the plugin can read.

![Schon gewusst?](docs/fact.png)

### Word of the day — `daily/word`

Wiktionary's English word of the day, what kind of word it is (in your language) and its first meaning (**in English**): for whoever is learning it.

![Word of the day](docs/word.png)

### Question of the day — `daily/trivia`

A quiz question a day from the Open Trivia Database, with its choices (A to D, or true and false). The right one is picked out after **a tap**, or **by itself** after a while. **In English**, its only language.

| Option | |
|---|---|
| Topic | General knowledge (default), any, books, film, music, science and nature, computers, mathematics, sports, geography, history or animals. |
| Difficulty | Any (default), easy, medium or hard. |
| Show the answer by itself after | 45 s (then 15 s of answer, and again). 0: only with a tap. |

![Question of the day](docs/trivia.png)

The pictures above are the samples the gallery and the store show too, written for Kiosko. Several widgets in one tile take turns.

## The sources, and why these

Only sources whose licences let their texts be shown with a credit, and that offer them through an interface meant for it; each licence was read on its site (see NOTICE):

| Source | Licence | Languages | Read from |
|---|---|---|---|
| [Wikiquote](https://en.wikiquote.org/wiki/Wikiquote:Quote_of_the_day) | CC BY-SA 4.0 | English | MediaWiki API |
| [Wiktionary](https://en.wiktionary.org/wiki/Wiktionary:Word_of_the_day) | CC BY-SA 4.0 | English | MediaWiki API |
| [Wikipedia](https://en.wikipedia.org/wiki/Template:Did_you_know) | CC BY-SA 4.0 | English, German | MediaWiki API |
| [JokeAPI](https://v2.jokeapi.dev) | MIT | English, German, Spanish | its JSON API |
| [Open Trivia DB](https://opentdb.com) | CC BY-SA 4.0 | English | its JSON API |

None of their texts is translated: a widget shows the text as its source wrote it. What a widget of this plugin doesn't do, others do: a compliment or a word of encouragement is **mirror**'s, and what happened on this day is **mirror**'s "On this day".

## Tested against

- **The real sources**, on 6 and 7 December 2026: two quotes and two words of the day, the hooks of "Did you know…?" and of Monday's "Schon gewusst?", six jokes in three languages and two quiz questions, recorded in `src/fixtures` (`scripts/capture.ts`) and read by the tests: the wikitext turned into plain text (links, templates, comments, poems' line breaks), the first sense of a word, the hooks without their picture notes, unsafe or flagged jokes left out, decoded questions with their choices in a fixed order, yesterday's page when today's isn't written yet, one request a day, a source down.
- **A Kiosko 0.2.29 sandbox**, live, isolated in its own process: the five widgets with the sources' answers of 7 December 2026, and a tap showing the punchline and the answer.

## Development

```sh
npm test                                          # the tests, on the recorded answers
npm run check                                     # types
node --conditions=source scripts/screenshots.ts   # docs/*.png from the samples
node --conditions=source scripts/capture.ts       # record the answers again (twelve requests)
```

## License

MIT. The texts are their sources', under the licences above; the recorded answers in `src/fixtures` are theirs too (see NOTICE).
