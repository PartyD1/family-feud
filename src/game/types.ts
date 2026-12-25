export type Category = 'everyday' | 'america' | 'desi' | 'bollywood' | 'family';
export type Difficulty = 'easy' | 'medium' | 'hard';
export type TeamId = 0 | 1;

export interface Answer {
  text: string;
  points: number;
  synonyms: string[];
}

export interface Question {
  id: string;
  category: Category;
  question: string;
  difficulty: Difficulty;
  lightning: boolean;
  answers: Answer[];
}

export interface TeamConfig {
  name: string;
  /** The first player listed is the captain. */
  players: string[];
}

export interface RoundConfig {
  name: string;
  category: Category | 'mixed';
  multiplier: number;
  /** Used only when `selection` is "manual". */
  questionId?: string;
}

/** `bank`: the stealing team wins the bank only. `bankPlus`: the stolen answer's points are added too. */
export type StealRule = 'bank' | 'bankPlus';
export type DifficultySetting = 'any' | 'easy' | 'tougher';

export interface GameConfig {
  title: string;
  tagline: string;
  teams: [TeamConfig, TeamConfig];
  mode: 'rounds' | 'target';
  targetScore: number;
  rounds: RoundConfig[];
  categories: Category[];
  difficulty: DifficultySetting;
  selection: 'random' | 'manual';
  finaleEnabled: boolean;
  finaleQuestionIds: string[];
  finaleTimers: [number, number];
  finaleThreshold: number;
  stealRule: StealRule;
  answerSeconds: number;
  faceoffSeconds: number;
  stealSeconds: number;
  sound: boolean;
}

export type Phase =
  | 'setup'
  | 'standby'
  | 'opening'
  | 'teams'
  | 'roundIntro'
  | 'faceoff'
  | 'playPass'
  | 'play'
  | 'steal'
  | 'roundEnd'
  | 'winner'
  | 'finale'
  | 'end';

export interface Timer {
  duration: number;
  /** Milliseconds left when the timer was last stopped. */
  remaining: number;
  /** Epoch ms when the timer was last started, or null when stopped. */
  startedAt: number | null;
}

export type CueType =
  | 'none' | 'opening' | 'teamIntro' | 'roundIntro' | 'faceoffOpen' | 'buzz' | 'correct' | 'topAnswer'
  | 'miss' | 'strike' | 'duplicate' | 'control' | 'play' | 'pass' | 'stealReady' | 'stealWin' | 'stealFail'
  | 'clear' | 'revealAll' | 'timerStart' | 'timeUp' | 'winner' | 'finaleIntro' | 'finaleAnswer'
  | 'finalePoints' | 'finaleZero' | 'finaleDuplicate' | 'finaleWin' | 'finaleLose' | 'transition';

/** A one-shot moment: drives sound effects and transient full-screen graphics. */
export interface Cue {
  id: number;
  type: CueType;
  at: number;
  team?: TeamId;
  n?: number;
  text?: string;
}

export interface Faceoff {
  step: 'ready' | 'open' | 'first' | 'second';
  reps: [number, number];
  /** Team currently answering. */
  turn: TeamId | null;
  first: { team: TeamId; rank: number | null } | null;
  /** How many pairs have both missed. */
  misses: number;
}

export interface RoundResult {
  winner: TeamId | null;
  points: number;
  reason: 'clear' | 'steal' | 'defend' | 'tiebreaker' | 'void';
}

export interface RoundState {
  index: number;
  kind: 'standard' | 'tiebreaker';
  cfg: RoundConfig;
  questionId: string;
  revealed: boolean[];
  /** Tiles turned over after the round was already decided. */
  late: boolean[];
  /** Unmultiplied points. */
  bank: number;
  strikes: number;
  faceoff: Faceoff;
  control: TeamId | null;
  turn: [number, number];
  stealAnnounced: boolean;
  result: RoundResult | null;
}

export interface FinaleEntry {
  text: string;
  /** Index into the question's answers; null = not on the board. */
  match: number | null;
}

export type FinaleStep = 'pick' | 'ready' | 'run' | 'review' | 'reveal' | 'result';

export interface FinaleState {
  team: TeamId;
  players: [number, number];
  questionIds: string[];
  leg: 0 | 1;
  step: FinaleStep;
  current: number;
  entries: [(FinaleEntry | null)[], (FinaleEntry | null)[]];
  /** Per leg and question: 0 hidden, 1 answer shown, 2 points shown. */
  shown: [number[], number[]];
  won: boolean | null;
  topShown: boolean;
}

export interface HistoryItem {
  label: string;
  multiplier: number;
  questionId: string;
  result: RoundResult;
}

export interface GameState {
  version: number;
  config: GameConfig;
  phase: Phase;
  rng: number;
  used: string[];
  scores: [number, number];
  /** Rounds actually scheduled, including extra rounds added on the fly. */
  schedule: RoundConfig[];
  /** Pre-drawn question for each scheduled round. */
  plan: string[];
  finalePlan: string[];
  round: RoundState | null;
  teamIntro: TeamId;
  repCursor: [number, number];
  finale: FinaleState | null;
  winner: TeamId | null;
  log: HistoryItem[];
  timer: Timer;
  paused: boolean;
  /** Whether resuming should restart the clock. */
  resumeTimer: boolean;
  cue: Cue;
}

export type Action =
  | { type: 'START_GAME'; config: GameConfig; seed: number; avoid?: string[]; now?: number }
  | { type: 'NEXT' }
  | { type: 'BUZZ'; team: TeamId }
  | { type: 'REVEAL'; index: number }
  | { type: 'WRONG' }
  | { type: 'DUPLICATE'; index?: number }
  | { type: 'CHOOSE'; choice: 'play' | 'pass' }
  | { type: 'SET_TEAM'; team: TeamId }
  | { type: 'RENAME_TEAM'; team: TeamId; name: string }
  | { type: 'SET_PLAYER'; team: TeamId; index: number }
  | { type: 'SET_REP'; team: TeamId; index: number }
  | { type: 'BEGIN_STEAL' }
  | { type: 'REVEAL_ALL' }
  | { type: 'REPLACE_QUESTION'; questionId?: string; index?: number }
  | { type: 'VOID_ROUND' }
  | { type: 'GOTO_ROUND'; index: number }
  | { type: 'ADD_ROUND'; round: RoundConfig }
  | { type: 'END_MAIN_GAME' }
  | { type: 'ADJUST_SCORE'; team: TeamId; delta: number }
  | { type: 'SET_STRIKES'; strikes: number }
  | { type: 'TIMER_TOGGLE' }
  | { type: 'TIMER_RESET'; seconds?: number }
  | { type: 'TIMER_EXPIRED' }
  | { type: 'PAUSE' }
  | { type: 'RESUME' }
  | { type: 'FINALE_PICK'; slot: 0 | 1; player: number }
  | { type: 'FINALE_TEAM'; team: TeamId }
  | { type: 'FINALE_ANSWER'; text: string; force?: boolean }
  | { type: 'FINALE_PASS' }
  | { type: 'FINALE_GOTO'; index: number }
  | { type: 'FINALE_MATCH'; index: number; match: number | null; text?: string }
  | { type: 'FINALE_DUPLICATE' }
  | { type: 'FINALE_STOP' }
  | { type: 'FINALE_TOP' }
  | { type: 'RESTART'; seed: number }
  | { type: 'BACK_TO_SETUP' };

export type ActionType = Action['type'];
export type Bank = ReadonlyMap<string, Question>;
