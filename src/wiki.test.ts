import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixtureJson } from './test-helpers.ts';
import { factUrl, parseFacts, parseQuote, parseWord, plainOf, quoteUrl, wikitextOf, wordUrl } from './wiki.ts';

const text = (name: string) => wikitextOf(fixtureJson(name))!;
const noMarkup = (s: string) => assert.doesNotMatch(s, /\[\[|\]\]|\{\{|\}\}|''|<\/?[a-z]|&[a-z]+;/i, s);

test('the pages of the day, by date: Wikiquote, Wiktionary, and the German facts of the weekday', () => {
  assert.equal(quoteUrl('2026-12-07'), 'https://en.wikiquote.org/w/api.php?action=parse&page=Wikiquote%3AQuote_of_the_day%2FDecember_7%2C_2026&prop=wikitext&format=json&formatversion=2&redirects=1');
  assert.match(wordUrl('2026-12-07'), /en\.wiktionary\.org\/.*page=Wiktionary%3AWord_of_the_day%2F2026%2FDecember_7&/);
  assert.match(factUrl('de', '2026-12-07'), /de\.wikipedia\.org\/.*Schon_gewusst%2FMontag&/);
  assert.match(factUrl('de', '2026-12-13'), /Schon_gewusst%2FSonntag&/);
  assert.match(factUrl('en', '2026-12-07'), /en\.wikipedia\.org\/.*Template%3ADid_you_know&/);
});

test('a page not written yet is no text (the widget asks for yesterday’s)', () => {
  assert.equal(wikitextOf({ error: { code: 'missingtitle' } }), null);
  assert.equal(wikitextOf(null), null);
  assert.equal(typeof text('wikiquote-2026-12-07.json'), 'string');
});

test('the quote of the day, as Wikiquote wrote it on 6 and 7 December 2026, in plain text with its author', () => {
  const a = parseQuote(text('wikiquote-2026-12-07.json'))!;
  assert.equal(a.author, 'Willa Cather');
  assert.match(a.text, /^In the course of/);
  noMarkup(a.text);
  const b = parseQuote(text('wikiquote-2026-12-06.json'))!;
  assert.equal(b.author, 'Joyce Kilmer');
  noMarkup(b.text);
  // A poem keeps its lines.
  assert.ok(b.text.includes('\n'), b.text);
  assert.equal(parseQuote('nothing here'), null);
});

test('the word of the day: the word, what kind it is and its first sense, without the sub-senses', () => {
  const a = parseWord(text('wiktionary-2026-12-06.json'))!;
  assert.equal(a.word, 'shamash');
  assert.equal(a.pos, 'n');
  assert.match(a.definition, /^A sexton or warden of a synagogue\.?$/);
  const b = parseWord(text('wiktionary-2026-12-07.json'))!;
  assert.equal(b.word, 'archisynagogue');
  assert.match(b.definition, /^The head of a synagogue/);
  noMarkup(b.definition);
  assert.equal(parseWord('{{WOTD|}}'), null);
});

test('Did you know: the hooks of the English page, each a question starting with “… that”', () => {
  const en = parseFacts('en', text('dyk-en.json'));
  assert.ok(en.length >= 3, `${en.length}`);
  for (const f of en) {
    assert.match(f, /^… that .+\?$/);
    assert.doesNotMatch(f, /\(pictured\)/);
    noMarkup(f);
  }
});

test('Schon gewusst: the German hooks of the weekday’s page, without the picture’s note', () => {
  const de = parseFacts('de', text('dyk-de-montag.json'));
  assert.ok(de.length >= 2, `${de.length}`);
  for (const f of de) {
    assert.doesNotMatch(f, /im Bild/);
    assert.ok(f.split(' ').length >= 5, f);
    noMarkup(f);
  }
});

test('plain text from wikitext: links, templates, comments and entities', () => {
  assert.equal(plainOf("[[Foo|bar]] and [[baz]] <!-- x -->''quux''&nbsp;!"), 'bar and baz quux !');
  assert.equal(plainOf('{{l|en|word}} in 50 {{B.C.E.}}<ref>a note</ref>'), 'word in 50 BCE');
  assert.equal(plainOf('a<br/>b'), 'a\nb');
});
