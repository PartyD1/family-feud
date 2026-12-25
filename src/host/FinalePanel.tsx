import { useEffect, useRef, useState } from 'react';
import { entryPoints, finaleTotal } from '../game/engine';
import { playerName } from '../game/view';
import { store, useHost } from '../sync/store';

export function FinalePanel({ onReplace }: { onReplace: (index: number) => void }) {
  const { game, bank } = useHost();
  const f = game.finale!;
  const [text, setText] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const team = game.config.teams[f.team];
  const duplicate = game.cue.type === 'finaleDuplicate' && f.step === 'run';
  const rejected = useRef('');

  useEffect(() => {
    if (f.step === 'run') input.current?.focus();
  }, [f.step, f.current, f.leg]);
  useEffect(() => setText(''), [f.step, f.leg, f.current]);

  const submit = () => {
    if (!text.trim()) return store.dispatch({ type: 'FINALE_PASS' });
    rejected.current = text;
    store.dispatch({ type: 'FINALE_ANSWER', text });
    setText('');
  };

  if (f.step === 'pick' || (f.step === 'ready' && f.leg === 0)) {
    return (
      <div className="space-y-4">
        {([0, 1] as const).map((slot) => (
          <fieldset key={slot}>
            <legend className="mb-1 font-semibold">{slot === 0 ? 'Goes first' : 'Goes second'}</legend>
            <div className="flex flex-wrap gap-2">
              {team.players.map((p, i) => (
                <button key={i} aria-pressed={f.players[slot] === i} className={`btn ${f.players[slot] === i ? 'btn-gold' : 'btn-quiet'}`} onClick={() => store.dispatch({ type: 'FINALE_PICK', slot, player: i })}>{p}</button>
              ))}
            </div>
          </fieldset>
        ))}
        <div>
          <h3 className="mb-1 font-semibold">Finale questions</h3>
          <ol className="space-y-2">
            {f.questionIds.map((id, i) => (
              <li key={id} className="flex items-center justify-between gap-3 rounded-lg bg-night px-3 py-2">
                <span>{i + 1}. {bank.get(id)?.question}</span>
                <span className="flex shrink-0 gap-2">
                  <button className="btn btn-quiet" onClick={() => store.dispatch({ type: 'REPLACE_QUESTION', index: i })}>Swap</button>
                  <button className="btn btn-quiet" onClick={() => onReplace(i)}>Pick</button>
                </span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    );
  }

  const q = bank.get(f.questionIds[f.current])!;
  return (
    <div className="space-y-4">
      {f.step === 'run' && (
        <div className="rounded-xl bg-night p-4">
          <p className="muted font-semibold">Question {f.current + 1} of {f.questionIds.length}</p>
          <p className="mb-3 text-3xl font-bold leading-tight">{q.question}</p>
          <div className="flex gap-2">
            <input ref={input} className="field min-h-14 text-2xl" aria-label="Player's answer" autoComplete="off" value={text}
              onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } }} />
            <button className="btn btn-gold btn-big" onClick={submit}>{text.trim() ? 'Save' : 'Pass'}</button>
          </div>
          {duplicate && (
            <div className="mt-3 flex flex-wrap items-center gap-3" role="alert">
              <span className="text-xl font-bold text-gold">Already said by the first player. Ask for another.</span>
              {rejected.current && <button className="btn btn-quiet" onClick={() => { store.dispatch({ type: 'FINALE_ANSWER', text: rejected.current, force: true }); rejected.current = ''; }}>It’s different, accept it</button>}
            </div>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            {f.leg === 1 && <button className="btn btn-stop" onClick={() => { rejected.current = ''; store.dispatch({ type: 'FINALE_DUPLICATE' }); }}>Duplicate</button>}
            <button className="btn btn-quiet" onClick={() => store.dispatch({ type: 'FINALE_STOP' })}>Stop the turn early</button>
          </div>
        </div>
      )}

      <table className="w-full border-separate border-spacing-y-1.5 text-left">
        <thead className="muted text-sm">
          <tr><th className="px-2">Question</th>{([0, 1] as const).map((l) => <th key={l} className="px-2">{playerName(game, f.team, f.players[l])}</th>)}</tr>
        </thead>
        <tbody>
          {f.questionIds.map((id, i) => {
            const question = bank.get(id)!;
            return (
              <tr key={id} className={`bg-night ${f.step === 'run' && f.current === i ? 'outline-2 outline-gold' : ''}`}>
                <td className="w-1/3 rounded-l-lg px-2 py-2">
                  {f.step === 'run' ? <button className="cursor-pointer text-left underline-offset-4 hover:underline" onClick={() => store.dispatch({ type: 'FINALE_GOTO', index: i })}>{i + 1}. {question.question}</button> : `${i + 1}. ${question.question}`}
                </td>
                {([0, 1] as const).map((leg) => {
                  const e = f.entries[leg][i];
                  const editable = leg === f.leg && (f.step === 'review' || f.step === 'reveal') && f.shown[leg][i] < 2;
                  const repeat = leg === 1 && e?.match != null && f.entries[0][i]?.match === e.match;
                  return (
                    <td key={leg} className="px-2 py-2 last:rounded-r-lg">
                      {e ? <div className="font-semibold">“{e.text}”</div> : <div className="muted">{leg <= f.leg && f.step !== 'run' ? 'No answer' : ''}</div>}
                      {editable ? (
                        <select className="field mt-1" aria-label={`Match for question ${i + 1}`} value={e?.match ?? ''} onChange={(x) => store.dispatch({ type: 'FINALE_MATCH', index: i, match: x.target.value === '' ? null : Number(x.target.value) })}>
                          <option value="">Not on the board: 0</option>
                          {question.answers.map((a, n) => <option key={n} value={n}>{a.text}: {a.points}</option>)}
                        </select>
                      ) : e && <div className="muted text-sm">{e.match === null ? 'Not on the board' : question.answers[e.match].text}: {entryPoints(f, bank, leg, i)}{f.shown[leg][i] === 2 ? ' (shown)' : ''}</div>}
                      {repeat && <div className="text-sm text-gold">Same as the first player: scores 0</div>}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="text-lg">Shown so far: <b className="text-gold">{finaleTotal(f, bank)}</b> of {game.config.finaleThreshold}</p>
      {f.step === 'result' && !f.topShown && <button className="btn btn-quiet" onClick={() => store.dispatch({ type: 'FINALE_TOP' })}>Show the top answers on the TV</button>}
    </div>
  );
}
