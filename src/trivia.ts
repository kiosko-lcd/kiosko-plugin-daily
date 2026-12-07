/**
 * A question from the Open Trivia Database (https://opentdb.com, CC BY-SA
 * 4.0), in English, the only language it has. Asked with `encode=url3986`,
 * so nothing has to be guessed about its HTML entities.
 */
export const TRIVIA_HOST = 'opentdb.com';

/** Its categories, by number, as the editor offers them. */
export const TRIVIA_CATEGORIES = {
  any: 0,
  general: 9,
  books: 10,
  film: 11,
  music: 12,
  science: 17,
  computers: 18,
  maths: 19,
  sports: 21,
  geography: 22,
  history: 23,
  animals: 27,
} as const;
export type TriviaCategory = keyof typeof TRIVIA_CATEGORIES;
export type Difficulty = 'any' | 'easy' | 'medium' | 'hard';

export function triviaUrl(category: TriviaCategory, difficulty: Difficulty): string {
  const c = TRIVIA_CATEGORIES[category] ?? 0;
  return `https://${TRIVIA_HOST}/api.php?amount=1&encode=url3986${c ? `&category=${c}` : ''}${difficulty !== 'any' ? `&difficulty=${difficulty}` : ''}`;
}

export interface Question {
  question: string;
  /** The choices, in a fixed order made from the question (the right one is not always first). */
  answers: string[];
  correct: number;
  category: string;
  difficulty: string;
  /** True or false questions. */
  boolean: boolean;
}

const dec = (s: unknown) => {
  try {
    return decodeURIComponent(String(s ?? '')).trim();
  } catch {
    return String(s ?? '').trim();
  }
};

/** FNV-1a: the same order for the same question everywhere. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/** The question of an answer (`response_code` 0), or null. */
export function parseQuestion(j: unknown): Question | null {
  const a = j as { response_code?: number; results?: Record<string, unknown>[] };
  const r = a?.response_code === 0 ? a.results?.[0] : undefined;
  if (!r) return null;
  const question = dec(r.question);
  const right = dec(r.correct_answer);
  const wrong = Array.isArray(r.incorrect_answers) ? r.incorrect_answers.map(dec) : [];
  if (!question || !right) return null;
  const boolean = r.type === 'boolean';
  let answers: string[];
  if (boolean) answers = ['True', 'False'];
  else {
    answers = [right, ...wrong];
    // Rotated by the question: the right answer lands anywhere, the same for everyone.
    const k = hash(question) % answers.length;
    answers = [...answers.slice(k), ...answers.slice(0, k)];
  }
  return { question, answers, correct: answers.indexOf(right), category: dec(r.category).replace(/^(Entertainment|Science): /, ''), difficulty: dec(r.difficulty), boolean };
}
