import type { AudienceView, FinaleCell, FinaleView } from '../game/view';
import type { Cue } from '../game/types';
import { T } from '../timing';
import { ArchPanel, Clock, at, teamClass } from './parts';
import { CountUp, Fit } from './hooks';

function Ready({ view, f }: { view: AudienceView; f: FinaleView }) {
  return (
    <div className="scene finale-ready" key={`${f.step}${f.leg}`}>
      <div className="kicker rise">{view.teams[f.team].name} plays the</div>
      <Fit className="headline slam" max={200} style={{ width: 1700, height: 230, ...at(0.3) }}>Lightning Finale</Fit>
      <div className="finale-pair rise" style={at(0.9)}>
        {f.players.map((name, i) => (
          <div key={i} className={`${teamClass(f.team)} ${f.step === 'ready' && f.leg === i ? 'up' : ''}`}>
            <span>{i === 0 ? 'Goes first' : 'Goes second'}</span>
            <Fit max={96} min={44} style={{ width: 640, height: 120 }}>{name}</Fit>
          </div>
        ))}
      </div>
      <div className="goal rise" style={at(1.3)}>
        {f.leg === 0 ? <><b>{f.target}</b> points to win it all</> : <><b>{f.target - f.total}</b> more points to win it all</>}
      </div>
    </div>
  );
}

function Run({ view, f }: { view: AudienceView; f: FinaleView }) {
  return (
    <div className="scene scrim finale-run">
      <div className="finale-run-head">
        <Fit className={`status ${teamClass(f.team)}`} max={72} style={{ width: 700, height: 86 }}>{f.players[f.leg]}</Fit>
        <div className="pips">{f.rows.map((_, i) => <i key={i} className={i < f.answered ? 'done' : ''} />)}</div>
      </div>
      <Clock timer={view.timer} size={400} always />
      <Fit key={f.current} className="finale-question rise" max={104} min={52} lines={2} style={{ width: 1680, height: 280 }}>
        {f.step === 'run' ? (f.question ?? '') : 'Answers locked in'}
      </Fit>
    </div>
  );
}

function Cell({ cell }: { cell: FinaleCell }) {
  return (
    <div className={`fcell s${cell.shown}`}>
      <div className="fcell-text">{cell.shown >= 1 && <Fit max={58} min={24} style={{ width: 470, height: 80 }}>{cell.text!}</Fit>}</div>
      <div className="fcell-points">{cell.shown === 2 ? <b className={cell.points ? '' : 'zero'}>{cell.points}</b> : cell.shown === 1 ? <i /> : null}</div>
    </div>
  );
}

function Reveal({ f, cue }: { f: FinaleView; cue: Cue | null }) {
  const active = f.rows.findIndex((r) => r.cells[f.leg].shown < 2);
  const live = f.rows.findIndex((r) => r.cells[f.leg].shown === 1);
  const last = f.rows.reduce((n, r, i) => (r.cells[f.leg].shown > 0 ? i : n), 0);
  const focus = f.step === 'result' ? null : live >= 0 ? live : last;
  const need = Math.max(0, f.target - f.total);
  const done = f.step === 'result';
  return (
    <div className={`scene scrim finale-board ${live >= 0 ? 'holding' : ''}`}>
      <div className="fhead">
        <div />
        {f.players.map((p, i) => (
          <Fit key={i} className={`${teamClass(f.team)} ${f.leg === i && !done ? 'up' : ''}`} max={54} min={26} style={{ width: 600, height: 64 }}>{p}</Fit>
        ))}
      </div>
      {f.rows.map((r, i) => (
        <div key={i} className={`frow ${focus === i && active !== -1 ? 'focus' : ''}`}>
          <div className="fq">
            {f.rows[i].top ? (
              <><small className="rise" style={at(i * T.tileStep)}>Top answer</small><Fit className="rise top" max={44} min={22} style={{ width: 460, height: 54, ...at(i * T.tileStep) }}>{r.top!}</Fit></>
            ) : r.question ? <Fit max={42} min={24} lines={2} style={{ width: 490, height: 100 }}>{r.question}</Fit> : <span className="fnum">{i + 1}</span>}
          </div>
          <Cell cell={r.cells[0]} />
          <Cell cell={r.cells[1]} />
        </div>
      ))}
      <div className="ffoot">
        <ArchPanel width={460} height={236} lobes={4} className="bank">
          <div className="bank-value"><CountUp value={f.total} duration={0.8} /></div>
        </ArchPanel>
        <div className="need">
          {f.won ? <span className="rise gold" style={at(T.finaleBeat)}>Target beaten!</span>
            : f.won === false ? <>Just <b>{need}</b> short</>
              : <><b><CountUp value={need} duration={0.8} /></b> points to go</>}
        </div>
      </div>
      {cue?.type === 'finaleAnswer' && <div className="dim-pulse" />}
    </div>
  );
}

export function Finale({ view, cue }: { view: AudienceView; cue: Cue | null }) {
  const f = view.finale!;
  if (f.step === 'pick' || f.step === 'ready') return <Ready view={view} f={f} />;
  if (f.step === 'run' || f.step === 'review') return <Run view={view} f={f} />;
  return <Reveal f={f} cue={cue} />;
}
