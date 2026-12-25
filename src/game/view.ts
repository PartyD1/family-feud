import type { Bank, Cue, FinaleStep, GameState, Phase, TeamId, Timer } from './types';
import { answersInPlay, entryPoints, finaleTotal, other } from './engine';

/**
 * Everything the TV is allowed to know. Hidden answers are never included, so they can't
 * leak through the audience window, its storage, or the sync channel.
 */
export interface AudienceView {
  /** Code for joining with a phone buzzer. */
  room?: string;
  phase: Phase;
  title: string;
  tagline: string;
  teams: [TeamView, TeamView];
  teamIntro: TeamId;
  round: RoundView | null;
  finale: FinaleView | null;
  winner: TeamId | null;
  timer: Timer;
  paused: boolean;
  cue: Cue;
}

export interface TeamView {
  name: string;
  players: string[];
  score: number;
}

export interface TileView {
  revealed: boolean;
  late: boolean;
  text?: string;
  points?: number;
}

export interface RoundView {
  number: number;
  total: number;
  name: string;
  multiplier: number;
  kind: 'standard' | 'tiebreaker';
  key: string;
  question: string | null;
  tiles: TileView[];
  bank: number;
  strikes: number;
  control: TeamId | null;
  /** Team in the spotlight. */
  active: TeamId | null;
  /** Who is up right now. */
  player: string | null;
  reps: [string, string];
  step: 'ready' | 'open' | 'first' | 'second';
  stealAnnounced: boolean;
  result: { winner: TeamId | null; points: number; reason: string } | null;
}

export interface FinaleCell {
  shown: number;
  text?: string;
  points?: number;
}

export interface FinaleView {
  team: TeamId;
  players: [string, string];
  step: FinaleStep;
  leg: 0 | 1;
  current: number;
  question: string | null;
  answered: number;
  rows: { question: string | null; cells: [FinaleCell, FinaleCell]; top?: string }[];
  /** True while the second player answers: player one's column is covered. */
  covered: boolean;
  total: number;
  legTotals: [number, number];
  target: number;
  won: boolean | null;
}

export function playerName(state: GameState, team: TeamId, index: number): string {
  const { players, name } = state.config.teams[team];
  return players[index % Math.max(1, players.length)] ?? name;
}

export function captain(state: GameState, team: TeamId): string {
  return playerName(state, team, 0);
}

export function currentPlayer(state: GameState): { team: TeamId; name: string } | null {
  const r = state.round;
  if (!r) return null;
  if (state.phase === 'faceoff' && r.faceoff.turn !== null) {
    return { team: r.faceoff.turn, name: playerName(state, r.faceoff.turn, r.faceoff.reps[r.faceoff.turn]) };
  }
  if (state.phase === 'play' && r.control !== null) return { team: r.control, name: playerName(state, r.control, r.turn[r.control]) };
  if (state.phase === 'steal' && r.control !== null) return { team: other(r.control), name: captain(state, other(r.control)) };
  if (state.phase === 'playPass' && r.control !== null) return { team: r.control, name: state.config.teams[r.control].name };
  return null;
}

export function toView(state: GameState, bank: Bank): AudienceView {
  const { config, round: r, finale: f } = state;
  const team = (t: TeamId): TeamView => ({ name: config.teams[t].name, players: config.teams[t].players, score: state.scores[t] });

  let round: RoundView | null = null;
  if (r) {
    const q = bank.get(r.questionId);
    const asked = state.phase !== 'roundIntro' && !(state.phase === 'faceoff' && r.faceoff.step === 'ready');
    const up = currentPlayer(state);
    round = {
      number: r.index + 1,
      total: state.schedule.length,
      name: r.cfg.name,
      multiplier: r.cfg.multiplier,
      kind: r.kind,
      key: `${r.index}:${r.questionId}`,
      question: asked && q ? q.question : null,
      tiles: r.revealed.slice(0, answersInPlay(r)).map((revealed, i) =>
        revealed && q
          ? { revealed, late: r.late[i], text: q.answers[i].text, points: q.answers[i].points }
          : { revealed: false, late: false }),
      bank: r.bank * r.cfg.multiplier,
      strikes: r.strikes,
      control: r.control,
      active: state.phase === 'roundEnd' ? (r.result?.winner ?? null) : (up?.team ?? null),
      player: up?.name ?? null,
      reps: [playerName(state, 0, r.faceoff.reps[0]), playerName(state, 1, r.faceoff.reps[1])],
      step: r.faceoff.step,
      stealAnnounced: r.stealAnnounced,
      result: r.result ? { ...r.result } : null,
    };
  }

  let finale: FinaleView | null = null;
  if (f && (state.phase === 'finale' || state.phase === 'end')) {
    const cell = (leg: 0 | 1, i: number): FinaleCell => {
      const shown = f.shown[leg][i];
      return {
        shown,
        text: shown >= 1 ? (f.entries[leg][i]?.text ?? 'No answer') : undefined,
        points: shown === 2 ? entryPoints(f, bank, leg, i) : undefined,
      };
    };
    const covered = f.leg === 1 && (f.step === 'ready' || f.step === 'run' || f.step === 'review');
    finale = {
      team: f.team,
      players: [playerName(state, f.team, f.players[0]), playerName(state, f.team, f.players[1])],
      step: f.step,
      leg: f.leg,
      current: f.current,
      question: f.step === 'run' ? (bank.get(f.questionIds[f.current])?.question ?? null) : null,
      answered: f.entries[f.leg].filter(Boolean).length,
      rows: f.questionIds.map((id, i) => {
        const q = bank.get(id);
        const seen = f.shown[0][i] > 0 || f.shown[1][i] > 0;
        return {
          question: !covered && seen && q ? q.question : null,
          cells: covered ? [{ shown: 0 }, { shown: 0 }] : [cell(0, i), cell(1, i)],
          top: f.topShown ? q?.answers[0].text : undefined,
        };
      }),
      covered,
      total: finaleTotal(f, bank),
      legTotals: [finaleTotal(f, bank, 0), finaleTotal(f, bank, 1)],
      target: config.finaleThreshold,
      won: f.won,
    };
  }

  return {
    phase: state.phase,
    title: config.title,
    tagline: config.tagline,
    teams: [team(0), team(1)],
    teamIntro: state.teamIntro,
    round,
    finale,
    winner: state.winner,
    timer: state.timer,
    paused: state.paused,
    cue: state.cue,
  };
}
