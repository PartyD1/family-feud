import type { Bank, DifficultySetting, GameConfig, Question, RoundConfig } from './types';
import { FINALE_QUESTIONS } from './defaults';

/** One step of mulberry32. Keeping the seed in game state makes every draw reproducible. */
export function nextRandom(seed: number): [value: number, seed: number] {
  const s = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return [((t ^ (t >>> 14)) >>> 0) / 4294967296, s];
}

const fitsDifficulty = (q: Question, d: DifficultySetting) =>
  d === 'any' || (d === 'easy' ? q.difficulty === 'easy' : q.difficulty !== 'easy');

interface Draw {
  bank: Bank;
  config: GameConfig;
  /** Never returned. */
  exclude: Set<string>;
  /** Returned only when nothing fresher is left (questions from earlier games). */
  avoid?: Set<string>;
  seed: number;
}

/**
 * Picks an unused question, relaxing in order: earlier-game freshness, difficulty, then category.
 * A question already used in this game is never returned; null means the bank is exhausted.
 */
export function drawQuestion(
  { bank, config, exclude, avoid, seed }: Draw,
  want: { category: RoundConfig['category']; test?: (q: Question) => boolean },
): [Question | null, number] {
  const open = [...bank.values()].filter((q) => !exclude.has(q.id) && (!want.test || want.test(q)));
  const enabled = open.filter((q) => config.categories.includes(q.category));
  const inCategory = want.category === 'mixed' ? enabled : open.filter((q) => q.category === want.category);
  const fresh = (list: Question[]) => list.filter((q) => !avoid?.has(q.id));
  const level = (list: Question[]) => list.filter((q) => fitsDifficulty(q, config.difficulty));
  const pools = [fresh(level(inCategory)), level(inCategory), fresh(inCategory), inCategory, fresh(level(enabled)), enabled, open];
  const pool = pools.find((p) => p.length > 0);
  if (!pool) return [null, seed];
  const [value, next] = nextRandom(seed);
  return [pool[Math.floor(value * pool.length)], next];
}

export function drawFinale(draw: Draw): [string[], number] {
  const picked: string[] = [];
  const exclude = new Set(draw.exclude);
  let seed = draw.seed;
  for (const id of draw.config.selection === 'manual' ? draw.config.finaleQuestionIds : []) {
    if (picked.length < FINALE_QUESTIONS && draw.bank.has(id) && !exclude.has(id)) {
      picked.push(id);
      exclude.add(id);
    }
  }
  while (picked.length < FINALE_QUESTIONS) {
    let q: Question | null;
    [q, seed] = drawQuestion({ ...draw, exclude, seed }, { category: 'mixed', test: (x) => x.lightning });
    if (!q) [q, seed] = drawQuestion({ ...draw, exclude, seed }, { category: 'mixed' });
    if (!q) break;
    picked.push(q.id);
    exclude.add(q.id);
  }
  return [picked, seed];
}
