import type { GameState, TeamId } from '../game/types';
import { playerName } from '../game/view';

/** What the phones are told. It never includes the question or its answers. */
export interface BuzzState {
  title: string;
  teams: [string, string];
  /** The two players at the podium, once a round is up. */
  reps: [string, string] | null;
  /** Identifies the current chance to buzz; null while buzzers are locked. */
  open: string | null;
  /** Team answering in the face-off, if any. */
  turn: TeamId | null;
  /** True once the other team has had its go and this one answers second. */
  second: boolean;
  /** Set until the face-off question is on screen and buzzers go live. */
  ready: boolean;
  paused: boolean;
}

export type BuzzMessage =
  /** Phone → host: here, and playing for this team. */
  | { t: 'ping'; phone: string; team: TeamId | null }
  /** Phone → host. `open` ties the press to one face-off, so a late one is ignored. */
  | { t: 'buzz'; phone: string; team: TeamId; open: string }
  /** Host → phones: the game, which phone holds each team, and phones the host has removed. */
  | { t: 'state'; state: BuzzState; seats: [string | null, string | null]; removed: string[] };

export const buzzTopic = (room: string) => `buzz:${room}`;

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const newRoom = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), (n) => LETTERS[n % LETTERS.length]).join('');
export const cleanRoom = (raw: string) => raw.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);

export const isOpen = (g: GameState) => g.phase === 'faceoff' && g.round?.faceoff.step === 'open';

export function toBuzzState(g: GameState, open: string | null): BuzzState {
  const f = g.round?.faceoff;
  const facing = !!f && (g.phase === 'faceoff' || g.phase === 'roundIntro');
  return {
    title: g.config.title,
    teams: [g.config.teams[0].name, g.config.teams[1].name],
    reps: facing ? [playerName(g, 0, f.reps[0]), playerName(g, 1, f.reps[1])] : null,
    open: g.paused ? null : open,
    turn: g.phase === 'faceoff' ? f!.turn : null,
    second: g.phase === 'faceoff' && f!.step === 'second',
    ready: facing && (g.phase === 'roundIntro' || f.step === 'ready'),
    paused: g.paused,
  };
}

/** Only the first press of the current face-off counts. */
export const accepts = (g: GameState, open: string | null, pressed: string) => isOpen(g) && !g.paused && open !== null && open === pressed;
