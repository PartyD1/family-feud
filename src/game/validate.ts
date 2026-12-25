import type { Category, Question } from './types';
import { ALL_CATEGORIES } from './defaults';
import { normalize } from './matcher';

export interface BankIssue {
  id: string;
  message: string;
}

export interface BankReport {
  valid: Question[];
  issues: BankIssue[];
  counts: Record<Category, number>;
  lightning: number;
}

/** Checks an untrusted question bank. Questions with any issue are left out of `valid`. */
export function validateBank(raw: unknown): BankReport {
  const issues: BankIssue[] = [];
  const valid: Question[] = [];
  const counts = { everyday: 0, america: 0, desi: 0, bollywood: 0, family: 0 } as Record<Category, number>;
  const ids = new Set<string>();
  const texts = new Set<string>();
  if (!Array.isArray(raw)) {
    return { valid, issues: [{ id: '(file)', message: 'The question bank must be a JSON array.' }], counts, lightning: 0 };
  }

  raw.forEach((item, i) => {
    const q = (item ?? {}) as Partial<Question>;
    const id = typeof q.id === 'string' && q.id.trim() ? q.id : `#${i + 1}`;
    const before = issues.length;
    const fail = (message: string) => issues.push({ id, message });

    if (id.startsWith('#')) fail('Missing a unique ID.');
    if (ids.has(id)) fail('Duplicate ID.');
    ids.add(id);

    const text = typeof q.question === 'string' ? normalize(q.question) : '';
    if (!text) fail('Missing question text.');
    else if (texts.has(text)) fail('Duplicate question text.');
    texts.add(text);

    if (!ALL_CATEGORIES.includes(q.category as Category)) fail(`Unknown category "${String(q.category)}".`);
    if (!['easy', 'medium', 'hard'].includes(q.difficulty as string)) fail(`Unknown difficulty "${String(q.difficulty)}".`);
    if (typeof q.lightning !== 'boolean') fail('"lightning" must be true or false.');

    const answers = Array.isArray(q.answers) ? q.answers : [];
    if (answers.length < 5 || answers.length > 8) fail(`Needs 5–8 answers, has ${answers.length}.`);
    let total = 0;
    let last = Infinity;
    const phrases = new Map<string, number>();
    answers.forEach((a, n) => {
      if (!a || typeof a.text !== 'string' || !a.text.trim()) {
        fail(`Answer ${n + 1} has no text.`);
        return;
      }
      if (!Number.isInteger(a.points) || a.points < 1) fail(`"${a.text}" needs a whole number of points, 1 or more.`);
      if (a.points > last) fail(`"${a.text}" is ranked below an answer worth fewer points.`);
      last = a.points;
      total += a.points;
      if (!Array.isArray(a.synonyms) || a.synonyms.length === 0 || a.synonyms.some((s) => typeof s !== 'string')) {
        fail(`"${a.text}" needs at least one synonym.`);
        return;
      }
      for (const phrase of [a.text, ...a.synonyms]) {
        const key = normalize(phrase);
        const owner = phrases.get(key);
        if (owner !== undefined && owner !== n) fail(`"${phrase}" is accepted for two different answers.`);
        phrases.set(key, n);
      }
    });
    if (total !== 100) fail(`Points total ${total}, not 100.`);

    if (issues.length === before) {
      valid.push(q as Question);
      counts[q.category as Category]++;
    }
  });
  return { valid, issues, counts, lightning: valid.filter((q) => q.lightning).length };
}
