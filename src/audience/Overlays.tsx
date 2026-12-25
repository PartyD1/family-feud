import type { ReactNode } from 'react';
import type { AudienceView } from '../game/view';
import type { Cue, TeamId } from '../game/types';
import { T } from '../timing';
import { at, teamClass } from './parts';
import { Fit } from './hooks';

function BigX({ count }: { count: number }) {
  return (
    <div className="big-x">
      {Array.from({ length: count }, (_, i) => (
        <svg key={i} viewBox="0 0 200 200" style={at(i * 0.09)} aria-hidden>
          <rect x="10" y="10" width="180" height="180" rx="26" className="x-frame" />
          <path d="M55 55 145 145M145 55 55 145" className="x-glow" />
          <path d="M55 55 145 145M145 55 55 145" className="x-core" />
          <path d="M55 55 145 145M145 55 55 145" className="x-shine" />
        </svg>
      ))}
    </div>
  );
}

/** Full-width announcement that sweeps in, holds, and clears itself. */
function Sash({ kicker, headline, sub, team, delay = 0, hold = 2.6, tone = '' }: {
  kicker?: string; headline: string; sub?: string; team?: TeamId | null; delay?: number; hold?: number; tone?: string;
}) {
  return (
    <div className={`sash ${teamClass(team)} ${tone}`} style={{ animationDelay: `${delay}s`, animationDuration: `${hold}s` }}>
      <div className="sash-band">
        {kicker && <Fit className="sash-kicker" max={64} style={{ width: 1600, height: 76 }}>{kicker}</Fit>}
        <Fit className="sash-headline" max={230} min={80} style={{ width: 1760, height: 240 }}>{headline}</Fit>
        {sub && <Fit className="sash-sub" max={64} style={{ width: 1600, height: 76 }}>{sub}</Fit>}
      </div>
    </div>
  );
}

function content(view: AudienceView, cue: Cue): ReactNode {
  const name = (t?: TeamId) => (t === undefined ? '' : view.teams[t].name);
  const award = view.round?.result?.points ?? 0;
  switch (cue.type) {
    case 'miss':
      return <BigX count={1} />;
    case 'strike':
      return <BigX count={cue.n ?? 1} />;
    case 'buzz':
      return <Sash hold={1.1} team={cue.team} headline={view.round?.player ?? name(cue.team)} kicker="Buzzed in first" />;
    case 'control':
      return (
        <>
          {cue.text === 'miss' && <BigX count={1} />}
          <Sash delay={T.beat} hold={2.8} team={cue.team} kicker={name(cue.team)} headline="Takes control" sub="Play or pass?" />
        </>
      );
    case 'play':
      return <Sash hold={2} team={cue.team} headline="Play!" sub={`${name(cue.team)} takes the board`} />;
    case 'pass':
      return <Sash hold={2} team={cue.team} headline="Pass!" sub={`${name(cue.team)} takes the board`} />;
    case 'stealReady':
      return <Sash hold={3} tone="steal" team={cue.team} kicker={name(cue.team)} headline="Chance to steal" sub="Huddle up. One answer." />;
    case 'stealWin':
      return cue.text === 'tiebreaker'
        ? <Sash delay={T.beat} hold={3.2} tone="win" team={cue.team} kicker="Sudden death" headline={`${name(cue.team)} wins it!`} />
        : <Sash delay={T.beat} hold={3.2} tone="win" team={cue.team} kicker={`${name(cue.team)} steals the bank`} headline={`+${award}`} />;
    case 'stealFail':
      return <><BigX count={1} /><Sash delay={T.beat} hold={3.2} tone="win" team={cue.team} kicker={`No steal. ${name(cue.team)} keeps the bank`} headline={`+${award}`} /></>;
    case 'clear':
      return <Sash delay={T.beat} hold={3.4} tone="win" team={cue.team} kicker={`${name(cue.team)} clears the board`} headline={`+${award}`} />;
    case 'duplicate':
      return <Sash hold={1.8} headline="Already said" sub="Try another answer" />;
    case 'finaleDuplicate':
      return <Sash hold={1.4} tone="alarm" headline="Try again" kicker="That answer is taken" />;
    case 'timeUp':
      return <Sash hold={1.8} tone="alarm" headline="Time's up" />;
    default:
      return null;
  }
}

export function Overlay({ view, cue }: { view: AudienceView; cue: Cue | null }) {
  if (!cue) return null;
  const body = content(view, cue);
  return body && <div className="overlay" key={cue.id}>{body}</div>;
}
