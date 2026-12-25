import { describe, expect, it } from 'vitest';
import { accepts, cleanRoom, newRoom, toBuzzState } from '../src/buzz/room';
import { defaultConfig } from '../src/game/defaults';
import { initialState } from '../src/game/engine';
import type { GameState } from '../src/game/types';

const at = (step: 'ready' | 'open' | 'first', paused = false): GameState => ({
  ...initialState(defaultConfig()),
  phase: 'faceoff',
  paused,
  round: { faceoff: { step, reps: [0, 0], turn: step === 'first' ? 1 : null, first: null, misses: 0 } } as GameState['round'],
});

describe('phone buzzers', () => {
  it('takes a press only while that face-off is open', () => {
    expect(accepts(at('open'), 'a', 'a')).toBe(true);
    expect(accepts(at('open'), 'b', 'a')).toBe(false);
    expect(accepts(at('ready'), null, 'a')).toBe(false);
    expect(accepts(at('first'), 'a', 'a')).toBe(false);
    expect(accepts(at('open', true), 'a', 'a')).toBe(false);
  });
  it('tells phones who got in, and locks them while paused', () => {
    expect(toBuzzState(at('first'), null)).toMatchObject({ open: null, turn: 1, second: false });
    expect(toBuzzState(at('open', true), 'a').open).toBeNull();
    expect(toBuzzState(initialState(defaultConfig()), null)).toMatchObject({ reps: null, turn: null, ready: false });
  });
  it('makes and tidies room codes', () => {
    expect(newRoom()).toMatch(/^[A-Z]{4}$/);
    expect(cleanRoom(' ab-cd9e')).toBe('ABCD');
  });
});
