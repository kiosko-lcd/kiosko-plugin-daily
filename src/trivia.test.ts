import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixtureJson } from './test-helpers.ts';
import { parseQuestion, triviaUrl } from './trivia.ts';

test('one question, URL-encoded, of a topic and a difficulty (or any)', () => {
  assert.equal(triviaUrl('film', 'medium'), 'https://opentdb.com/api.php?amount=1&encode=url3986&category=11&difficulty=medium');
  assert.equal(triviaUrl('any', 'any'), 'https://opentdb.com/api.php?amount=1&encode=url3986');
});

test('a multiple-choice question as Open Trivia DB gave it: decoded, its choices in a fixed order, the right one known', () => {
  const q = parseQuestion(fixtureJson('opentdb-multiple.json'))!;
  assert.equal(q.question, 'Who did the score to the original Blade Runner?');
  assert.equal(q.answers.length, 4);
  assert.equal(q.answers[q.correct], 'Vangelis');
  assert.deepEqual([...q.answers].sort(), ['Enya', 'Kitaro', 'Vangelis', 'Yanni']);
  assert.equal(q.category, 'Film');
  assert.equal(q.boolean, false);
  // The same order every time, for every screen.
  assert.deepEqual(parseQuestion(fixtureJson('opentdb-multiple.json'))!.answers, q.answers);
});

test('a true-or-false one: True then False', () => {
  const q = parseQuestion(fixtureJson('opentdb-boolean.json'))!;
  assert.deepEqual(q.answers, ['True', 'False']);
  assert.equal(q.correct, 0);
  assert.equal(q.boolean, true);
  assert.match(q.question, /^Gordon Freeman/);
});

test('no question from an answer without one (codes 1 to 5)', () => {
  assert.equal(parseQuestion({ response_code: 1, results: [] }), null);
  assert.equal(parseQuestion({ response_code: 5 }), null);
  assert.equal(parseQuestion(undefined), null);
});
