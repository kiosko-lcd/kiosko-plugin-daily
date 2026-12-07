/**
 * What the gallery, the store and docs/ show: written for Kiosko, in the
 * language each source has (a Wikiquote quote, a Wiktionary word and an
 * Open Trivia question are in English everywhere, as they will be on the
 * panel; jokes in English, German or Spanish; facts in English or German).
 */
import type { Fact } from './widgets.ts';
import type { Joke } from './jokes.ts';
import type { Question } from './trivia.ts';
import type { Quote, Word } from './wiki.ts';

const base = (locale: string) => locale.toLowerCase().split('-')[0];

/** Benjamin Franklin, Poor Richard's Almanack (1748): long in the public domain. */
export const demoQuote = (_locale: string): Quote => ({ text: 'Lost time is never found again.', author: 'Benjamin Franklin' });

export function demoJoke(locale: string): Joke {
  switch (base(locale)) {
    case 'es':
      return { text: '¿Qué le dice un bit a otro bit?', punchline: 'Nos vemos en el bus.', id: 'demo-es' };
    case 'de':
      return { text: 'Was macht ein Pirat am Computer?', punchline: 'Er drückt die Enter-Taste.', id: 'demo-de' };
    default:
      return { text: 'Why do programmers prefer dark mode?', punchline: 'Because light attracts bugs.', id: 'demo-en' };
  }
}

export const demoFact = (locale: string): Fact =>
  base(locale) === 'de'
    ? { text: '… dass der Eiffelturm im Sommer durch die Wärme bis zu 15 Zentimeter höher ist?', lang: 'de' }
    : { text: '… that the Eiffel Tower is up to 15 centimetres taller in summer, as its iron expands in the heat?', lang: 'en' };

export const demoWord = (_locale: string): Word => ({ word: 'petrichor', pos: 'n', definition: 'The pleasant, earthy smell of the ground when rain falls after a long dry spell.' });

export const demoQuestion = (_locale: string): Question => ({
  question: 'Which planet of the Solar System has the most known moons?',
  answers: ['Jupiter', 'Saturn', 'Uranus', 'Neptune'],
  correct: 1,
  category: 'Science & Nature',
  difficulty: 'easy',
  boolean: false,
});
