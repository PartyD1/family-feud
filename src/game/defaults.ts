import type { Category, GameConfig, RoundConfig } from './types';

export const CATEGORY_LABEL: Record<Category | 'mixed', string> = {
  everyday: 'Everyday Life',
  america: 'Made in America',
  desi: 'Desi Edition',
  bollywood: 'Bollywood Bonanza',
  family: 'Family Secrets',
  mixed: 'Mixed',
};

export const ALL_CATEGORIES: Category[] = ['everyday', 'america', 'desi', 'bollywood', 'family'];

export const DEFAULT_ROUNDS: RoundConfig[] = [
  { name: 'Everyday Life', category: 'everyday', multiplier: 1 },
  { name: 'Made in America', category: 'america', multiplier: 1 },
  { name: 'Desi Edition', category: 'desi', multiplier: 1 },
  { name: 'Bollywood Bonanza', category: 'bollywood', multiplier: 2 },
  { name: 'Family Secrets', category: 'family', multiplier: 2 },
  { name: 'Grand Showdown', category: 'mixed', multiplier: 3 },
];

export const EXTRA_ROUND: RoundConfig = { name: 'Bonus Mix', category: 'mixed', multiplier: 3 };

export const FINALE_QUESTIONS = 5;

export function defaultConfig(): GameConfig {
  return {
    title: 'Parivaar Face-Off',
    tagline: 'One family. Two teams. Zero mercy.',
    teams: [
      { name: 'Team Masala', players: ['Player 1', 'Player 2', 'Player 3', 'Player 4', 'Player 5'] },
      { name: 'Team Tadka', players: ['Player 1', 'Player 2', 'Player 3', 'Player 4', 'Player 5'] },
    ],
    mode: 'rounds',
    targetScore: 400,
    rounds: DEFAULT_ROUNDS.map((r) => ({ ...r })),
    categories: [...ALL_CATEGORIES],
    difficulty: 'any',
    selection: 'random',
    finaleEnabled: true,
    finaleQuestionIds: [],
    finaleTimers: [20, 25],
    finaleThreshold: 200,
    stealRule: 'bank',
    answerSeconds: 15,
    faceoffSeconds: 5,
    stealSeconds: 30,
    sound: true,
  };
}
