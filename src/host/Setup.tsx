import { useRef, useState } from 'react';
import type { Category, GameConfig, RoundConfig, TeamConfig } from '../game/types';
import { ALL_CATEGORIES, CATEGORY_LABEL, DEFAULT_ROUNDS, FINALE_QUESTIONS, defaultConfig } from '../game/defaults';
import type { BankReport } from '../game/validate';
import { store, useHost } from '../sync/store';
import { QuestionList, QuestionPicker } from './QuestionPicker';
import { ShortcutsModal, SoundModal } from './Settings';
import { PhonesButton, PhonesModal } from '../buzz/PhonesModal';
import { Choice, Modal, NumberField, OpenTvButton } from './ui';

const MAX_PLAYERS = 10;
const MAX_ROUNDS = 12;

function problems(c: GameConfig, poolSize: number): string[] {
  const out: string[] = [];
  c.teams.forEach((t, i) => {
    if (!t.name.trim()) out.push(`Team ${i + 1} needs a name.`);
    const players = t.players.filter((p) => p.trim());
    if (players.length === 0) out.push(`${t.name.trim() || `Team ${i + 1}`} needs at least one player.`);
    else if (c.finaleEnabled && players.length < 2) out.push(`${t.name.trim() || `Team ${i + 1}`} needs two players for the Lightning Finale.`);
  });
  if (!c.title.trim()) out.push('The show needs a title.');
  if (c.categories.length === 0) out.push('Turn on at least one question category.');
  if (poolSize < c.rounds.length + (c.finaleEnabled ? FINALE_QUESTIONS : 0) + 1) out.push('The question bank is too small for this many rounds.');
  if (c.selection === 'manual') {
    const picks = [...c.rounds.map((r) => r.questionId), ...(c.finaleEnabled ? c.finaleQuestionIds : [])].filter(Boolean);
    if (new Set(picks).size !== picks.length) out.push('The same question is picked twice.');
  }
  return out;
}

const tidy = (c: GameConfig): GameConfig => ({
  ...c,
  title: c.title.trim(),
  teams: c.teams.map((t) => ({ name: t.name.trim(), players: t.players.map((p) => p.trim()).filter(Boolean) })) as [TeamConfig, TeamConfig],
});

function TeamEditor({ team, index, onChange }: { team: TeamConfig; index: 0 | 1; onChange: (t: TeamConfig) => void }) {
  const list = useRef<HTMLOListElement>(null);
  const set = (i: number, value: string) => {
    // Pasting a list fills one row per line.
    const names = value.split(/\r?\n|,\s*/);
    const players = [...team.players];
    players.splice(i, 1, ...names);
    onChange({ ...team, players: players.slice(0, MAX_PLAYERS) });
  };
  const add = () => {
    if (team.players.length >= MAX_PLAYERS) return;
    onChange({ ...team, players: [...team.players, ''] });
    requestAnimationFrame(() => list.current?.querySelector<HTMLInputElement>('li:last-child input')?.focus());
  };
  return (
    <div className="panel" style={{ boxShadow: `inset 0 4px 0 ${index === 0 ? '#58b0ff' : '#ff5a9d'}, inset 0 0 0 1px var(--color-line)` }}>
      <label className="block">
        <span className="mb-1 block text-sm font-semibold">Team {index + 1} name</span>
        <input className="field text-lg font-bold" maxLength={28} value={team.name} onChange={(e) => onChange({ ...team, name: e.target.value })} />
      </label>
      <p className="muted mb-2 mt-4 text-sm">Players, in face-off order. The first is captain and gives the steal answer.</p>
      <ol ref={list} className="space-y-2">
        {team.players.map((p, i) => (
          <li key={i} className="flex items-center gap-2">
            <span className="muted w-5 text-right text-sm">{i + 1}</span>
            <input className="field" maxLength={200} aria-label={`Team ${index + 1} player ${i + 1}`} value={p}
              onChange={(e) => set(i, e.target.value)}
              onPaste={(e) => { const t = e.clipboardData.getData('text'); if (/\n/.test(t)) { e.preventDefault(); set(i, t.trim()); } }}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} />
            <button className="btn btn-quiet px-3" aria-label={`Remove player ${i + 1}`} disabled={team.players.length <= 1}
              onClick={() => onChange({ ...team, players: team.players.filter((_, x) => x !== i) })}>×</button>
          </li>
        ))}
      </ol>
      <button className="btn btn-quiet mt-3" disabled={team.players.length >= MAX_PLAYERS} onClick={add}>Add player</button>
    </div>
  );
}

function BankPanel() {
  const { report, customBank, bank, seenCount } = useHost();
  const [browse, setBrowse] = useState(false);
  const [failed, setFailed] = useState<BankReport | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const importFile = async (f?: File) => {
    if (!f) return;
    let raw: unknown = null;
    try { raw = JSON.parse(await f.text()); } catch { /* reported by the validator */ }
    const r = store.importBank(raw);
    if (r.issues.length === 0 && r.valid.length < 15) r.issues.push({ id: '(file)', message: 'A bank needs at least 15 questions.' });
    setFailed(r.issues.length ? r : null);
  };
  const exportBank = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify([...bank.values()], null, 2)], { type: 'application/json' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: 'questions.json' });
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <section className="panel">
      <h2 className="panel-title">Question bank</h2>
      <p>
        <b>{report.valid.length}</b> {customBank ? 'questions from your file' : 'built-in questions'}, <b>{report.lightning}</b> finale-ready.{' '}
        {report.issues.length === 0 ? <span className="text-go">All checks passed.</span> : <span className="text-gold">{report.issues.length} problems; those questions are left out.</span>}
      </p>
      <p className="muted mt-1 text-sm">
        {ALL_CATEGORIES.map((c) => `${CATEGORY_LABEL[c]} ${report.counts[c]}`).join(', ')}. Points are simulated for fun, not from a real survey.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button className="btn btn-quiet" onClick={() => setBrowse(true)}>Browse</button>
        <button className="btn btn-quiet" onClick={exportBank}>Export JSON</button>
        <button className="btn btn-quiet" onClick={() => file.current?.click()}>Import JSON</button>
        <input ref={file} type="file" accept="application/json,.json" className="hidden" onChange={(e) => { void importFile(e.target.files?.[0]); e.target.value = ''; }} />
        {customBank && <button className="btn btn-quiet" onClick={store.useBuiltInBank}>Use built-in bank</button>}
        <button className="btn btn-quiet" disabled={seenCount === 0} onClick={store.forgetSeen}>Forget {seenCount} played</button>
      </div>
      <p className="muted mt-2 text-sm">Questions from earlier games are held back until fresh ones run out.</p>
      {browse && <Modal title="Question bank" onClose={() => setBrowse(false)}><QuestionList questions={[...bank.values()]} /></Modal>}
      {failed && (
        <Modal title="That file wasn't imported" onClose={() => setFailed(null)}>
          <p className="mb-3">Fix these and import it again. Your current bank hasn't changed.</p>
          <ul className="space-y-1">{failed.issues.slice(0, 40).map((i, n) => <li key={n}><b>{i.id}</b> {i.message}</li>)}</ul>
          {failed.issues.length > 40 && <p className="muted mt-2">And {failed.issues.length - 40} more.</p>}
        </Modal>
      )}
    </section>
  );
}

export function Setup() {
  const { game, bank, tvOnline, prefs } = useHost();
  const [c, setConfig] = useState<GameConfig>(game.config);
  const [picking, setPicking] = useState<{ kind: 'round' | 'finale'; index: number } | null>(null);
  const [modal, setModal] = useState<'sound' | 'keys' | 'phones' | null>(null);

  const update = (patch: Partial<GameConfig>) => {
    const next = { ...c, ...patch };
    setConfig(next);
    store.saveConfig(next);
  };
  const setRound = (i: number, patch: Partial<RoundConfig>) => update({ rounds: c.rounds.map((r, x) => (x === i ? { ...r, ...patch } : r)) });
  const setRoundCount = (n: number) => update({
    rounds: Array.from({ length: n }, (_, i) => c.rounds[i] ?? DEFAULT_ROUNDS[i] ?? { name: `Mixed Round ${i + 1}`, category: 'mixed' as const, multiplier: 3 }),
  });
  const issues = problems(c, bank.size);
  const manual = c.selection === 'manual';
  const taken = new Set([...c.rounds.map((r) => r.questionId ?? ''), ...c.finaleQuestionIds]);
  const label = (id?: string) => (id && bank.get(id)?.question) || 'Random';
  const estimate = Math.round(4 + c.rounds.length * 6.5 + (c.finaleEnabled ? 8 : 0));

  return (
    <div className="mx-auto max-w-6xl px-4 pb-28 pt-8">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-5xl text-gold">{c.title || 'Your show'}</h1>
          <p className="muted mt-1 text-lg">Set up the show here. Only you see this window; the TV gets its own.</p>
        </div>
        <span className="flex flex-wrap items-start gap-2">
          <PhonesButton big onClick={() => setModal('phones')} />
          <OpenTvButton online={tvOnline} big />
        </span>
      </header>

      <div className="grid gap-5 lg:grid-cols-2">
        <TeamEditor index={0} team={c.teams[0]} onChange={(t) => update({ teams: [t, c.teams[1]] })} />
        <TeamEditor index={1} team={c.teams[1]} onChange={(t) => update({ teams: [c.teams[0], t] })} />

        <section className="panel lg:col-span-2">
          <h2 className="panel-title">Rounds</h2>
          <div className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Choice label="The game ends" value={c.mode} onChange={(mode) => update({ mode })} options={[{ value: 'rounds', label: 'After all rounds' }, { value: 'target', label: 'At a target score' }]} />
            {c.mode === 'target' && <NumberField label="Target score" value={c.targetScore} min={50} max={5000} onChange={(targetScore) => update({ targetScore })} />}
            <NumberField label="Number of rounds" value={c.rounds.length} min={1} max={MAX_ROUNDS} onChange={setRoundCount} />
            <Choice label="Questions" value={c.selection} onChange={(selection) => update({ selection })} options={[{ value: 'random', label: 'Random' }, { value: 'manual', label: 'I’ll pick' }]} />
          </div>
          <ol className="space-y-2">
            {c.rounds.map((r, i) => (
              <li key={i} className="grid items-center gap-2 rounded-lg bg-night p-2 sm:grid-cols-[2rem_1fr_12rem_9rem_auto]">
                <span className="muted text-center font-bold">{i + 1}</span>
                <input className="field" aria-label={`Round ${i + 1} name`} maxLength={28} value={r.name} onChange={(e) => setRound(i, { name: e.target.value })} />
                <select className="field" aria-label={`Round ${i + 1} category`} value={r.category} onChange={(e) => setRound(i, { category: e.target.value as RoundConfig['category'], questionId: undefined })}>
                  {[...ALL_CATEGORIES, 'mixed' as const].map((x) => <option key={x} value={x}>{CATEGORY_LABEL[x]}</option>)}
                </select>
                <select className="field" aria-label={`Round ${i + 1} multiplier`} value={r.multiplier} onChange={(e) => setRound(i, { multiplier: Number(e.target.value) })}>
                  <option value={1}>Single</option><option value={2}>Double</option><option value={3}>Triple</option>
                </select>
                {manual ? <button className="btn btn-quiet max-w-64 justify-start truncate text-left text-sm" onClick={() => setPicking({ kind: 'round', index: i })}>{label(r.questionId)}</button> : <span />}
              </li>
            ))}
          </ol>
          <p className="muted mt-3 text-sm">
            About {estimate} minutes. {c.mode === 'target' ? 'If nobody has reached the target after these, mixed rounds are added until someone does.' : 'A tie goes to a sudden-death question.'}
          </p>
        </section>

        <section className="panel space-y-4">
          <h2 className="panel-title">Lightning Finale</h2>
          <Choice label="Finale" value={c.finaleEnabled ? 'on' : 'off'} onChange={(v) => update({ finaleEnabled: v === 'on' })} options={[{ value: 'on', label: 'Play it' }, { value: 'off', label: 'Skip it' }]} />
          {c.finaleEnabled && (
            <>
              <div className="grid grid-cols-3 gap-3">
                <NumberField label="First player" suffix="sec" value={c.finaleTimers[0]} min={5} max={120} onChange={(n) => update({ finaleTimers: [n, c.finaleTimers[1]] })} />
                <NumberField label="Second player" suffix="sec" value={c.finaleTimers[1]} min={5} max={120} onChange={(n) => update({ finaleTimers: [c.finaleTimers[0], n] })} />
                <NumberField label="Points to win" value={c.finaleThreshold} min={50} max={500} onChange={(finaleThreshold) => update({ finaleThreshold })} />
              </div>
              {manual && (
                <ol className="space-y-2">
                  {Array.from({ length: FINALE_QUESTIONS }, (_, i) => (
                    <li key={i}><button className="btn btn-quiet w-full justify-start text-left text-sm" onClick={() => setPicking({ kind: 'finale', index: i })}>{i + 1}. {label(c.finaleQuestionIds[i])}</button></li>
                  ))}
                </ol>
              )}
            </>
          )}
        </section>

        <section className="panel space-y-4">
          <h2 className="panel-title">Show and rules</h2>
          <label className="block"><span className="mb-1 block text-sm font-semibold">Show title</span>
            <input className="field" maxLength={40} value={c.title} onChange={(e) => update({ title: e.target.value })} /></label>
          <label className="block"><span className="mb-1 block text-sm font-semibold">Tagline</span>
            <input className="field" maxLength={60} value={c.tagline} onChange={(e) => update({ tagline: e.target.value })} /></label>
          <Choice label="A successful steal wins" value={c.stealRule} onChange={(stealRule) => update({ stealRule })} options={[{ value: 'bank', label: 'The bank' }, { value: 'bankPlus', label: 'The bank plus the stolen answer' }]} />
          <div className="grid grid-cols-3 gap-3">
            <NumberField label="Face-off" suffix="sec" value={c.faceoffSeconds} min={3} max={60} onChange={(faceoffSeconds) => update({ faceoffSeconds })} />
            <NumberField label="Each answer" suffix="sec" value={c.answerSeconds} min={3} max={120} onChange={(answerSeconds) => update({ answerSeconds })} />
            <NumberField label="Steal huddle" suffix="sec" value={c.stealSeconds} min={5} max={180} onChange={(stealSeconds) => update({ stealSeconds })} />
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <Choice label="Sound effects" value={c.sound ? 'on' : 'off'} onChange={(v) => { update({ sound: v === 'on' }); store.setPrefs({ muted: v === 'off' }); }} options={[{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }]} />
            <button className="btn btn-quiet" onClick={() => setModal('sound')}>Sound settings</button>
            <button className="btn btn-quiet" onClick={() => setModal('keys')}>Keyboard shortcuts</button>
          </div>
        </section>

        <section className="panel space-y-4">
          <h2 className="panel-title">Question mix</h2>
          <fieldset>
            <legend className="mb-1 text-sm font-semibold">Categories for mixed rounds and the finale</legend>
            <div className="flex flex-wrap gap-2">
              {ALL_CATEGORIES.map((x: Category) => {
                const on = c.categories.includes(x);
                return <button key={x} aria-pressed={on} className={`btn ${on ? 'btn-gold' : 'btn-quiet'}`} onClick={() => update({ categories: on ? c.categories.filter((y) => y !== x) : [...c.categories, x] })}>{CATEGORY_LABEL[x]}</button>;
              })}
            </div>
          </fieldset>
          <Choice label="Difficulty" value={c.difficulty} onChange={(difficulty) => update({ difficulty })} options={[{ value: 'any', label: 'All levels' }, { value: 'easy', label: 'Easy only' }, { value: 'tougher', label: 'Tougher' }]} />
        </section>

        <BankPanel />
      </div>

      <footer className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-night/95">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div role="status" className={issues.length ? 'text-gold' : 'muted'}>{issues[0] ?? (tvOnline ? 'Everything is ready.' : 'Ready. Open the audience display and drag it to the TV.')}</div>
          <div className="flex gap-2">
            <button className="btn btn-quiet" onClick={() => { const d = defaultConfig(); setConfig(d); store.saveConfig(d); }}>Restore defaults</button>
            <button className="btn btn-gold btn-big" disabled={issues.length > 0} onClick={() => store.startGame(tidy({ ...c, sound: !prefs.muted }))}>Start the show</button>
          </div>
        </div>
      </footer>

      {modal === 'phones' && <PhonesModal onClose={() => setModal(null)} />}
      {modal === 'sound' && <SoundModal onClose={() => setModal(null)} />}
      {modal === 'keys' && <ShortcutsModal onClose={() => setModal(null)} />}
      {picking && (
        <QuestionPicker title={picking.kind === 'round' ? `Question for round ${picking.index + 1}` : `Finale question ${picking.index + 1}`}
          questions={[...bank.values()].filter((q) => picking.kind === 'round' || q.lightning)} taken={taken}
          initial={picking.kind === 'round' ? c.rounds[picking.index].category : 'mixed'} onClose={() => setPicking(null)}
          onPick={(q) => {
            if (picking.kind === 'round') return setRound(picking.index, { questionId: q.id });
            const ids = Array.from({ length: FINALE_QUESTIONS }, (_, i) => c.finaleQuestionIds[i] ?? '');
            ids[picking.index] = q.id;
            update({ finaleQuestionIds: ids });
          }} />
      )}
    </div>
  );
}
