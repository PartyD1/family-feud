import type { Question } from './types';

const STOP = new Set(['a', 'an', 'the', 'their', 'my', 'your', 'some', 'of', 'to', 'and', 'or', 'is', 'are', 'i', 'they', 'it', 'in', 'on', 'for', 'at', 'with']);

export function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function stem(word: string): string {
  if (word.length > 5 && word.endsWith('ing')) return word.slice(0, -3).replace(/(.)\1$/, '$1');
  if (word.length > 4 && word.endsWith('ies')) return word.slice(0, -3) + 'y';
  if (word.length > 4 && /(ches|shes|xes|sses)$/.test(word)) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
}

function tokens(text: string): string[] {
  const all = normalize(text).split(' ').filter(Boolean);
  const kept = all.filter((w) => !STOP.has(w));
  return (kept.length ? kept : all).map(stem);
}

function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = row;
  }
  return prev[b.length];
}

function similarWord(a: string, b: string): number {
  if (a === b) return 1;
  const longest = Math.max(a.length, b.length);
  if (longest < 4) return 0;
  const ratio = 1 - editDistance(a, b) / longest;
  return ratio >= 0.7 ? ratio : 0;
}

/** 0–1 similarity between what a player said and one accepted phrase. */
export function similarity(guess: string, phrase: string): number {
  const g = normalize(guess);
  const p = normalize(phrase);
  if (!g || !p) return 0;
  if (g === p) return 1;
  const gt = tokens(guess);
  const pt = tokens(phrase);
  if (gt.join(' ') === pt.join(' ')) return 0.98;

  const best = (from: string[], to: string[]) =>
    from.reduce((sum, w) => sum + Math.max(...to.map((x) => similarWord(w, x))), 0) / from.length;
  const coverPhrase = best(pt, gt);
  const coverGuess = best(gt, pt);
  const words = coverPhrase * 0.55 + coverGuess * 0.4;

  const gs = gt.join('');
  const ps = pt.join('');
  const whole = 1 - editDistance(gs, ps) / Math.max(gs.length, ps.length);
  return Math.min(0.96, Math.max(words, whole >= 0.72 ? whole * 0.95 : 0));
}

export interface Match {
  index: number;
  score: number;
  via: string;
}

/** Ranks a question's answers by how well they fit the guess, best first. */
export function matchAnswers(guess: string, question: Question): Match[] {
  if (!normalize(guess)) return [];
  return question.answers
    .map((answer, index) => {
      let score = 0;
      let via = answer.text;
      for (const phrase of [answer.text, ...answer.synonyms]) {
        const s = similarity(guess, phrase);
        if (s > score) {
          score = s;
          via = phrase;
        }
      }
      return { index, score, via };
    })
    .filter((m) => m.score >= 0.38)
    .sort((a, b) => b.score - a.score || a.index - b.index);
}

export const CONFIDENT = 0.7;

export function bestMatch(guess: string, question: Question): number | null {
  const [top] = matchAnswers(guess, question);
  return top && top.score >= CONFIDENT ? top.index : null;
}
