import type {
  Action, ActionType, Bank, Cue, CueType, FinaleState, GameConfig, GameState, Phase, Question, RoundConfig,
  RoundResult, RoundState, TeamId, Timer,
} from './types';
import { EXTRA_ROUND, defaultConfig } from './defaults';
import { bestMatch, normalize } from './matcher';
import { drawFinale, drawQuestion } from './selection';

export const STATE_VERSION = 1;
export const MAX_STRIKES = 3;

export interface Context {
  bank: Bank;
  now: number;
}

/* ------------------------------------------------------------------ */
/* State machine: which actions each phase accepts.                    */
/* ------------------------------------------------------------------ */

const ANYTIME: ActionType[] = ['START_GAME', 'RESTART', 'BACK_TO_SETUP', 'ADJUST_SCORE', 'RENAME_TEAM', 'PAUSE', 'RESUME'];
const CLOCK: ActionType[] = ['TIMER_TOGGLE', 'TIMER_RESET', 'TIMER_EXPIRED'];
const MAIN: ActionType[] = ['GOTO_ROUND', 'ADD_ROUND', 'END_MAIN_GAME'];
const LIVE: ActionType[] = [...CLOCK, ...MAIN, 'REPLACE_QUESTION', 'VOID_ROUND', 'SET_PLAYER', 'SET_REP'];

export const MACHINE: Record<Phase, ReadonlySet<ActionType>> = {
  setup: new Set<ActionType>(['START_GAME']),
  standby: new Set<ActionType>([...ANYTIME, 'NEXT']),
  opening: new Set<ActionType>([...ANYTIME, 'NEXT']),
  teams: new Set<ActionType>([...ANYTIME, 'NEXT']),
  roundIntro: new Set<ActionType>([...ANYTIME, ...LIVE, 'NEXT']),
  faceoff: new Set<ActionType>([...ANYTIME, ...LIVE, 'NEXT', 'BUZZ', 'SET_TEAM', 'REVEAL', 'WRONG', 'DUPLICATE']),
  playPass: new Set<ActionType>([...ANYTIME, ...LIVE, 'CHOOSE', 'SET_TEAM']),
  play: new Set<ActionType>([...ANYTIME, ...LIVE, 'REVEAL', 'WRONG', 'DUPLICATE', 'SET_TEAM', 'SET_STRIKES']),
  steal: new Set<ActionType>([...ANYTIME, ...LIVE, 'NEXT', 'BEGIN_STEAL', 'REVEAL', 'WRONG', 'DUPLICATE']),
  roundEnd: new Set<ActionType>([...ANYTIME, ...MAIN, 'NEXT', 'REVEAL', 'REVEAL_ALL']),
  winner: new Set<ActionType>([...ANYTIME, ...MAIN, 'NEXT']),
  finale: new Set<ActionType>([
    ...ANYTIME, ...CLOCK, 'NEXT', 'SET_TEAM', 'REPLACE_QUESTION', 'FINALE_PICK', 'FINALE_TEAM', 'FINALE_ANSWER', 'FINALE_PASS',
    'FINALE_GOTO', 'FINALE_MATCH', 'FINALE_DUPLICATE', 'FINALE_STOP', 'FINALE_TOP',
  ]),
  end: new Set<ActionType>(ANYTIME),
};

const WHILE_PAUSED = new Set<ActionType>(['RESUME', 'START_GAME', 'RESTART', 'BACK_TO_SETUP', 'ADJUST_SCORE', 'RENAME_TEAM']);

export function can(state: GameState, type: ActionType): boolean {
  if (!MACHINE[state.phase].has(type) || (state.paused && !WHILE_PAUSED.has(type))) return false;
  if ((state.phase === 'roundIntro' || state.phase === 'playPass') && CLOCK.includes(type)) return false;
  if (state.phase === 'faceoff') {
    const step = state.round?.faceoff.step;
    if (type === 'BUZZ') return step === 'open';
    if (type === 'SET_TEAM') return step === 'open' || step === 'first';
    if (type === 'REVEAL' || type === 'WRONG') return step === 'first' || step === 'second';
    if (CLOCK.includes(type)) return step !== 'ready';
  }
  if (state.phase === 'steal' && !state.round?.stealAnnounced) {
    if (type === 'REVEAL' || type === 'WRONG' || CLOCK.includes(type)) return false;
  }
  return true;
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

export const other = (t: TeamId): TeamId => (t === 0 ? 1 : 0);

export function remainingMs(timer: Timer, now: number): number {
  return timer.startedAt === null ? timer.remaining : Math.max(0, timer.remaining - (now - timer.startedAt));
}

const stopped = (seconds: number): Timer => ({ duration: seconds * 1000, remaining: seconds * 1000, startedAt: null });
const halt = (timer: Timer, now: number): Timer => ({ ...timer, remaining: remainingMs(timer, now), startedAt: null });
const wrap = (n: number, size: number) => ((n % size) + size) % size;

function setAt<T>(list: readonly T[], index: number, value: T): T[] {
  const copy = [...list];
  copy[index] = value;
  return copy;
}

const pair = <T,>(p: readonly [T, T], team: TeamId, value: T): [T, T] => (team === 0 ? [value, p[1]] : [p[0], value]);

export function rosterSize(state: GameState, team: TeamId): number {
  return Math.max(1, state.config.teams[team].players.length);
}

export function answersInPlay(round: RoundState): number {
  return round.kind === 'tiebreaker' ? 1 : round.revealed.length;
}

export function hiddenCount(round: RoundState): number {
  return round.revealed.slice(0, answersInPlay(round)).filter((r) => !r).length;
}

export function entryPoints(finale: FinaleState, bank: Bank, leg: 0 | 1, i: number): number {
  const entry = finale.entries[leg][i];
  if (!entry || entry.match === null) return 0;
  if (leg === 1 && finale.entries[0][i]?.match === entry.match) return 0;
  return bank.get(finale.questionIds[i])?.answers[entry.match]?.points ?? 0;
}

/** Points shown to the audience so far. */
export function finaleTotal(finale: FinaleState, bank: Bank, leg?: 0 | 1): number {
  let total = 0;
  for (const l of [0, 1] as const) {
    if (leg !== undefined && leg !== l) continue;
    finale.shown[l].forEach((s, i) => {
      if (s === 2) total += entryPoints(finale, bank, l, i);
    });
  }
  return total;
}

export function initialState(config: GameConfig = defaultConfig()): GameState {
  return {
    version: STATE_VERSION,
    config,
    phase: 'setup',
    rng: 1,
    used: [],
    scores: [0, 0],
    schedule: [],
    plan: [],
    finalePlan: [],
    round: null,
    teamIntro: 0,
    repCursor: [0, 0],
    finale: null,
    winner: null,
    log: [],
    timer: stopped(config.answerSeconds),
    paused: false,
    resumeTimer: false,
    cue: { id: 0, type: 'none', at: 0 },
  };
}

/* ------------------------------------------------------------------ */
/* Reducer                                                             */
/* ------------------------------------------------------------------ */

export function reduce(state: GameState, action: Action, ctx: Context): GameState {
  if (!can(state, action.type)) return state;
  const { bank, now } = ctx;
  const round = state.round;
  const cfg = state.config;

  const cue = (type: CueType, extra: Partial<Cue> = {}): Cue => ({ id: state.cue.id + 1, type, at: now, ...extra });
  const question = (id: string): Question => {
    const q = bank.get(id);
    if (!q) throw new Error(`Question ${id} is not in the bank.`);
    return q;
  };
  const reserved = () => new Set([...state.used, ...state.plan, ...state.finalePlan]);

  /* ---- round lifecycle ---- */

  const buildRound = (base: GameState, index: number, kind: RoundState['kind'], rc: RoundConfig, id: string): GameState => {
    const n = question(id).answers.length;
    const reps: [number, number] = [wrap(base.repCursor[0], rosterSize(base, 0)), wrap(base.repCursor[1], rosterSize(base, 1))];
    return {
      ...base,
      phase: 'roundIntro',
      winner: null,
      finale: null,
      used: base.used.includes(id) ? base.used : [...base.used, id],
      repCursor: [reps[0] + 1, reps[1] + 1],
      round: {
        index,
        kind,
        cfg: rc,
        questionId: id,
        revealed: Array(n).fill(false),
        late: Array(n).fill(false),
        bank: 0,
        strikes: 0,
        faceoff: { step: 'ready', reps, turn: null, first: null, misses: 0 },
        control: null,
        turn: [reps[0] + 1, reps[1] + 1].map((x, t) => wrap(x, rosterSize(base, t as TeamId))) as [number, number],
        stealAnnounced: false,
        result: null,
      },
      timer: stopped(cfg.faceoffSeconds),
      cue: cue('roundIntro', { n: rc.multiplier }),
    };
  };

  const startRound = (base: GameState, index: number): GameState => {
    let next = base;
    let id: string | undefined = base.plan[index];
    if (!id || base.used.includes(id)) {
      const [q, rng] = drawQuestion({ bank, config: cfg, exclude: reserved(), seed: base.rng }, { category: base.schedule[index].category });
      if (!q) return finishMain(base);
      id = q.id;
      next = { ...base, rng, plan: setAt(base.plan, index, id) };
    }
    return buildRound(next, index, 'standard', next.schedule[index], id);
  };

  const startTiebreaker = (base: GameState): GameState => {
    const draw = { bank, config: cfg, exclude: reserved(), seed: base.rng };
    let [q, rng] = drawQuestion(draw, { category: 'mixed', test: (x) => x.lightning && x.answers[0].points >= 30 });
    if (!q) [q, rng] = drawQuestion(draw, { category: 'mixed' });
    if (!q) return { ...base, phase: 'end', round: null, winner: null, cue: cue('transition') };
    return buildRound({ ...base, rng }, base.schedule.length, 'tiebreaker', { name: 'Sudden Death', category: 'mixed', multiplier: 1 }, q.id);
  };

  function finishMain(base: GameState): GameState {
    const [a, b] = base.scores;
    if (a === b) return startTiebreaker(base);
    const winner: TeamId = a > b ? 0 : 1;
    return { ...base, phase: 'winner', round: null, winner, cue: cue('winner', { team: winner }) };
  }

  const advance = (): GameState => {
    if (!round) return state;
    if (round.kind === 'tiebreaker') return finishMain(state);
    const next = round.index + 1;
    if (cfg.mode === 'target' && Math.max(...state.scores) >= cfg.targetScore) return finishMain(state);
    if (next < state.schedule.length) return startRound(state, next);
    if (cfg.mode === 'rounds') return finishMain(state);
    const multiplier = Math.max(1, ...state.schedule.map((r) => r.multiplier));
    return startRound({ ...state, schedule: [...state.schedule, { ...EXTRA_ROUND, multiplier }] }, next);
  };

  const resolve = (r: RoundState, winner: TeamId | null, reason: RoundResult['reason'], points: number, c: Cue): GameState => {
    const result: RoundResult = { winner, reason, points: points * r.cfg.multiplier };
    return {
      ...state,
      phase: 'roundEnd',
      round: { ...r, result },
      scores: winner === null ? state.scores : pair(state.scores, winner, state.scores[winner] + result.points),
      log: [...state.log, { label: r.cfg.name, multiplier: r.cfg.multiplier, questionId: r.questionId, result }],
      timer: stopped(cfg.answerSeconds),
      cue: c,
    };
  };

  const takeControl = (r: RoundState, team: TeamId, c: Partial<Cue>): GameState => ({
    ...state,
    phase: 'playPass',
    round: { ...r, control: team, faceoff: { ...r.faceoff, turn: null } },
    timer: stopped(cfg.answerSeconds),
    cue: cue('control', { team, ...c }),
  });

  /** `rank` is the answer index just revealed, or null for a miss. `r` already has the tile turned over. */
  const settleFaceoff = (r: RoundState, rank: number | null): GameState => {
    const f = r.faceoff;
    const team = f.turn!;
    const hit = { n: rank ?? undefined, text: rank === null ? 'miss' : 'hit' };
    if (r.kind === 'tiebreaker' && rank === 0) {
      return resolve(r, team, 'tiebreaker', r.bank, cue('stealWin', { team, n: 0, text: 'tiebreaker' }));
    }
    if (f.step === 'first') {
      if (rank === 0) return takeControl(r, team, hit);
      return {
        ...state,
        round: { ...r, faceoff: { ...f, step: 'second', turn: other(team), first: { team, rank } } },
        timer: stopped(cfg.faceoffSeconds),
        cue: rank === null ? cue('miss', { team }) : cue('correct', { team, n: rank }),
      };
    }
    const first = f.first!;
    if (rank !== null && (first.rank === null || rank < first.rank)) return takeControl(r, team, hit);
    if (first.rank !== null) return takeControl(r, first.team, hit);
    const reps = f.reps.map((x, t) => wrap(x + 1, rosterSize(state, t as TeamId))) as [number, number];
    return {
      ...state,
      repCursor: [reps[0] + 1, reps[1] + 1],
      round: {
        ...r,
        turn: reps.map((x, t) => wrap(x + 1, rosterSize(state, t as TeamId))) as [number, number],
        faceoff: { step: 'open', reps, turn: null, first: null, misses: f.misses + 1 },
      },
      timer: stopped(cfg.faceoffSeconds),
      cue: cue('miss', { team }),
    };
  };

  const nextPlayer = (r: RoundState): RoundState =>
    r.control === null ? r : { ...r, turn: pair(r.turn, r.control, wrap(r.turn[r.control] + 1, rosterSize(state, r.control))) };

  /* ---- finale ---- */
  const fin = state.finale;

  const nextOpen = (f: FinaleState, from: number): number => {
    const n = f.questionIds.length;
    for (let step = 1; step <= n; step++) {
      const i = (from + step) % n;
      if (!f.entries[f.leg][i]) return i;
    }
    return -1;
  };

  const finaleNext = (f: FinaleState): GameState => {
    switch (f.step) {
      case 'pick':
        return { ...state, finale: { ...f, step: 'ready' }, used: [...new Set([...state.used, ...f.questionIds])], cue: cue('finaleIntro') };
      case 'ready': {
        const seconds = cfg.finaleTimers[f.leg];
        return { ...state, finale: { ...f, step: 'run', current: 0 }, timer: { ...stopped(seconds), startedAt: now }, cue: cue('timerStart') };
      }
      case 'run':
        return state;
      case 'review':
        return { ...state, finale: { ...f, step: 'reveal' }, cue: cue('transition') };
      case 'reveal': {
        const i = f.shown[f.leg].findIndex((s) => s < 2);
        if (i === -1) {
          if (f.leg === 0) {
            return { ...state, finale: { ...f, leg: 1, step: 'ready', current: 0 }, timer: stopped(cfg.finaleTimers[1]), cue: cue('finaleIntro') };
          }
          return { ...state, finale: { ...f, step: 'result', won: false }, cue: cue('finaleLose') };
        }
        const stage = f.shown[f.leg][i] + 1;
        const shown: FinaleState['shown'] = f.leg === 0
          ? [setAt(f.shown[0], i, stage), f.shown[1]]
          : [f.shown[0], setAt(f.shown[1], i, stage)];
        const after = { ...f, shown };
        if (stage === 1) return { ...state, finale: after, cue: cue('finaleAnswer', { n: i }) };
        const points = entryPoints(f, bank, f.leg, i);
        if (finaleTotal(after, bank) >= cfg.finaleThreshold) {
          return { ...state, finale: { ...after, step: 'result', won: true }, cue: cue('finaleWin', { n: points, team: f.team }) };
        }
        return { ...state, finale: after, cue: cue(points ? 'finalePoints' : 'finaleZero', { n: points }) };
      }
      case 'result':
        return { ...state, phase: 'end', cue: cue('transition') };
    }
  };

  /* ---- actions ---- */

  switch (action.type) {
    case 'START_GAME':
    case 'RESTART': {
      const config = action.type === 'START_GAME' ? action.config : cfg;
      const avoid = new Set(action.type === 'START_GAME' ? action.avoid : state.used);
      let seed = action.seed | 0;
      const plan: string[] = [];
      const taken = new Set<string>();
      const manual = config.selection === 'manual';
      // Hand-picked questions are claimed first so a random draw can't take them.
      const picks = config.rounds.map((r) => {
        if (!manual || !r.questionId || !bank.has(r.questionId) || taken.has(r.questionId)) return null;
        taken.add(r.questionId);
        return r.questionId;
      });
      if (manual && config.finaleEnabled) config.finaleQuestionIds.forEach((id) => bank.has(id) && taken.add(id));
      config.rounds.forEach((r, i) => {
        let id = picks[i];
        if (!id) {
          const [q, s] = drawQuestion({ bank, config, exclude: taken, avoid, seed }, { category: r.category });
          seed = s;
          id = q?.id ?? '';
        }
        if (id) taken.add(id);
        plan.push(id);
      });
      let finalePlan: string[] = [];
      if (config.finaleEnabled) {
        [finalePlan, seed] = drawFinale({ bank, config, exclude: new Set(plan), avoid, seed });
      }
      return {
        ...initialState(config),
        phase: 'standby',
        rng: seed,
        schedule: config.rounds.map((r) => ({ ...r })),
        plan,
        finalePlan,
        cue: cue('transition'),
      };
    }

    case 'BACK_TO_SETUP':
      return { ...initialState(cfg), cue: cue('none') };

    case 'NEXT':
      switch (state.phase) {
        case 'standby':
          return { ...state, phase: 'opening', cue: cue('opening') };
        case 'opening':
          return { ...state, phase: 'teams', teamIntro: 0, cue: cue('teamIntro', { team: 0 }) };
        case 'teams':
          if (state.teamIntro === 0) return { ...state, teamIntro: 1, cue: cue('teamIntro', { team: 1 }) };
          return startRound(state, 0);
        case 'roundIntro':
          return { ...state, phase: 'faceoff', round: { ...round!, faceoff: { ...round!.faceoff, step: 'open' } }, cue: cue('faceoffOpen') };
        case 'faceoff':
          if (round?.faceoff.step !== 'ready') return state;
          return { ...state, round: { ...round, faceoff: { ...round.faceoff, step: 'open' } }, cue: cue('faceoffOpen') };
        case 'steal':
          return reduce(state, { type: 'BEGIN_STEAL' }, ctx);
        case 'roundEnd':
          return round && hiddenCount(round) > 0 ? reduce(state, { type: 'REVEAL_ALL' }, ctx) : advance();
        case 'winner': {
          if (!cfg.finaleEnabled || state.finalePlan.length === 0 || state.winner === null) return { ...state, phase: 'end', cue: cue('transition') };
          const n = state.finalePlan.length;
          const blank = () => Array(n).fill(null);
          return {
            ...state,
            phase: 'finale',
            finale: {
              team: state.winner,
              players: [0, Math.min(1, rosterSize(state, state.winner) - 1)],
              questionIds: state.finalePlan,
              leg: 0,
              step: 'pick',
              current: 0,
              entries: [blank(), blank()],
              shown: [Array(n).fill(0), Array(n).fill(0)],
              won: null,
              topShown: false,
            },
            timer: stopped(cfg.finaleTimers[0]),
            cue: cue('finaleIntro'),
          };
        }
        case 'finale':
          return fin ? finaleNext(fin) : state;
        default:
          return state;
      }

    case 'BUZZ': {
      if (!round || round.faceoff.step !== 'open') return state;
      return {
        ...state,
        round: { ...round, faceoff: { ...round.faceoff, step: 'first', turn: action.team, first: null } },
        timer: { ...stopped(cfg.faceoffSeconds) },
        cue: cue('buzz', { team: action.team }),
      };
    }

    case 'RENAME_TEAM': {
      const name = action.name.trim().slice(0, 28);
      if (!name || name === cfg.teams[action.team].name) return state;
      const team = { ...cfg.teams[action.team], name };
      return { ...state, config: { ...cfg, teams: pair(cfg.teams, action.team, team) }, cue: cue('none') };
    }

    case 'SET_TEAM': {
      if (state.phase === 'finale') return reduce(state, { type: 'FINALE_TEAM', team: action.team }, ctx);
      if (!round) return state;
      if (state.phase === 'faceoff') {
        const f = round.faceoff;
        if (f.step === 'open') return reduce(state, { type: 'BUZZ', team: action.team }, ctx);
        // Correcting a mis-registered buzz before anyone has answered.
        if (f.step === 'first' && f.turn !== action.team) {
          return { ...state, round: { ...round, faceoff: { ...f, turn: action.team } }, cue: cue('buzz', { team: action.team }) };
        }
        return state;
      }
      if (round.control === action.team) return state;
      return { ...state, round: { ...round, control: action.team }, cue: cue('transition') };
    }

    case 'SET_PLAYER':
      if (!round) return state;
      return { ...state, round: { ...round, turn: pair(round.turn, action.team, wrap(action.index, rosterSize(state, action.team))) }, cue: cue('none') };

    case 'SET_REP': {
      if (!round || (state.phase !== 'faceoff' && state.phase !== 'roundIntro')) return state;
      const size = rosterSize(state, action.team);
      const index = wrap(action.index, size);
      return {
        ...state,
        repCursor: pair(state.repCursor, action.team, index + 1),
        round: {
          ...round,
          turn: pair(round.turn, action.team, wrap(index + 1, size)),
          faceoff: { ...round.faceoff, reps: pair(round.faceoff.reps, action.team, index) },
        },
        cue: cue('none'),
      };
    }

    case 'REVEAL': {
      const i = action.index;
      if (!round || i < 0 || i >= round.revealed.length) return state;
      if (round.kind === 'tiebreaker' && i !== 0) return state;
      const answering = round.faceoff.step === 'first' || round.faceoff.step === 'second';
      if (state.phase === 'faceoff' && !answering) return state;
      if (round.revealed[i]) {
        return state.phase === 'roundEnd' ? state : reduce(state, { type: 'DUPLICATE', index: i }, ctx);
      }
      const points = question(round.questionId).answers[i].points;
      const shown: RoundState = { ...round, revealed: setAt(round.revealed, i, true) };
      const banked: RoundState = { ...shown, bank: round.bank + points };

      if (state.phase === 'roundEnd') {
        return { ...state, round: { ...shown, late: setAt(round.late, i, true) }, cue: cue('revealAll', { n: 1 }) };
      }
      if (state.phase === 'faceoff') return settleFaceoff(banked, i);
      if (state.phase === 'steal') {
        const thief = other(round.control!);
        const won = cfg.stealRule === 'bankPlus' ? banked : shown;
        return resolve(won, thief, 'steal', won.bank, cue('stealWin', { team: thief, n: i }));
      }
      if (hiddenCount(banked) === 0) {
        return resolve(banked, round.control, 'clear', banked.bank, cue('clear', { team: round.control!, n: i }));
      }
      return {
        ...state,
        round: nextPlayer(banked),
        timer: stopped(cfg.answerSeconds),
        cue: cue(i === 0 ? 'topAnswer' : 'correct', { team: round.control!, n: i }),
      };
    }

    case 'WRONG': {
      if (!round) return state;
      if (state.phase === 'faceoff') {
        return round.faceoff.turn === null ? state : settleFaceoff(round, null);
      }
      if (state.phase === 'steal') {
        return resolve(round, round.control, 'defend', round.bank, cue('stealFail', { team: round.control! }));
      }
      const strikes = round.strikes + 1;
      if (strikes >= MAX_STRIKES) {
        return {
          ...state,
          phase: 'steal',
          round: { ...round, strikes: MAX_STRIKES, stealAnnounced: false },
          timer: stopped(cfg.stealSeconds),
          cue: cue('strike', { n: MAX_STRIKES, team: round.control! }),
        };
      }
      return { ...state, round: nextPlayer({ ...round, strikes }), timer: stopped(cfg.answerSeconds), cue: cue('strike', { n: strikes, team: round.control! }) };
    }

    case 'DUPLICATE':
      return { ...state, cue: cue('duplicate', { n: action.index }) };

    case 'CHOOSE': {
      if (!round || round.control === null) return state;
      const control = action.choice === 'play' ? round.control : other(round.control);
      return { ...state, phase: 'play', round: { ...round, control }, timer: stopped(cfg.answerSeconds), cue: cue(action.choice, { team: control }) };
    }

    case 'BEGIN_STEAL':
      if (!round || round.stealAnnounced) return state;
      return { ...state, round: { ...round, stealAnnounced: true }, timer: stopped(cfg.stealSeconds), cue: cue('stealReady', { team: other(round.control!) }) };

    case 'SET_STRIKES': {
      const strikes = Math.max(0, Math.min(MAX_STRIKES - 1, action.strikes));
      return round ? { ...state, round: { ...round, strikes }, cue: cue('none') } : state;
    }

    case 'REVEAL_ALL': {
      if (!round) return state;
      const n = hiddenCount(round);
      if (n === 0) return state;
      return {
        ...state,
        round: { ...round, late: round.revealed.map((r, i) => round.late[i] || !r), revealed: round.revealed.map(() => true) },
        cue: cue('revealAll', { n }),
      };
    }

    case 'REPLACE_QUESTION': {
      const wanted = action.questionId;
      const blocked = reserved();
      const usable = (id: string) => bank.has(id) && !blocked.has(id);
      if (wanted && !usable(wanted)) return state;
      if (state.phase === 'finale') {
        const i = action.index ?? -1;
        if (!fin || fin.leg !== 0 || (fin.step !== 'pick' && fin.step !== 'ready') || !fin.questionIds[i]) return state;
        const [q, rng] = wanted
          ? [question(wanted), state.rng]
          : drawQuestion({ bank, config: cfg, exclude: blocked, seed: state.rng }, { category: 'mixed', test: (x) => x.lightning });
        if (!q) return state;
        const ids = setAt(fin.questionIds, i, q.id);
        return {
          ...state, rng, finalePlan: ids, finale: { ...fin, questionIds: ids },
          used: [...new Set([...state.used, fin.questionIds[i], q.id])], cue: cue('none'),
        };
      }
      if (!round) return state;
      const [q, rng] = wanted
        ? [question(wanted), state.rng]
        : drawQuestion(
            { bank, config: cfg, exclude: blocked, seed: state.rng },
            { category: round.cfg.category, test: round.kind === 'tiebreaker' ? (x) => x.answers[0].points >= 30 : undefined },
          );
      if (!q) return state;
      const reps = round.faceoff.reps;
      const base: GameState = {
        ...state,
        rng,
        repCursor: [reps[0], reps[1]],
        plan: round.kind === 'standard' ? setAt(state.plan, round.index, q.id) : state.plan,
      };
      const rebuilt = buildRound(base, round.index, round.kind, round.cfg, q.id);
      return state.phase === 'roundIntro' ? { ...rebuilt, cue: cue('none') } : {
        ...rebuilt,
        phase: 'faceoff',
        round: { ...rebuilt.round!, faceoff: { ...rebuilt.round!.faceoff, step: 'open' } },
        cue: cue('faceoffOpen'),
      };
    }

    case 'VOID_ROUND':
      return round ? resolve(round, null, 'void', 0, cue('transition')) : state;

    case 'GOTO_ROUND':
      return state.schedule[action.index] ? startRound(state, action.index) : state;

    case 'ADD_ROUND': {
      const [q, rng] = drawQuestion({ bank, config: cfg, exclude: reserved(), seed: state.rng }, { category: action.round.category });
      if (!q) return state;
      const added: GameState = { ...state, rng, schedule: [...state.schedule, action.round], plan: [...state.plan, q.id], cue: cue('none') };
      return state.phase === 'winner' ? startRound(added, added.schedule.length - 1) : added;
    }

    case 'END_MAIN_GAME':
      return state.phase === 'winner' ? state : finishMain(state);

    case 'ADJUST_SCORE': {
      const scores = pair(state.scores, action.team, Math.max(0, state.scores[action.team] + action.delta));
      if (state.phase === 'winner' && scores[0] === scores[1]) return startTiebreaker({ ...state, scores });
      const winner = state.phase === 'winner' ? (scores[0] > scores[1] ? 0 : 1) : state.winner;
      return { ...state, scores, winner, cue: cue('none') };
    }

    case 'TIMER_TOGGLE': {
      if (fin && fin.step !== 'run') return state;
      const left = remainingMs(state.timer, now);
      if (state.timer.startedAt !== null) return { ...state, timer: halt(state.timer, now) };
      return { ...state, timer: { ...state.timer, remaining: left > 0 ? left : state.timer.duration, startedAt: now } };
    }

    case 'TIMER_RESET':
      return { ...state, timer: stopped(action.seconds ?? state.timer.duration / 1000) };

    case 'TIMER_EXPIRED':
      if (state.timer.startedAt === null || remainingMs(state.timer, now) > 0) return state;
      return {
        ...state,
        timer: { ...state.timer, remaining: 0, startedAt: null },
        finale: fin?.step === 'run' ? { ...fin, step: 'review' } : fin,
        cue: cue('timeUp'),
      };

    case 'PAUSE':
      if (state.paused) return state;
      return { ...state, paused: true, resumeTimer: state.timer.startedAt !== null, timer: halt(state.timer, now) };

    case 'RESUME':
      if (!state.paused) return state;
      return { ...state, paused: false, resumeTimer: false, timer: state.resumeTimer ? { ...state.timer, startedAt: now } : state.timer };

    case 'FINALE_TEAM':
      if (!fin || fin.step !== 'pick' || fin.team === action.team) return state;
      return { ...state, finale: { ...fin, team: action.team, players: [0, Math.min(1, rosterSize(state, action.team) - 1)] }, cue: cue('none') };

    case 'FINALE_PICK': {
      if (!fin || (fin.step !== 'pick' && fin.step !== 'ready')) return state;
      const players = pair(fin.players, action.slot, action.player);
      // Picking the partner's seat swaps the two instead of doubling up.
      if (players[0] === players[1]) players[action.slot === 0 ? 1 : 0] = fin.players[action.slot];
      return { ...state, finale: { ...fin, players }, cue: cue('none') };
    }

    case 'FINALE_ANSWER': {
      const text = action.text.trim();
      if (!fin || fin.step !== 'run' || !text) return state;
      const i = fin.current;
      const q = question(fin.questionIds[i]);
      let match = bestMatch(text, q);
      const earlier = fin.leg === 1 ? fin.entries[0][i] : null;
      const same = !!earlier && ((match !== null && earlier.match === match) || normalize(earlier.text) === normalize(text));
      if (same && !action.force) return { ...state, cue: cue('finaleDuplicate', { n: i }) };
      if (same) match = null;
      const mine = setAt(fin.entries[fin.leg], i, { text, match });
      const f: FinaleState = { ...fin, entries: fin.leg === 0 ? [mine, fin.entries[1]] : [fin.entries[0], mine] };
      const next = nextOpen(f, i);
      if (next === -1) return { ...state, finale: { ...f, step: 'review' }, timer: halt(state.timer, now), cue: cue('transition') };
      return { ...state, finale: { ...f, current: next } };
    }

    case 'FINALE_PASS': {
      if (!fin || fin.step !== 'run') return state;
      const next = nextOpen(fin, fin.current);
      return next === -1 ? state : { ...state, finale: { ...fin, current: next } };
    }

    case 'FINALE_GOTO':
      if (!fin || fin.step !== 'run' || !fin.questionIds[action.index]) return state;
      return { ...state, finale: { ...fin, current: action.index } };

    case 'FINALE_DUPLICATE':
      return fin?.step === 'run' && fin.leg === 1 ? { ...state, cue: cue('finaleDuplicate', { n: fin.current }) } : state;

    case 'FINALE_MATCH': {
      if (!fin || (fin.step !== 'review' && fin.step !== 'reveal')) return state;
      const i = action.index;
      if (fin.shown[fin.leg][i] === 2) return state;
      const text = (action.text ?? fin.entries[fin.leg][i]?.text ?? '').trim();
      const label = text || (action.match === null ? '' : question(fin.questionIds[i]).answers[action.match].text);
      const mine = setAt(fin.entries[fin.leg], i, label ? { text: label, match: action.match } : null);
      return { ...state, finale: { ...fin, entries: fin.leg === 0 ? [mine, fin.entries[1]] : [fin.entries[0], mine] }, cue: cue('none') };
    }

    case 'FINALE_STOP':
      if (!fin || fin.step !== 'run') return state;
      return { ...state, finale: { ...fin, step: 'review' }, timer: halt(state.timer, now), cue: cue('transition') };

    case 'FINALE_TOP':
      return fin?.step === 'result' ? { ...state, finale: { ...fin, topShown: true }, cue: cue('revealAll', { n: fin.questionIds.length }) } : state;
  }
}

/* ------------------------------------------------------------------ */
/* Undo / redo                                                         */
/* ------------------------------------------------------------------ */

export interface History {
  past: GameState[];
  present: GameState;
  future: GameState[];
}

export const HISTORY_LIMIT = 80;
const NOT_UNDOABLE = new Set<ActionType>(['TIMER_TOGGLE', 'TIMER_RESET', 'PAUSE', 'RESUME', 'START_GAME', 'DUPLICATE', 'FINALE_DUPLICATE']);

export function dispatchHistory(h: History, action: Action, ctx: Context): History {
  const present = reduce(h.present, action, ctx);
  if (present === h.present) return h;
  if (action.type === 'START_GAME' || action.type === 'BACK_TO_SETUP') return { past: [], present, future: [] };
  if (NOT_UNDOABLE.has(action.type)) return { ...h, present };
  // A finale duplicate only plays a buzzer, so there is nothing to undo.
  if (action.type === 'FINALE_ANSWER' && present.finale === h.present.finale) return { ...h, present };
  return { past: [...h.past, h.present].slice(-HISTORY_LIMIT), present, future: [] };
}

/** Restores a snapshot without replaying its sounds, and without letting a stale clock run. */
function restore(snapshot: GameState, from: GameState, now: number): GameState {
  const sameClock = snapshot.phase === from.phase && snapshot.finale?.step === from.finale?.step && snapshot.finale?.leg === from.finale?.leg
    && snapshot.timer.duration === from.timer.duration;
  return {
    ...snapshot,
    paused: from.paused,
    resumeTimer: from.resumeTimer,
    timer: sameClock ? from.timer : halt({ ...snapshot.timer, remaining: snapshot.timer.remaining, startedAt: null }, now),
    cue: { id: from.cue.id + 1, type: 'none', at: now },
  };
}

export function undo(h: History, now: number): History {
  const prev = h.past[h.past.length - 1];
  if (!prev) return h;
  return { past: h.past.slice(0, -1), present: restore(prev, h.present, now), future: [h.present, ...h.future] };
}

export function redo(h: History, now: number): History {
  const [next, ...rest] = h.future;
  if (!next) return h;
  return { past: [...h.past, h.present], present: restore(next, h.present, now), future: rest };
}
