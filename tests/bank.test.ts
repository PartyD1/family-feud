import { describe, expect, it } from 'vitest';
import raw from '../src/data/questions.json';
import { bestMatch, matchAnswers } from '../src/game/matcher';
import { validateBank } from '../src/game/validate';
import type { Question } from '../src/game/types';

const report = validateBank(raw);
const byText = (t: string) => report.valid.find((q) => q.question.includes(t))!;

describe('question bank', () => {
  it('has no issues at all', () => expect(report.issues).toEqual([]));

  it('has at least 60 questions in the requested 60/20/10/10 mix', () => {
    const n = report.valid.length;
    expect(n).toBeGreaterThanOrEqual(60);
    const { everyday, america, desi, bollywood, family } = report.counts;
    expect((everyday + america) / n).toBeCloseTo(0.6, 1);
    expect(desi / n).toBeCloseTo(0.2, 1);
    expect(bollywood / n).toBeCloseTo(0.1, 1);
    expect(family / n).toBeCloseTo(0.1, 1);
  });

  it('makes every top answer at least twice as popular as the bottom one', () => {
    for (const q of report.valid) expect(q.answers[0].points, q.id).toBeGreaterThanOrEqual(2 * q.answers.at(-1)!.points);
  });

  it('matches every answer and synonym back to its own tile', () => {
    const wrong: string[] = [];
    for (const q of report.valid) {
      q.answers.forEach((a, i) => [a.text, ...a.synonyms].forEach((s) => {
        if (bestMatch(s, q) !== i) wrong.push(`${q.id}: "${s}" → ${bestMatch(s, q)} (want ${i})`);
      }));
    }
    expect(wrong).toEqual([]);
  });

  it('forgives typos, plurals and filler words but not unrelated guesses', () => {
    const packing = byText('forget to pack');
    expect(bestMatch('my phone chargers', packing)).toBe(0);
    expect(bestMatch('tooth brush', packing)).toBe(1);
    expect(bestMatch('sunglases', packing)).toBe(4);
    expect(bestMatch('elephant', packing)).toBeNull();
    expect(bestMatch('', packing)).toBeNull();
    expect(bestMatch('gol gappa', byText('Indian street food'))).toBe(0);
    expect(matchAnswers('charger', packing)[0].index).toBe(0);
  });
});

describe('validation', () => {
  const good = (): Question => structuredClone(report.valid[0]);
  const issues = (q: unknown) => validateBank([q]).issues.map((i) => i.message).join(' ');

  it('rejects bad totals, ranks, counts and missing synonyms', () => {
    const total = good(); total.answers[0].points += 1;
    expect(issues(total)).toContain('not 100');
    const rank = good(); rank.answers.reverse();
    expect(issues(rank)).toContain('ranked below');
    const few = good(); few.answers = few.answers.slice(0, 4);
    expect(issues(few)).toContain('5–8 answers');
    const syn = good(); syn.answers[0].synonyms = [];
    expect(issues(syn)).toContain('synonym');
  });
  it('rejects duplicate ids and duplicate wording', () => {
    const copy = { ...good(), id: 'other' };
    expect(validateBank([good(), good()]).issues.map((i) => i.message)).toContain('Duplicate ID.');
    expect(validateBank([good(), copy]).issues.map((i) => i.message)).toContain('Duplicate question text.');
  });
  it('survives junk', () => {
    expect(validateBank('nope').valid).toEqual([]);
    expect(validateBank([null, 3, {}]).valid).toEqual([]);
  });
});
