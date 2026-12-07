import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jokeUrl, parseJoke } from './jokes.ts';
import { fixtureJson } from './test-helpers.ts';

test('always JokeAPI’s safe mode, with the flags a family panel doesn’t want left out', () => {
  const u = new URL(jokeUrl('de', ['Pun', 'Programming']));
  assert.equal(u.host, 'v2.jokeapi.dev');
  assert.equal(u.pathname, '/joke/Pun,Programming');
  assert.equal(u.searchParams.get('lang'), 'de');
  assert.ok(u.searchParams.has('safe-mode'));
  assert.deepEqual(u.searchParams.get('blacklistFlags')!.split(',').sort(), ['explicit', 'nsfw', 'political', 'racist', 'religious', 'sexist']);
  assert.match(jokeUrl('en', []), /\/joke\/Programming,Misc,Pun\?/);
});

test('the jokes JokeAPI gave in English, German and Spanish: one-liners and two-part ones', () => {
  for (const lang of ['en', 'de', 'es']) {
    const two = parseJoke(fixtureJson(`jokeapi-${lang}-twopart.json`))!;
    assert.ok(two.text.length > 5 && two.punchline!.length > 2, lang);
    const one = parseJoke(fixtureJson(`jokeapi-${lang}-single.json`))!;
    assert.equal(one.punchline, undefined, lang);
    assert.ok(one.text.length > 10, lang);
  }
  assert.equal(parseJoke(fixtureJson('jokeapi-en-twopart.json'))!.punchline, 'Because it had two banks.');
});

test('no joke from an error, nor from one JokeAPI doesn’t call safe or has a flag', () => {
  const good = fixtureJson('jokeapi-en-twopart.json') as Record<string, unknown>;
  assert.equal(parseJoke({ error: true, message: 'No matching joke found' }), null);
  assert.equal(parseJoke({ ...good, safe: false }), null);
  assert.equal(parseJoke({ ...good, flags: { ...(good.flags as object), political: true } }), null);
  assert.equal(parseJoke(null), null);
});
