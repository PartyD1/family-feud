import { describe, expect, it } from 'vitest';
import { MACHINE, finaleTotal, reduce, remainingMs } from '../src/game/engine';
import type { Action, GameConfig, Phase } from '../src/game/types';
import { DEFAULT_ROUNDS } from '../src/game/defaults';
import { Game, bank } from './helpers';

const one = (multiplier = 1): Partial<GameConfig> => ({ rounds: [{ name: 'Only', category: 'everyday', multiplier }] });

describe('opening', () => {
  it('walks from standby to the first face-off', () => {
    const g = new Game();
    const seen: Phase[] = [g.s.phase];
    for (let i = 0; i < 5; i++) seen.push(g.next().s.phase);
    expect(seen).toEqual(['standby', 'opening', 'teams', 'teams', 'roundIntro', 'faceoff']);
    expect(g.r.faceoff.step).toBe('open');
    expect(g.view.round!.question).toBe(g.q.question);
  });
  it('draws distinct questions for every round and the finale', () => {
    for (let seed = 0; seed < 60; seed++) {
      const { plan, finalePlan } = new Game({}, seed).s;
      expect(finalePlan).toHaveLength(5);
      expect(new Set([...plan, ...finalePlan]).size).toBe(11);
      plan.slice(0, 5).forEach((id, i) => expect(bank.get(id)!.category).toBe(DEFAULT_ROUNDS[i].category));
      finalePlan.forEach((id) => expect(bank.get(id)!.lightning).toBe(true));
    }
  });
  it('prefers questions not seen in earlier games', () => {
    const first = new Game({}, 3).s;
    const seen = [...first.plan, ...first.finalePlan];
    const g = new Game({}, 3);
    g.do({ type: 'START_GAME', config: g.s.config, seed: 3, avoid: seen });
    expect([...g.s.plan, ...g.s.finalePlan].some((id) => seen.includes(id))).toBe(false);
  });
  it('honours hand-picked questions', () => {
    const ids = [...bank.values()].filter((q) => q.lightning).slice(0, 6).map((q) => q.id);
    const g = new Game({ selection: 'manual', rounds: [{ name: 'R', category: 'mixed', multiplier: 1, questionId: ids[0] }], finaleQuestionIds: ids.slice(1) });
    expect(g.s.plan).toEqual([ids[0]]);
    expect(g.s.finalePlan).toEqual(ids.slice(1));
  });
});

describe('face-off', () => {
  it('waits until the question is shown before accepting a buzz or starting the clock', () => {
    const g = new Game().next(4);
    expect(g.s.phase).toBe('roundIntro');
    expect(g.r.faceoff.step).toBe('ready');
    expect(g.view.round!.question).toBeNull();
    for (const action of [
      { type: 'BUZZ', team: 0 },
      { type: 'SET_TEAM', team: 1 },
      { type: 'TIMER_TOGGLE' },
      { type: 'REVEAL', index: 0 },
      { type: 'WRONG' },
    ] as const) {
      const before = g.s;
      g.do(action);
      expect(g.s).toBe(before);
    }
    g.next();
    expect(g.view.round!.question).toBe(g.q.question);
    g.do({ type: 'BUZZ', team: 1 });
    expect(g.r.faceoff).toMatchObject({ step: 'first', turn: 1 });
  });
  it('a number-one answer wins control at once', () => {
    const g = new Game().toFaceoff().do({ type: 'BUZZ', team: 1 }).reveal(0);
    expect(g.s.phase).toBe('playPass');
    expect(g.r.control).toBe(1);
    expect(g.r.bank).toBe(g.pts(0));
  });
  it('the second player wins with a higher-ranked answer', () => {
    const g = new Game().toFaceoff().do({ type: 'BUZZ', team: 0 }).reveal(3);
    expect(g.r.faceoff).toMatchObject({ step: 'second', turn: 1 });
    g.reveal(1);
    expect(g.r.control).toBe(1);
    expect(g.r.bank).toBe(g.pts(1, 3));
  });
  it('the first player keeps control when the second ranks lower or misses', () => {
    expect(new Game().toFaceoff().do({ type: 'BUZZ', team: 0 }).reveal(1, 3).r.control).toBe(0);
    expect(new Game().toFaceoff().do({ type: 'BUZZ', team: 0 }).reveal(3).wrong().r.control).toBe(0);
  });
  it('any answer wins after the first player misses', () => {
    expect(new Game().toFaceoff().do({ type: 'BUZZ', team: 0 }).wrong().reveal(4).r.control).toBe(1);
  });
  it('brings up the next pair when both miss, with no strikes', () => {
    const g = new Game().toFaceoff().do({ type: 'BUZZ', team: 0 }).wrong(2);
    expect(g.r.faceoff).toMatchObject({ step: 'open', reps: [1, 1], misses: 1 });
    expect(g.r.strikes).toBe(0);
  });
  it('rotates representatives each round and wraps around the roster', () => {
    const g = new Game({ finaleEnabled: false }).next(4);
    const reps: number[] = [];
    for (let i = 0; i < 4; i++) { reps.push(g.r.faceoff.reps[0]); g.sweep(0); }
    expect(reps).toEqual([0, 1, 2, 0]);
  });
  it('lets the host correct the wrong buzz and ignores reveals before a buzz', () => {
    const g = new Game().toFaceoff().reveal(0);
    expect(g.r.bank).toBe(0);
    g.do({ type: 'BUZZ', team: 0 }, { type: 'SET_TEAM', team: 1 });
    expect(g.r.faceoff.turn).toBe(1);
  });
});

describe('standard play', () => {
  it('play keeps control and pass hands it over', () => {
    expect(new Game().toFaceoff().play(0).r.control).toBe(0);
    const g = new Game().toFaceoff().do({ type: 'BUZZ', team: 0 }).reveal(0).do({ type: 'CHOOSE', choice: 'pass' });
    expect(g.r.control).toBe(1);
    expect(g.s.phase).toBe('play');
  });
  it('starts the answer clock only after play or pass is chosen', () => {
    const g = new Game().toFaceoff().do({ type: 'BUZZ', team: 0 }).reveal(0);
    expect(g.s.phase).toBe('playPass');
    const before = g.s;
    g.do({ type: 'TIMER_TOGGLE' });
    expect(g.s).toBe(before);
    g.do({ type: 'CHOOSE', choice: 'play' }, { type: 'TIMER_TOGGLE' });
    expect(g.s.timer.startedAt).toBe(g.now);
  });
  it('banks points apart from team totals and rotates players', () => {
    const g = new Game().toFaceoff().play(0);
    expect(g.r.turn[0]).toBe(1);
    g.reveal(2);
    expect(g.r.turn[0]).toBe(2);
    expect(g.r.bank).toBe(g.pts(0, 2));
    expect(g.s.scores).toEqual([0, 0]);
  });
  it('clearing the board pays out all 100 points automatically', () => {
    const g = new Game().toFaceoff().play(0);
    for (let i = 1; i < g.q.answers.length; i++) g.reveal(i);
    expect(g.s.phase).toBe('roundEnd');
    expect(g.r.result).toEqual({ winner: 0, points: 100, reason: 'clear' });
    expect(g.s.scores).toEqual([100, 0]);
  });
  it('a duplicate guess costs nothing', () => {
    const g = new Game().toFaceoff().play(0);
    const before = g.r;
    g.reveal(0);
    expect(g.r).toBe(before);
    expect(g.s.cue).toMatchObject({ type: 'duplicate', n: 0 });
  });
  it('three strikes, successful steal: bank only by default', () => {
    const g = new Game().toFaceoff().play(0).reveal(1).wrong(3);
    expect(g.s.phase).toBe('steal');
    expect(g.r.strikes).toBe(3);
    const bankPts = g.pts(0, 1);
    g.do({ type: 'BEGIN_STEAL' }).reveal(3);
    expect(g.r.result).toEqual({ winner: 1, points: bankPts, reason: 'steal' });
    expect(g.s.scores).toEqual([0, bankPts]);
  });
  it('waits for the steal announcement before accepting an answer', () => {
    const g = new Game().toFaceoff().play(0).reveal(1).wrong(3);
    expect(g.s.phase).toBe('steal');
    expect(g.r.stealAnnounced).toBe(false);
    for (const action of [{ type: 'REVEAL', index: 2 }, { type: 'WRONG' }, { type: 'TIMER_TOGGLE' }] as const) {
      const before = g.s;
      g.do(action);
      expect(g.s).toBe(before);
    }
    g.next();
    expect(g.r.stealAnnounced).toBe(true);
    g.reveal(2);
    expect(g.r.result?.winner).toBe(1);
  });
  it('the bankPlus rule adds the stolen answer', () => {
    const g = new Game({ stealRule: 'bankPlus' }).toFaceoff().play(0).wrong(3).next().reveal(3);
    expect(g.s.scores).toEqual([0, g.pts(0, 3)]);
  });
  it('three strikes, failed steal: the original team keeps the bank', () => {
    const g = new Game().toFaceoff().play(1).reveal(2).wrong(3).next().wrong();
    expect(g.r.result).toEqual({ winner: 1, points: g.pts(0, 2), reason: 'defend' });
    expect(g.s.scores).toEqual([0, g.pts(0, 2)]);
  });
  it('reveals leftovers before moving on, without scoring them', () => {
    const g = new Game().toFaceoff().play(0).wrong(3).next().wrong();
    const scores = g.s.scores;
    g.next();
    expect(g.r.revealed.every(Boolean)).toBe(true);
    expect(g.r.late.filter(Boolean)).toHaveLength(g.q.answers.length - 1);
    expect(g.s.scores).toEqual(scores);
    expect(g.next().s.phase).toBe('roundIntro');
    expect(g.r.index).toBe(1);
  });
});

describe('scoring and progression', () => {
  it.each([[1, 100], [2, 200], [3, 300]])('×%i pays %i for a cleared board', (m, pts) => {
    const g = new Game(one(m)).next(4).sweep(1);
    expect(g.s.scores).toEqual([0, pts]);
    expect(g.s.phase).toBe('winner');
    expect(g.s.winner).toBe(1);
  });
  it('multiplies steals too', () => {
    const g = new Game(one(3)).toFaceoff().play(0).wrong(3).next().reveal(2);
    expect(g.s.scores).toEqual([0, 3 * g.pts(0)]);
  });
  it('plays the default six rounds in order', () => {
    const g = new Game().next(4);
    const names: string[] = [];
    while (g.s.phase !== 'winner') { names.push(`${g.r.cfg.name} x${g.r.cfg.multiplier}`); g.sweep(0); }
    expect(names).toEqual(DEFAULT_ROUNDS.map((r) => `${r.name} x${r.multiplier}`));
    expect(g.s.scores).toEqual([1000, 0]);
  });
  it('target mode stops as soon as the target is reached', () => {
    const g = new Game({ mode: 'target', targetScore: 200 }).next(4).sweep(0).sweep(0);
    expect(g.s.phase).toBe('winner');
  });
  it('target mode adds mixed rounds, and never repeats a question', () => {
    const g = new Game({ ...one(1), mode: 'target', targetScore: 5000 }).next(4);
    for (let i = 0; i < 30; i++) g.sweep(i % 2 ? 1 : 0);
    expect(g.s.round!.index).toBe(30);
    expect(new Set(g.s.log.map((l) => l.questionId)).size).toBe(30);
  });
  it('ends cleanly when the bank runs dry', () => {
    const g = new Game({ ...one(1), mode: 'target', targetScore: 99999, finaleEnabled: false }).next(4);
    for (let i = 0; i < 150 && g.s.phase !== 'winner'; i++) g.sweep(0);
    expect(g.s.phase).toBe('winner');
    expect(new Set(g.s.used).size).toBe(g.s.used.length);
  });
  it('a tie goes to sudden death, where only the top answer wins', () => {
    const g = new Game({ rounds: [{ name: 'A', category: 'everyday', multiplier: 1 }, { name: 'B', category: 'america', multiplier: 1 }] }).next(4).sweep(0).sweep(1);
    expect(g.r.kind).toBe('tiebreaker');
    expect(g.view.round!.tiles).toHaveLength(1);
    g.next(2).do({ type: 'BUZZ', team: 0 }).reveal(2);
    expect(g.r.faceoff.step).toBe('first'); // only #1 counts
    g.wrong();
    expect(g.r.faceoff).toMatchObject({ step: 'second', turn: 1 });
    g.wrong();
    expect(g.r.faceoff.step).toBe('open');
    g.do({ type: 'BUZZ', team: 1 }).reveal(0);
    expect(g.r.result).toMatchObject({ winner: 1, reason: 'tiebreaker' });
    expect(g.next().s.winner).toBe(1);
  });
  it('supports manual adjustments, never below zero', () => {
    const g = new Game().do({ type: 'ADJUST_SCORE', team: 0, delta: 25 }, { type: 'ADJUST_SCORE', team: 1, delta: -10 });
    expect(g.s.scores).toEqual([25, 0]);
  });
  it('uses a tiebreaker if a winner-screen score correction creates a tie', () => {
    const g = new Game({ ...one(), finaleEnabled: false }).next(4).sweep(0);
    expect(g.s.phase).toBe('winner');
    g.do({ type: 'ADJUST_SCORE', team: 1, delta: 100 });
    expect(g.s.phase).toBe('roundIntro');
    expect(g.r.kind).toBe('tiebreaker');
    expect(g.s.winner).toBeNull();
  });
  it('never declares a winner for a tie when the question bank is exhausted', () => {
    const g = new Game().next(4);
    const ended = reduce(g.s, { type: 'END_MAIN_GAME' }, { bank: new Map(), now: g.now });
    expect(ended).toMatchObject({ phase: 'end', winner: null });
  });
});

describe('host safety net', () => {
  it('undo and redo restore strikes, banks and payouts exactly', () => {
    const g = new Game().toFaceoff().play(0).reveal(1).wrong(2);
    const before = g.r;
    g.wrong();
    expect(g.s.phase).toBe('steal');
    g.undo();
    expect(g.s.phase).toBe('play');
    expect(g.r).toEqual(before);
    g.redo();
    expect(g.s.phase).toBe('steal');
    g.reveal(2);
    const paid = g.s.scores;
    g.undo();
    expect(g.s.scores).toEqual([0, 0]);
    expect(g.redo().s.scores).toEqual(paid);
  });
  it('a new action clears redo, and undo never replays a cue', () => {
    const g = new Game().toFaceoff().play(0).wrong().undo();
    expect(g.s.cue.type).toBe('none');
    g.reveal(1);
    expect(g.h.future).toHaveLength(0);
  });
  it('replacing a question resets the round but keeps the face-off pair', () => {
    const g = new Game().toFaceoff().play(0).reveal(1).wrong();
    const { questionId, faceoff } = g.r;
    g.do({ type: 'REPLACE_QUESTION' });
    expect(g.r.questionId).not.toBe(questionId);
    expect(g.q.category).toBe('everyday');
    expect(g.r).toMatchObject({ bank: 0, strikes: 0, control: null });
    expect(g.r.faceoff.reps).toEqual(faceoff.reps);
    expect(g.s.used).toContain(questionId);
    g.do({ type: 'REPLACE_QUESTION', questionId });
    expect(g.r.questionId).not.toBe(questionId); // skipped questions stay out
  });
  it('voiding a round pays nobody', () => {
    const g = new Game().toFaceoff().play(0).do({ type: 'VOID_ROUND' });
    expect(g.s.scores).toEqual([0, 0]);
    expect(g.s.phase).toBe('roundEnd');
  });
  it('jumps between rounds with a fresh question for replays', () => {
    const g = new Game().next(4);
    const first = g.r.questionId;
    g.sweep(0).do({ type: 'GOTO_ROUND', index: 0 });
    expect(g.r.index).toBe(0);
    expect(g.r.questionId).not.toBe(first);
  });
  it('adds an extra round before the winner is locked in', () => {
    const g = new Game(one()).next(4).sweep(0);
    g.do({ type: 'ADD_ROUND', round: { name: 'Extra', category: 'mixed', multiplier: 2 } });
    expect(g.s.phase).toBe('roundIntro');
    expect(g.r.cfg.name).toBe('Extra');
  });
  it('pausing freezes the clock and blocks play until resumed', () => {
    const g = new Game().toFaceoff().play(0).do({ type: 'TIMER_TOGGLE' });
    g.now += 4000;
    g.do({ type: 'PAUSE' });
    g.now += 60_000;
    expect(remainingMs(g.s.timer, g.now)).toBe(11_000);
    g.wrong();
    expect(g.r.strikes).toBe(0);
    g.do({ type: 'RESUME' });
    g.now += 1000;
    expect(remainingMs(g.s.timer, g.now)).toBe(10_000);
  });
  it('emergency restart keeps the setup, draws new questions, and can be undone', () => {
    const g = new Game().next(4).sweep(0);
    const used = g.s.used;
    g.do({ type: 'RESTART', seed: 99 });
    expect(g.s).toMatchObject({ phase: 'standby', scores: [0, 0] });
    expect(g.s.config.teams[0].name).toBe('Masala');
    expect(g.s.plan.some((id) => used.includes(id))).toBe(false);
    expect(g.undo().s.scores).toEqual([100, 0]);
  });
  it('ignores actions the current phase does not allow', () => {
    const g = new Game();
    const all: Action[] = [
      { type: 'REVEAL', index: 0 }, { type: 'WRONG' }, { type: 'BEGIN_STEAL' }, { type: 'REVEAL_ALL' },
      { type: 'CHOOSE', choice: 'play' }, { type: 'FINALE_ANSWER', text: 'x' }, { type: 'BUZZ', team: 0 },
    ];
    for (const a of all) {
      expect(MACHINE.standby.has(a.type)).toBe(false);
      expect(reduce(g.s, a, { bank, now: 0 })).toBe(g.s);
    }
  });
});

describe('Lightning Finale', () => {
  const finale = (cfg: Partial<GameConfig> = {}) => new Game({ ...one(), ...cfg }).next(4).sweep(0).next(); // → pick
  const say = (g: Game, rank: number) => {
    const q = bank.get(g.f.questionIds[g.f.current])!;
    g.do({ type: 'FINALE_ANSWER', text: q.answers[rank].text });
  };
  const leg = (g: Game, rank: number) => { g.next(); while (g.f.step === 'run') say(g, rank); g.next(); };
  const revealAll = (g: Game) => { while (g.f.step === 'reveal' && g.f.shown[g.f.leg].some((s) => s < 2)) g.next(); };
  const sum = (g: Game, rank: number) => g.f.questionIds.reduce((n, id) => n + bank.get(id)!.answers[rank].points, 0);

  it('winning: both players combine to beat the target', () => {
    const g = finale().next();
    leg(g, 0); revealAll(g);
    expect(finaleTotal(g.f, bank)).toBe(sum(g, 0));
    g.next();
    expect(g.f).toMatchObject({ leg: 1, step: 'ready' });
    leg(g, 1);
    revealAll(g);
    expect(g.f).toMatchObject({ step: 'result', won: true });
    expect(finaleTotal(g.f, bank)).toBeGreaterThanOrEqual(200);
    expect(g.s.cue.type).toBe('finaleWin');
  });
  it('losing: the total falls short', () => {
    const g = finale().next();
    leg(g, 4); revealAll(g); g.next();
    leg(g, 3); revealAll(g); g.next();
    expect(g.f).toMatchObject({ step: 'result', won: false });
    expect(finaleTotal(g.f, bank)).toBe(sum(g, 3) + sum(g, 4));
    expect(g.next().s.phase).toBe('end');
  });
  it('uses 20 and 25 second clocks, and time running out ends the turn', () => {
    const g = finale().next(2);
    expect(g.s.timer.duration).toBe(20_000);
    say(g, 0);
    g.now += 19_999;
    g.do({ type: 'TIMER_EXPIRED' });
    expect(g.f.step).toBe('run');
    g.now += 1;
    g.do({ type: 'TIMER_EXPIRED' });
    expect(g.f.step).toBe('review');
    g.do({ type: 'FINALE_ANSWER', text: 'too late' });
    expect(g.f.entries[0].filter(Boolean)).toHaveLength(1);
    g.next(); revealAll(g);
    expect(finaleTotal(g.f, bank)).toBe(bank.get(g.f.questionIds[0])!.answers[0].points);
    g.next(2);
    expect(g.s.timer.duration).toBe(25_000);
  });
  it('passes and comes back to skipped questions', () => {
    const g = finale().next(2).do({ type: 'FINALE_PASS' });
    expect(g.f.current).toBe(1);
    for (let i = 0; i < 4; i++) say(g, 0);
    expect(g.f.current).toBe(0);
    say(g, 0);
    expect(g.f.step).toBe('review');
  });
  it('rejects a duplicate from the second player, even worded differently', () => {
    const g = finale().next();
    leg(g, 0); revealAll(g); g.next(2);
    const q = bank.get(g.f.questionIds[0])!;
    for (const text of [q.answers[0].text, q.answers[0].synonyms[0]]) {
      g.do({ type: 'FINALE_ANSWER', text });
      expect(g.s.cue.type).toBe('finaleDuplicate');
      expect(g.f.entries[1][0]).toBeNull();
      expect(g.f.current).toBe(0);
    }
    say(g, 1);
    expect(g.f.entries[1][0]).toMatchObject({ match: 1 });
  });
  it('never pays twice for the same answer, even if the host forces it', () => {
    const g = finale({ finaleThreshold: 999 }).next();
    leg(g, 0); revealAll(g); g.next(2);
    const text = bank.get(g.f.questionIds[0])!.answers[0].text;
    g.do({ type: 'FINALE_ANSWER', text, force: true });
    for (let i = 0; i < 4; i++) say(g, 1);
    g.do({ type: 'FINALE_MATCH', index: 0, match: 0 }).next();
    g.next(2);
    expect(finaleTotal(g.f, bank, 1)).toBe(0);
  });
  it('lets the host fix a match before it is revealed', () => {
    const g = finale().next(2).do({ type: 'FINALE_ANSWER', text: 'zzzz' }, { type: 'FINALE_STOP' });
    expect(g.f.entries[0][0]).toMatchObject({ match: null });
    g.do({ type: 'FINALE_MATCH', index: 0, match: 2 }).next(3);
    expect(finaleTotal(g.f, bank)).toBe(bank.get(g.f.questionIds[0])!.answers[2].points);
  });
});

describe('what the TV is told', () => {
  it('never contains a hidden answer, from the first round to the last', () => {
    const g = new Game().next(4);
    const check = () => {
      const json = JSON.stringify({ ...g.view, teams: null });
      g.q.answers.forEach((a, i) => { if (!g.r.revealed[i]) expect(json).not.toContain(JSON.stringify(a.text)); });
      expect(json).not.toContain('synonyms');
    };
    check();
    expect(g.view.round!.question).toBeNull();
    g.next(2); check();
    g.play(0); check();
    g.reveal(3).wrong(3); check();
    g.next().wrong(); check();
  });
  it("covers the first player's finale answers while the second plays", () => {
    const g = new Game(one()).next(4).sweep(0).next(3);
    const typed: string[] = [];
    while (g.f.step === 'run') { typed.push(`guess ${g.f.current}`); g.do({ type: 'FINALE_ANSWER', text: `guess ${g.f.current}` }); }
    expect(JSON.stringify(g.view)).not.toContain('guess');
    g.next(12);
    expect(g.f).toMatchObject({ leg: 1, step: 'ready' });
    g.next();
    expect(g.view.finale!.covered).toBe(true);
    expect(JSON.stringify(g.view)).not.toContain('guess');
  });
});
