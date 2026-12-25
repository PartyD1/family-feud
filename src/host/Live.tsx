import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Action, Question, TeamId } from '../game/types';
import { EXTRA_ROUND } from '../game/defaults';
import { answersInPlay, can, hiddenCount, other, remainingMs } from '../game/engine';
import { CONFIDENT, matchAnswers } from '../game/matcher';
import { currentPlayer, playerName } from '../game/view';
import { PhonesButton, PhonesModal } from '../buzz/PhonesModal';
import { store, useHost } from '../sync/store';
import { FinalePanel } from './FinalePanel';
import { QuestionPicker } from './QuestionPicker';
import { prompt } from './script';
import { ShortcutsModal, SoundModal } from './Settings';
import { keyLabel, shortcutFor, type ShortcutId } from './shortcuts';
import { Confirm, Key, OpenTvButton, type Ask } from './ui';

function TimerPanel() {
  const { game, prefs } = useHost();
  const [, tick] = useState(0);
  const running = game.timer.startedAt !== null;
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => tick((n) => n + 1), 100);
    return () => window.clearInterval(id);
  }, [running]);
  const left = Math.ceil(remainingMs(game.timer, Date.now()) / 1000);
  const allowed = can(game, 'TIMER_TOGGLE') && (!game.finale || game.finale.step === 'run');
  return (
    <section className="panel" aria-label="Timer">
      <div className="flex items-center justify-between gap-3">
        <span className={`font-sign text-6xl font-bold tabular-nums ${running && left <= 5 ? 'text-stop' : 'text-gold'}`} data-testid="host-timer">{left}</span>
        <button className={`btn btn-big flex-1 ${running ? 'btn-quiet' : 'btn-go'}`} disabled={!allowed} onClick={() => store.dispatch({ type: 'TIMER_TOGGLE' })}>
          {running ? 'Pause' : 'Start'} <Key>{keyLabel(prefs.shortcuts.timer)}</Key>
        </button>
      </div>
      <div className="mt-2 flex gap-2">
        {[5, 15, 30].map((s) => <button key={s} className="btn btn-quiet flex-1 px-1" disabled={!allowed || !!game.finale} onClick={() => store.dispatch({ type: 'TIMER_RESET', seconds: s })}>{s}s</button>)}
        <button className="btn btn-quiet flex-1 px-1" disabled={!allowed || !!game.finale} onClick={() => store.dispatch({ type: 'TIMER_RESET' })}>Reset</button>
      </div>
    </section>
  );
}

function AudiencePreview() {
  const src = new URL('#tv-preview', window.location.href).toString();
  return (
    <section className="panel audience-preview-panel" aria-label="Live audience preview">
      <div className="audience-preview-heading">
        <h2 className="panel-title">Audience view</h2>
        <span><i aria-hidden="true" /> Live</span>
      </div>
      <div className="audience-preview-frame">
        <iframe title="Live audience preview" src={src} tabIndex={-1} />
      </div>
    </section>
  );
}

function TeamPanel({ team }: { team: TeamId }) {
  const { game, phones } = useHost();
  const cfg = game.config.teams[team];
  const up = currentPlayer(game);
  const active = up?.team === team;
  const [custom, setCustom] = useState('');
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(cfg.name);
  const act = store.dispatch;
  const saveName = () => {
    const name = nameDraft.trim();
    if (name) act({ type: 'RENAME_TEAM', team, name });
    setEditingName(false);
  };
  const picksRep = game.phase === 'roundIntro' || game.phase === 'faceoff';
  const current = picksRep ? game.round?.faceoff.reps[team] : game.phase === 'play' && game.round?.control === team ? game.round.turn[team] : undefined;
  const editable = !game.paused && game.round && (picksRep || game.phase === 'play');
  const applyCustom = () => {
    const n = Math.round(Number(custom));
    if (custom.trim() && Number.isFinite(n) && n) act({ type: 'ADJUST_SCORE', team, delta: n });
    setCustom('');
  };
  return (
    <section className={`panel team-card ${team === 0 ? 'a' : 'b'} ${active ? 'up' : ''}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          {editingName ? (
            <form className="team-name-form" onSubmit={(e) => { e.preventDefault(); saveName(); }}>
              <input className="field" aria-label={`New name for ${cfg.name}`} maxLength={28} autoFocus value={nameDraft} onChange={(e) => setNameDraft(e.target.value)} />
              <button className="btn btn-gold" type="submit">Save</button>
              <button className="btn btn-quiet" type="button" onClick={() => setEditingName(false)}>Cancel</button>
            </form>
          ) : (
            <div className="team-name-heading">
              <h2 className="truncate text-lg font-bold">{cfg.name}</h2>
              <button className="team-rename" type="button" aria-label={`Edit name for ${cfg.name}`} onClick={() => { setNameDraft(cfg.name); setEditingName(true); }}>Edit</button>
            </div>
          )}
          <p className={`flex items-center gap-1.5 text-sm ${active ? 'font-semibold' : 'muted'}`}>
            <i className={`h-2 w-2 flex-none rounded-full ${phones[team] ? 'bg-go' : 'bg-[#5267b0]'}`} />
            {active ? 'Answering now' : phones[team] ? 'Buzzer ready' : 'No phone yet'}
          </p>
        </div>
        <span className="score-box font-sign text-5xl font-bold leading-none tabular-nums" data-testid={`score-${team}`}>{game.scores[team]}</span>
      </div>
      <ol className="mt-2 flex flex-wrap gap-1.5">
        {cfg.players.map((p, i) => (
          <li key={i}>
            <button className={`player ${current === i ? 'on' : ''}`} disabled={!editable} title="Make this the current player"
              onClick={() => act(picksRep ? { type: 'SET_REP', team, index: i } : { type: 'SET_PLAYER', team, index: i })}>{p}</button>
          </li>
        ))}
      </ol>
      <div className="mt-3 flex gap-1.5">
        {[-10, -5, 5, 10].map((d) => <button key={d} className="btn btn-quiet min-h-9 flex-1 px-1 text-sm" aria-label={`${cfg.name} ${d > 0 ? 'plus' : 'minus'} ${Math.abs(d)}`} onClick={() => act({ type: 'ADJUST_SCORE', team, delta: d })}>{d > 0 ? `+${d}` : `−${-d}`}</button>)}
        <input className="field min-h-9 w-14 px-1 text-center text-sm" placeholder="±" inputMode="numeric" aria-label={`Adjust ${cfg.name} by`} value={custom} onChange={(e) => setCustom(e.target.value)} onBlur={applyCustom} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
      </div>
    </section>
  );
}

function AnswerPanel({ question, search }: { question: Question; search: React.RefObject<HTMLInputElement | null> }) {
  const { game, prefs, canUndo } = useHost();
  const r = game.round!;
  const [guess, setGuess] = useState('');
  const act = store.dispatch;
  const answering = game.phase === 'faceoff' && (r.faceoff.step === 'first' || r.faceoff.step === 'second');
  const live = !game.paused && (answering || game.phase === 'play' || (game.phase === 'steal' && r.stealAnnounced) || game.phase === 'roundEnd');
  const judging = live && game.phase !== 'roundEnd';
  const tiebreaker = r.kind === 'tiebreaker';
  const matches = useMemo(() => matchAnswers(guess, question), [guess, question]);
  const top = matches[0];
  const sure = top && top.score >= CONFIDENT;
  const scoreOf = (i: number) => matches.find((m) => m.index === i);
  useEffect(() => setGuess(''), [question.id, game.phase]);

  const accept = (index: number) => {
    act({ type: 'REVEAL', index });
    setGuess('');
    search.current?.blur();
  };
  const wrong = () => {
    act({ type: 'WRONG' });
    setGuess('');
    search.current?.blur();
  };
  const waiting = game.paused ? 'Resume the show to judge an answer.'
    : game.phase === 'roundIntro' ? 'Show the question and start the face-off above.'
      : game.phase === 'faceoff' && !answering ? 'Choose who buzzed above. Then reveal their answer.'
        : game.phase === 'playPass' ? 'Choose Play or Pass above before revealing the next answer.'
          : game.phase === 'steal' && !r.stealAnnounced ? 'Announce the steal above before judging the answer.'
            : game.phase === 'roundEnd' ? 'Round decided. Reveal the remaining answers or continue.' : null;
  const verdict = waiting ?? (!guess.trim() ? 'Type what the player said, or press a number key.'
    : !top ? 'No match on the board.'
      : r.revealed[top.index] ? `“${question.answers[top.index].text}” is already on the board.`
        : sure ? `Match: number ${top.index + 1}, ${question.answers[top.index].text}. Press Enter to reveal.`
          : `Closest is number ${top.index + 1}, ${question.answers[top.index].text}. Your call.`);
  const undoLabel = game.cue.type === 'buzz' ? 'Cancel buzz'
    : game.cue.type === 'play' || game.cue.type === 'pass' ? 'Undo play/pass'
      : game.cue.type === 'miss' || game.cue.type === 'strike' || game.cue.type === 'stealFail' ? 'Undo wrong'
        : game.cue.type === 'stealReady' ? 'Cancel steal'
          : ['correct', 'topAnswer', 'control', 'clear', 'stealWin', 'revealAll'].includes(game.cue.type) ? 'Undo reveal'
            : 'Undo last';

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-2">
        <input ref={search} className="field min-h-12 min-w-56 flex-1 text-lg" placeholder={`What did they say?  (${keyLabel(prefs.shortcuts.search)})`} aria-label="Player's answer" autoComplete="off"
          value={guess} disabled={!judging} onChange={(e) => setGuess(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') { setGuess(''); e.currentTarget.blur(); }
            if (e.key === 'Enter' && sure) { e.preventDefault(); accept(top.index); }
          }} />
        <button className="btn btn-stop btn-big" disabled={!judging} onClick={wrong}>Wrong <Key>{keyLabel(prefs.shortcuts.wrong)}</Key></button>
        <button className="btn btn-quiet btn-big" disabled={!canUndo} onClick={store.undo}>{undoLabel} <Key>{keyLabel(prefs.shortcuts.undo)}</Key></button>
      </div>
      <p className={`mb-3 min-h-6 ${sure && !r.revealed[top.index] ? 'text-go' : guess.trim() ? 'text-gold' : 'muted'}`} role="status">{verdict}</p>
      <ol className="grid gap-2 xl:grid-cols-2" data-testid="answers">
        {question.answers.map((a, i) => {
          const open = r.revealed[i];
          const m = scoreOf(i);
          const outOfPlay = tiebreaker && i >= answersInPlay(r);
          return (
            <li key={i} className={`answer ${open ? 'open' : ''} ${m && m === top ? 'outline-2 outline-gold' : ''} ${outOfPlay ? 'opacity-45' : ''}`}>
              <span className="rank">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="text-lg font-bold leading-tight">{a.text}{open && <span className="ml-2 text-sm font-semibold text-go">{r.late[i] ? 'Shown' : 'Found'}</span>}</p>
                <p className="muted text-sm leading-snug">{a.synonyms.join(', ')}</p>
              </div>
              <span className="font-sign text-3xl font-bold tabular-nums text-gold">{a.points}</span>
              <button className={`btn w-24 flex-none px-2 ${live && !open ? 'btn-go' : 'btn-quiet'}`} aria-label={`Reveal answer ${i + 1}`} disabled={!live || open || outOfPlay} onClick={() => accept(i)}>{open ? 'On board' : 'Reveal'}</button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function PhaseControls({ run }: { run: (id: ShortcutId) => void }) {
  const { game, prefs } = useHost();
  const act = store.dispatch;
  const r = game.round;
  const k = prefs.shortcuts;
  if (!r) return null;
  if (game.phase === 'faceoff' && r.faceoff.step === 'open') {
    return (
      <div className="grid gap-3 sm:grid-cols-2">
        {([0, 1] as const).map((t) => (
          <button key={t} className={`buzz-choice ${t === 0 ? 'a' : 'b'}`} disabled={game.paused} onClick={() => act({ type: 'BUZZ', team: t })}>
            <span className="font-semibold">{game.config.teams[t].name}</span>
            <span className="flex w-full items-center justify-between gap-3 text-2xl font-bold">{playerName(game, t, r.faceoff.reps[t])} buzzed <Key>{keyLabel(t === 0 ? k.teamA : k.teamB)}</Key></span>
          </button>
        ))}
      </div>
    );
  }
  if (game.phase === 'playPass') {
    return (
      <div className="grid gap-3 sm:grid-cols-2">
        <button className="btn btn-gold btn-big" disabled={game.paused} onClick={() => act({ type: 'CHOOSE', choice: 'play' })}>Play</button>
        <button className="btn btn-big" disabled={game.paused} onClick={() => act({ type: 'CHOOSE', choice: 'pass' })}>Pass to {game.config.teams[other(r.control!)].name}</button>
      </div>
    );
  }
  if (game.phase === 'steal' && !r.stealAnnounced) {
    return <button className="btn btn-gold btn-big" disabled={game.paused} onClick={() => run('steal')}>Announce the steal <Key>{keyLabel(k.steal)}</Key></button>;
  }
  return null;
}

type Dialog = 'keys' | 'sound' | 'phones' | { replace: number | null } | { ask: Ask } | null;

export function Live() {
  const host = useHost();
  const { game, bank, prefs, tvOnline, tvFullscreen } = host;
  const [dialog, setDialog] = useState<Dialog>(null);
  const search = useRef<HTMLInputElement>(null);
  const r = game.round;
  const question = r ? (bank.get(r.questionId) ?? null) : null;
  const say = prompt(game, question);
  const act = store.dispatch;
  const k = prefs.shortcuts;

  // Setup is a long page; begin the show at the top.
  useEffect(() => { window.scrollTo(0, 0); }, []);

  const run = useCallback((id: ShortcutId) => {
    const g = store.getSnapshot().game;
    switch (id) {
      case 'wrong': return act({ type: 'WRONG' });
      case 'teamA': return act({ type: 'SET_TEAM', team: 0 });
      case 'teamB': return act({ type: 'SET_TEAM', team: 1 });
      case 'timer': return act({ type: 'TIMER_TOGGLE' });
      case 'steal': return act({ type: 'BEGIN_STEAL' });
      case 'next': return act({ type: 'NEXT' });
      case 'undo': return store.undo();
      case 'redo': return store.redo();
      case 'reveal': return act({ type: 'REVEAL_ALL' });
      case 'fullscreen': return store.toggleTvFullscreen();
      case 'mute': return store.setPrefs({ muted: !store.getSnapshot().prefs.muted });
      case 'pause': return act({ type: g.paused ? 'RESUME' : 'PAUSE' });
      case 'search': return search.current?.focus();
    }
  }, [act]);

  useEffect(() => {
    const press = (key: string): boolean => {
      if (/^[1-8]$/.test(key)) { act({ type: 'REVEAL', index: Number(key) - 1 }); return true; }
      const id = shortcutFor(store.getSnapshot().prefs.shortcuts, key);
      if (id) run(id);
      return !!id;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || dialog) return;
      const el = e.target as HTMLElement;
      if (el.matches('input, textarea, select')) return;
      if (press(e.key)) {
        e.preventDefault();
        if (el instanceof HTMLButtonElement) el.blur();
      }
    };
    window.addEventListener('keydown', onKey);
    store.onRemoteKey = (key) => { if (!dialog) press(key); };
    return () => {
      window.removeEventListener('keydown', onKey);
      store.onRemoteKey = null;
    };
  }, [dialog, run, act]);

  const confirm = (ask: Ask) => setDialog({ ask });
  const guarded = (action: Action, ask: Omit<Ask, 'run'>) => confirm({ ...ask, run: () => act(action) });
  const midRound = !!r && !['roundIntro', 'roundEnd'].includes(game.phase);

  return (
    <div className="host-live mx-auto flex min-h-full max-w-[1700px] flex-col gap-4 p-4">
      <header className="host-header flex flex-wrap items-center gap-2">
        <h1 className="show-title mr-auto text-4xl">{game.config.title}</h1>
        <OpenTvButton online={tvOnline} />
        <PhonesButton onClick={() => setDialog('phones')} />
        <button className="btn btn-quiet" disabled={!tvOnline} onClick={() => run('fullscreen')} title="If the browser refuses, double-click the TV window">{tvFullscreen ? 'Exit TV fullscreen' : 'TV fullscreen'} <Key>{keyLabel(k.fullscreen)}</Key></button>
        <button className="btn btn-quiet" disabled={!host.canUndo} onClick={store.undo}>Undo <Key>{keyLabel(k.undo)}</Key></button>
        <button className="btn btn-quiet" disabled={!host.canRedo} onClick={store.redo}>Redo <Key>{keyLabel(k.redo)}</Key></button>
        <button className={`btn ${game.paused ? 'btn-gold' : 'btn-quiet'}`} onClick={() => run('pause')}>{game.paused ? 'Resume' : 'Pause'} <Key>{keyLabel(k.pause)}</Key></button>
        <button className={`btn ${prefs.muted ? 'btn-stop' : 'btn-quiet'}`} aria-pressed={prefs.muted} onClick={() => run('mute')}>{prefs.muted ? 'Muted' : 'Mute'} <Key>{keyLabel(k.mute)}</Key></button>
        <button className="btn btn-quiet" onClick={() => setDialog('sound')}>{host.tvSound ? 'Sound on TV' : 'Sound'}</button>
      </header>

      {game.paused && <p className="rounded-lg bg-gold px-4 py-2 text-lg font-bold text-night" role="alert">The show is paused and the TV shows a break screen. Press Resume to carry on.</p>}

      <div className="host-layout grid items-start gap-4 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <div className="host-side space-y-3 max-lg:order-2">
          <AudiencePreview />
          <TimerPanel />
          <TeamPanel team={0} />
          <TeamPanel team={1} />
        </div>

        <main className="host-main space-y-4 max-lg:order-1">
          <section className="panel host-prompt flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-60 flex-1">
              <h2 className="text-2xl font-bold" data-testid="prompt">{say.title}</h2>
              <p className="text-lg text-[#dbe6ff]">{say.say}</p>
            </div>
            {say.next && <button className="btn btn-gold btn-big" data-testid="next" disabled={game.paused} onClick={() => run('next')}>{say.next} <Key>{keyLabel(k.next)}</Key></button>}
            {game.phase === 'end' && (
              <span className="flex gap-2">
                <button className="btn btn-gold btn-big" onClick={store.restart}>Play again</button>
                <button className="btn btn-big" onClick={() => act({ type: 'BACK_TO_SETUP' })}>Back to setup</button>
              </span>
            )}
          </section>

          {r && <PhaseControls run={run} />}

          {game.phase === 'finale' && <section className="panel"><FinalePanel onReplace={(i) => setDialog({ replace: i })} /></section>}

          {r && question && (
            <section className="panel">
              <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
                <h2 className="max-w-3xl flex-1 text-3xl font-bold leading-tight" data-testid="question">{question.question}</h2>
                <div className="flex items-center gap-5">
                  <div className="text-center"><div className="muted text-sm">Bank{r.cfg.multiplier > 1 ? ` ×${r.cfg.multiplier}` : ''}</div><div className="font-sign text-4xl font-bold text-gold" data-testid="bank">{r.bank * r.cfg.multiplier}</div></div>
                  {r.kind === 'standard' && (
                    <div className="text-center">
                      <div className="muted text-sm">Strikes</div>
                      <div className="flex gap-1" data-testid="strikes" data-count={r.strikes}>
                        {[1, 2, 3].map((n) => (
                          <button key={n} disabled={!can(game, 'SET_STRIKES') || n === 3} title={n === 3 ? 'The third strike comes from a wrong answer' : 'Correct the strike count'} onClick={() => act({ type: 'SET_STRIKES', strikes: r.strikes === n ? n - 1 : n })}
                            className={`strike ${r.strikes >= n ? 'on' : ''}`} aria-label={`Strike ${n}`}>✕</button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
              <AnswerPanel question={question} search={search} />
              <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
                <button className="btn btn-quiet" disabled={game.phase !== 'roundEnd' || hiddenCount(r) === 0} title="Available once the round is decided" onClick={() => run('reveal')}>Reveal all answers <Key>{keyLabel(k.reveal)}</Key></button>
                <button className="btn btn-quiet" disabled={!can(game, 'REPLACE_QUESTION')} onClick={() => (midRound && r.bank > 0
                  ? guarded({ type: 'REPLACE_QUESTION' }, { title: 'Skip this question?', body: 'The bank and strikes for this round go back to zero and a new question comes up.', confirm: 'Skip question' })
                  : act({ type: 'REPLACE_QUESTION' }))}>Skip question</button>
                <button className="btn btn-quiet" disabled={!can(game, 'REPLACE_QUESTION')} onClick={() => setDialog({ replace: null })}>Pick another question</button>
                <button className="btn btn-quiet" disabled={!can(game, 'VOID_ROUND')} onClick={() => guarded({ type: 'VOID_ROUND' }, { title: 'End this round with no points?', body: 'Neither team scores. You can undo this.', confirm: 'End round' })}>End round, no points</button>
              </div>
            </section>
          )}
        </main>
      </div>

      {/* Outside the grid above, so the sticky side column stops before it. */}
      <aside className="host-utility grid items-start gap-4 md:grid-cols-[1.5fr_1fr_1fr]">
          <section className="panel">
            <h2 className="panel-title">Rounds</h2>
            <ol className="space-y-1.5">
              {game.schedule.map((x, i) => {
                const here = r?.kind === 'standard' && r.index === i;
                const done = game.log.find((l) => l.questionId === game.plan[i]);
                return (
                  <li key={i}>
                    <button className={`btn w-full justify-between text-left text-sm ${here ? 'btn-gold disabled:opacity-100' : 'btn-quiet'}`} disabled={!can(game, 'GOTO_ROUND') || here} aria-current={here ? 'step' : undefined}
                      onClick={() => guarded({ type: 'GOTO_ROUND', index: i }, { title: `Jump to round ${i + 1}?`, body: midRound ? 'The current round is dropped without scoring. You can undo this.' : 'Scores stay as they are. You can undo this.', confirm: 'Jump' })}>
                      <span className="truncate">{i + 1}. {x.name}{x.multiplier > 1 && ` ×${x.multiplier}`}</span>
                      {done && done.result.winner !== null && <span>{game.config.teams[done.result.winner].name.slice(0, 10)} {done.result.points}</span>}
                    </button>
                  </li>
                );
              })}
            </ol>
            <div className="mt-3 flex flex-wrap gap-2">
              <button className="btn btn-quiet text-sm" disabled={!can(game, 'ADD_ROUND')} onClick={() => act({ type: 'ADD_ROUND', round: { ...EXTRA_ROUND, multiplier: Math.max(...game.schedule.map((x) => x.multiplier)) } })}>Add a mixed round</button>
              <button className="btn btn-quiet text-sm" disabled={!can(game, 'END_MAIN_GAME') || game.phase === 'winner'} onClick={() => guarded({ type: 'END_MAIN_GAME' }, { title: 'Go to the winner now?', body: 'The remaining rounds are skipped. If the scores are tied, a tiebreaker comes up first.', confirm: 'End the rounds' })}>End the rounds</button>
            </div>
          </section>
          <section className="panel">
            <h2 className="panel-title">Shortcuts</h2>
            <ul className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-sm">
              {([['1 to 8', 'Reveal'], [k.wrong, 'Wrong'], [k.teamA, 'Team 1'], [k.teamB, 'Team 2'], [k.timer, 'Timer'], [k.steal, 'Steal'], [k.next, 'Next'], [k.reveal, 'Reveal all'], [k.undo, 'Undo'], [k.redo, 'Redo'], [k.pause, 'Pause'], [k.mute, 'Mute'], [k.search, 'Answer box'], [k.fullscreen, 'Fullscreen']] as const).map(([key, label]) => (
                <li key={label} className="flex items-center gap-2"><Key>{keyLabel(key)}</Key>{label}</li>
              ))}
            </ul>
            <button className="btn btn-quiet mt-3 w-full text-sm" onClick={() => setDialog('keys')}>Change shortcuts</button>
          </section>
          <section className="panel">
            <h2 className="panel-title">Start over</h2>
            <div className="flex flex-wrap gap-2">
              <button className="btn btn-stop text-sm" onClick={() => confirm({ title: 'Reset the game?', body: 'Scores go back to zero and new questions are drawn. Teams and settings stay. Undo brings the current game back.', confirm: 'Reset game', run: store.restart })}>Reset game</button>
              <button className="btn btn-quiet text-sm" onClick={() => guarded({ type: 'BACK_TO_SETUP' }, { title: 'Leave this game?', body: 'You go back to setup and the current game is lost for good.', confirm: 'Leave game' })}>Back to setup</button>
            </div>
          </section>
      </aside>

      {dialog === 'keys' && <ShortcutsModal onClose={() => setDialog(null)} />}
      {dialog === 'phones' && <PhonesModal onClose={() => setDialog(null)} />}
      {dialog === 'sound' && <SoundModal onClose={() => setDialog(null)} />}
      {dialog && typeof dialog === 'object' && 'ask' in dialog && <Confirm ask={dialog.ask} onClose={() => setDialog(null)} />}
      {dialog && typeof dialog === 'object' && 'replace' in dialog && (
        <QuestionPicker title="Pick another question" questions={[...bank.values()].filter((q) => dialog.replace === null || q.lightning)}
          taken={new Set([...game.used, ...game.plan, ...game.finalePlan])} initial={dialog.replace === null && r ? r.cfg.category : 'mixed'} onClose={() => setDialog(null)}
          onPick={(q) => act({ type: 'REPLACE_QUESTION', questionId: q.id, index: dialog.replace ?? undefined })} />
      )}
    </div>
  );
}
