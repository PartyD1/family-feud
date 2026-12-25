import { useSyncExternalStore } from 'react';
import builtIn from '../data/questions.json';
import { STATE_VERSION, dispatchHistory, initialState, redo, remainingMs, undo, type History } from '../game/engine';
import { defaultConfig } from '../game/defaults';
import { validateBank, type BankReport } from '../game/validate';
import { toView } from '../game/view';
import type { Action, GameConfig, GameState, Question, TeamId } from '../game/types';
import { DEFAULT_SHORTCUTS, type Shortcuts } from '../host/shortcuts';
import { play, playCue, playTick, setOutput, stopMusic, type SoundKey } from '../audio/sfx';
import { accepts, buzzTopic, isOpen, newRoom, toBuzzState, type BuzzMessage } from '../buzz/room';
import { Seats } from '../buzz/seats';
import { openWire, type Wire } from '../buzz/wire';
import { openLink, VIEW_KEY, type Link, type Message } from './channel';
import { tvTopic, type TvMessage } from './remote';
import { load, remove, save } from './storage';

const KEY = {
  game: 'parivaar.game',
  config: 'parivaar.config',
  prefs: 'parivaar.prefs',
  seen: 'parivaar.seen',
  bank: 'parivaar.bank',
  room: 'parivaar.room',
};

/** Update only untouched old defaults; keep custom names and saved progress. */
function refreshBrand(config: GameConfig): GameConfig {
  const title = config.title === 'Parivaar Face-Off' ? 'Survey Showdown' : config.title;
  const tagline = ['The whole family is on the board.', 'One family. Two teams. Zero mercy.'].includes(config.tagline)
    ? 'Two teams. One board. Your answers.' : config.tagline;
  const teams = config.teams.map((team, index) => ({
    ...team,
    name: team.name === (index === 0 ? 'Team Masala' : 'Team Tadka')
      ? (index === 0 ? 'Team Blue' : 'Team Rose') : team.name,
  })) as GameConfig['teams'];
  if (title === config.title && tagline === config.tagline && teams.every((team, index) => team.name === config.teams[index].name)) return config;
  return { ...config, title, tagline, teams };
}

export interface Prefs {
  muted: boolean;
  volume: number;
  shortcuts: Shortcuts;
}

export interface HostSnapshot {
  game: GameState;
  canUndo: boolean;
  canRedo: boolean;
  bank: Map<string, Question>;
  report: BankReport;
  customBank: boolean;
  prefs: Prefs;
  /** The TV window has checked in within the last few seconds. */
  tvOnline: boolean;
  tvFullscreen: boolean;
  /** Sound is coming from a display on another computer instead of this one. */
  tvSound: boolean;
  /** Another host window took over; this one is read-only. */
  displaced: boolean;
  seenCount: number;
  /** Code the phones use to join. */
  room: string;
  /** Whether each team's one phone is connected. */
  phones: [boolean, boolean];
  buzzOnline: boolean;
}

/** Everything the host window owns: game history, persistence, sound and the link to the TV. */
class HostStore {
  private readonly id = Math.random().toString(36).slice(2);
  private listeners = new Set<() => void>();
  private link: Link | null = null;
  private wire: Wire<BuzzMessage> | null = null;
  /** To a display on another computer. */
  private tvWire: Wire<TvMessage> | null = null;
  private room = load<string>(KEY.room) ?? newRoom();
  /** Names the current chance to buzz, so a press meant for an earlier one is ignored. */
  private open: string | null = null;
  private seats = new Seats();
  private buzzOnline = false;
  private history!: History;
  private report!: BankReport;
  private bank!: Map<string, Question>;
  private customBank = false;
  private prefs: Prefs = { muted: false, volume: 0.8, shortcuts: DEFAULT_SHORTCUTS };
  private seen: string[] = [];
  private tvSeenAt = 0;
  private tvSoundAt = 0;
  private lanTvSoundAt = 0;
  private tvFullscreen = false;
  private displaced = false;
  private lastTick = -1;
  private snapshot!: HostSnapshot;
  /** Set by the host UI so keys pressed on the TV window still work. */
  onRemoteKey: ((key: string) => void) | null = null;

  constructor() {
    save(KEY.room, this.room);
    this.hydrate();
  }

  private hydrate() {
    const prefs = load<Partial<Prefs>>(KEY.prefs);
    if (prefs) this.prefs = { ...this.prefs, ...prefs, shortcuts: { ...DEFAULT_SHORTCUTS, ...prefs.shortcuts } };
    this.seen = load<string[]>(KEY.seen) ?? [];
    this.setBank(load<unknown>(KEY.bank));
    this.history = this.restore() ?? { past: [], present: initialState(this.savedConfig()), future: [] };
    this.refresh();
  }

  private setBank(custom: unknown) {
    this.customBank = custom !== null;
    this.report = validateBank(custom ?? builtIn);
    this.bank = new Map(this.report.valid.map((q) => [q.id, q]));
  }

  private savedConfig(): GameConfig {
    const config = refreshBrand({ ...defaultConfig(), ...load<Partial<GameConfig>>(KEY.config) });
    save(KEY.config, config);
    return config;
  }

  private restore(): History | null {
    const h = load<History>(KEY.game);
    if (!h?.present || h.present.version !== STATE_VERSION) return null;
    // A saved game is only usable if every question it refers to still exists.
    const { plan, finalePlan, used, round } = h.present;
    const ids = [...plan, ...finalePlan, ...used, ...(round ? [round.questionId] : [])].filter(Boolean);
    if (!ids.every((id) => this.bank.has(id))) return null;
    const relabel = (state: GameState): GameState => ({ ...state, config: refreshBrand(state.config) });
    const updated = { past: h.past.map(relabel), present: relabel(h.present), future: h.future.map(relabel) };
    save(KEY.game, updated);
    return updated;
  }

  /** Connects to the TV and starts the clock. Returns a cleanup function. */
  start = () => {
    this.link = openLink((m, network) => {
      if (m.t === 'claim' && m.host !== this.id) {
        this.displaced = true;
        this.refresh();
      }
      if (this.displaced) return;
      if (network && (m.t === 'hello' || m.t === 'alive')) {
        const before = this.tvSound();
        if (m.t === 'alive') this.lanTvSoundAt = m.audio ? Date.now() : 0;
        if (this.tvSound() !== before) { stopMusic(); this.refresh(); }
        this.tellTv({ t: 'volume', level: this.level() });
      }
      this.onTv(m);
      if (m.t === 'key') this.onRemoteKey?.(m.key);
    }, (network) => {
      if (network) {
        this.link?.send({ t: 'claim', host: this.id });
        this.publish();
        this.applySound();
      }
    });
    this.link.send({ t: 'claim', host: this.id });
    this.wire = openWire<BuzzMessage>(buzzTopic(this.room), this.onPhone, (online) => {
      this.buzzOnline = online;
      this.refresh();
      this.tellPhones();
    });
    // Keys are only taken from a display in this browser, never over the internet.
    this.tvWire = openWire<TvMessage>(tvTopic(this.room), ({ m, now }) => {
      if (this.displaced || now !== undefined || (m.t !== 'hello' && m.t !== 'alive')) return;
      if (m.t === 'alive') {
        const before = this.tvSound();
        this.tvSoundAt = m.audio ? Date.now() : 0;
        if (this.tvSound() !== before) {
          stopMusic();
          this.refresh();
        }
      }
      this.onTv(m);
      this.tellTv({ t: 'volume', level: this.level() });
      this.tellTv({ t: 'view', view: this.view() });
    }, (online) => { if (online) this.publish(); });
    this.applySound();
    this.publish();
    const clock = window.setInterval(this.tick, 100);
    return () => {
      window.clearInterval(clock);
      this.link?.close();
      this.link = null;
      this.wire?.close();
      this.wire = null;
      this.tvWire?.close();
      this.tvWire = null;
    };
  };

  /** A display checked in. */
  private onTv(m: Message) {
    if (m.t !== 'hello' && m.t !== 'alive') return;
    const wasOnline = this.tvOnline();
    this.tvSeenAt = Date.now();
    this.link?.send({ t: 'hostAlive' });
    if (m.t === 'alive' && m.fullscreen !== this.tvFullscreen) {
      this.tvFullscreen = m.fullscreen;
      this.refresh();
    } else if (!wasOnline) this.refresh();
    if (m.t === 'hello') this.publish();
  }

  private tellTv(m: Message) {
    if (!this.displaced) {
      this.tvWire?.send({ m, now: Date.now() });
      this.link?.sendNetwork(m);
    }
  }

  private view = () => ({ ...toView(this.history.present, this.bank), room: this.room });

  private onPhone = (m: BuzzMessage) => {
    if (this.displaced) return;
    if (m.t === 'ping') {
      this.seats.ping(m.phone, m.team, Date.now());
      if (this.phones().join() !== this.snapshot.phones.join()) this.refresh();
      this.tellPhones();
    }
    if (m.t === 'buzz') {
      const holds = this.seats.holder(m.team, Date.now()) === m.phone;
      if (holds && accepts(this.history.present, this.open, m.open)) this.dispatch({ type: 'BUZZ', team: m.team });
      else this.tellPhones();
    }
  };

  private phones(): [boolean, boolean] {
    const [a, b] = this.seats.holders(Date.now());
    return [a !== null, b !== null];
  }

  /** Frees a team's place so another phone can take it. */
  removePhone = (team: TeamId) => {
    this.seats.remove(team);
    this.refresh();
    this.tellPhones();
  };

  private tellPhones() {
    if (!this.displaced) {
      this.wire?.send({
        t: 'state',
        state: toBuzzState(this.history.present, this.open),
        seats: this.seats.holders(Date.now()),
        removed: this.seats.removedList(),
      });
    }
  }

  private tvOnline() {
    return Date.now() - this.tvSeenAt < 4000;
  }

  private tvSound() {
    return Date.now() - Math.max(this.tvSoundAt, this.lanTvSoundAt) < 4500;
  }

  private tick = () => {
    if (this.displaced) return;
    if (this.snapshot.tvSound !== this.tvSound() || this.snapshot.tvOnline !== this.tvOnline() || this.phones().join() !== this.snapshot.phones.join()) this.refresh();
    const game = this.history.present;
    if (game.timer.startedAt === null) {
      this.lastTick = -1;
      return;
    }
    const left = remainingMs(game.timer, Date.now());
    if (left <= 0) {
      this.dispatch({ type: 'TIMER_EXPIRED' });
      return;
    }
    const second = Math.ceil(left / 1000);
    if (second !== this.lastTick) {
      if (this.lastTick !== -1 && (second <= 5 || game.phase === 'finale')) {
        if (this.tvSound()) this.tellTv({ t: 'tick', urgent: second <= 5 });
        else playTick(second <= 5);
      }
      this.lastTick = second;
    }
  };

  private refresh() {
    this.snapshot = {
      game: this.history.present,
      canUndo: this.history.past.length > 0,
      canRedo: this.history.future.length > 0,
      bank: this.bank,
      report: this.report,
      customBank: this.customBank,
      prefs: this.prefs,
      tvOnline: this.tvOnline(),
      tvFullscreen: this.tvFullscreen,
      tvSound: this.tvSound(),
      displaced: this.displaced,
      seenCount: this.seen.length,
      room: this.room,
      phones: this.phones(),
      buzzOnline: this.buzzOnline,
    };
    this.listeners.forEach((l) => l());
  }

  private publish() {
    if (!isOpen(this.history.present)) this.open = null;
    else this.open ??= Math.random().toString(36).slice(2);
    this.tellPhones();
    const view = this.view();
    this.link?.send({ t: 'view', view });
    this.tellTv({ t: 'view', view });
    save(VIEW_KEY, view);
  }

  private commit(next: History) {
    if (next === this.history || this.displaced) return;
    const before = this.history.present;
    this.history = next;
    // Shorten the undo trail rather than lose the game if storage is ever full.
    if (!save(KEY.game, next)) save(KEY.game, { ...next, past: next.past.slice(-10), future: [] });
    if (next.present.config !== before.config) save(KEY.config, next.present.config);
    const fresh = next.present.used.filter((id) => !this.seen.includes(id));
    if (fresh.length) {
      this.seen = [...this.seen, ...fresh];
      save(KEY.seen, this.seen);
    }
    this.publish();
    this.refresh();
    if (next.present.cue.id === before.cue.id) return;
    if (this.tvSound()) this.tellTv({ t: 'cue', cue: next.present.cue });
    else playCue(next.present.cue);
  }

  dispatch = (action: Action) => {
    this.commit(dispatchHistory(this.history, action, { bank: this.bank, now: Date.now() }));
  };
  undo = () => this.commit(undo(this.history, Date.now()));
  redo = () => this.commit(redo(this.history, Date.now()));

  startGame = (config: GameConfig) => {
    this.saveConfig(config);
    this.setPrefs({ muted: !config.sound });
    // Once most of the bank has been played, start the rotation over.
    if (this.seen.length > this.bank.size * 0.8) this.forgetSeen();
    this.dispatch({ type: 'START_GAME', config, seed: Math.floor(Math.random() * 2 ** 31), avoid: this.seen });
  };
  saveConfig = (config: GameConfig) => {
    save(KEY.config, config);
  };
  restart = () => this.dispatch({ type: 'RESTART', seed: Math.floor(Math.random() * 2 ** 31) });

  setPrefs = (patch: Partial<Prefs>) => {
    this.prefs = { ...this.prefs, ...patch };
    save(KEY.prefs, this.prefs);
    this.applySound();
    this.refresh();
  };
  private level = () => (this.prefs.muted ? 0 : this.prefs.volume);
  private applySound() {
    setOutput(this.level());
    this.tellTv({ t: 'volume', level: this.level() });
  }

  /** Plays one sound wherever the show's sound is coming from. */
  trySound = (key: SoundKey) => {
    if (this.tvSound()) this.tellTv({ t: 'sound', key });
    else play(key);
  };

  forgetSeen = () => {
    this.seen = [];
    remove(KEY.seen);
    this.refresh();
  };

  /** Swaps in a custom bank if it is clean and large enough; otherwise returns the report and changes nothing. */
  importBank = (raw: unknown): BankReport => {
    const report = validateBank(raw);
    if (report.issues.length === 0 && report.valid.length >= 15) {
      save(KEY.bank, raw);
      this.setBank(raw);
      this.forgetSeen();
    }
    return report;
  };
  useBuiltInBank = () => {
    remove(KEY.bank);
    this.setBank(null);
    this.forgetSeen();
  };

  takeOver = () => {
    this.displaced = false;
    this.hydrate();
    this.link?.send({ t: 'claim', host: this.id });
    this.publish();
  };

  toggleTvFullscreen = () => {
    this.link?.send({ t: 'fullscreen' });
    this.tellTv({ t: 'fullscreen' });
  };

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
  getSnapshot = () => this.snapshot;
}

export const store = new HostStore();
export const useHost = () => useSyncExternalStore(store.subscribe, store.getSnapshot);
