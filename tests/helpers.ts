import raw from '../src/data/questions.json';
import { defaultConfig } from '../src/game/defaults';
import { dispatchHistory, initialState, redo, undo, type History } from '../src/game/engine';
import { validateBank } from '../src/game/validate';
import { toView } from '../src/game/view';
import type { Action, GameConfig, Question } from '../src/game/types';

export const bank = new Map(validateBank(raw).valid.map((q) => [q.id, q]));

/** Drives the real engine the way the host panel does, with a controllable clock. */
export class Game {
  now = 1_000_000;
  h: History = { past: [], present: initialState(), future: [] };

  constructor(config: Partial<GameConfig> = {}, seed = 7) {
    const base = defaultConfig();
    base.teams = [
      { name: 'Masala', players: ['Asha', 'Bina', 'Chirag'] },
      { name: 'Tadka', players: ['Dev', 'Esha', 'Farhan'] },
    ];
    this.do({ type: 'START_GAME', config: { ...base, ...config }, seed });
  }
  get s() { return this.h.present; }
  get r() { return this.s.round!; }
  get f() { return this.s.finale!; }
  get q(): Question { return bank.get(this.r.questionId)!; }
  get view() { return toView(this.s, bank); }
  pts(...i: number[]) { return i.reduce((n, x) => n + this.q.answers[x].points, 0); }

  do(...actions: Action[]) {
    for (const a of actions) this.h = dispatchHistory(this.h, a, { bank, now: this.now });
    return this;
  }
  next(times = 1) { for (let i = 0; i < times; i++) this.do({ type: 'NEXT' }); return this; }
  reveal(...i: number[]) { return this.do(...i.map((index) => ({ type: 'REVEAL', index }) as const)); }
  wrong(times = 1) { for (let i = 0; i < times; i++) this.do({ type: 'WRONG' }); return this; }
  undo() { this.h = undo(this.h, this.now); return this; }
  redo() { this.h = redo(this.h, this.now); return this; }

  /** Standby → opening → both teams → round intro → face-off with the question up. */
  toFaceoff() { return this.next(6); }
  /** Team wins the face-off with the top answer and plays. */
  play(team: 0 | 1 = 0) { return this.do({ type: 'BUZZ', team }).reveal(0).do({ type: 'CHOOSE', choice: 'play' }); }
  /** Plays a whole round so that `team` clears the board, then moves on. */
  sweep(team: 0 | 1) {
    if (this.s.phase === 'roundIntro') this.next(2);
    this.play(team);
    for (let i = 1; i < this.q.answers.length; i++) this.reveal(i);
    return this.next();
  }
}
