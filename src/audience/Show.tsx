import type { AudienceView } from '../game/view';
import type { Cue } from '../game/types';
import { T } from '../timing';
import { joinQr } from '../buzz/link';
import { Board, FaceoffCard, RoundIntro } from './Board';
import { Confetti } from './Confetti';
import { Finale } from './Finale';
import { Overlay } from './Overlays';
import { ArchPanel, TitleLockup, at, teamClass } from './parts';
import { Fit, useLiveCue } from './hooks';

function Opening({ view }: { view: AudienceView }) {
  return (
    <div className="scene opening">
      <div className="opening-sweep" />
      <TitleLockup title={view.title} tagline={view.tagline} animate />
    </div>
  );
}

function TeamIntro({ view }: { view: AudienceView }) {
  const t = view.teamIntro;
  const { name, players } = view.teams[t];
  const small = players.length > 6;
  return (
    <div className={`scene team-intro ${teamClass(t)}`} key={t}>
      <div className={t === 0 ? 'from-left' : 'from-right'}>
        <ArchPanel width={860} height={900} lobes={6}>
          <div className="kicker">Please welcome</div>
          <Fit className="team-name" max={170} min={36} lines={2} style={{ width: 660, height: 340 }}>{name}</Fit>
        </ArchPanel>
      </div>
      <div className={`roster ${small ? 'two' : ''}`}>
        {players.map((p, i) => (
          <div key={i} className="plate" style={at(0.8 + i * 0.28)}>
            <Fit max={small ? 58 : 80} min={28} style={{ width: small ? 330 : 640, height: small ? 74 : 98 }}>{p}</Fit>
            {i === 0 && <small>Captain</small>}
          </div>
        ))}
      </div>
    </div>
  );
}

function Winner({ view }: { view: AudienceView }) {
  if (view.winner === null && !view.finale) {
    return (
      <div className="scene winner">
        <div className="kicker rise" style={at(0.3)}>No tiebreaker question remains</div>
        <Fit className="headline slam" max={290} min={110} style={{ width: 1760, height: 480, ...at(0.7) }}>It’s a tie</Fit>
        <div className="intro-scores rise" style={at(1.6)}>
          {([0, 1] as const).map((t) => (
            <div key={t} className={teamClass(t)}>
              <Fit max={48} style={{ width: 460, height: 58 }}>{view.teams[t].name}</Fit>
              <b>{view.teams[t].score}</b>
            </div>
          ))}
        </div>
      </div>
    );
  }
  const w = view.winner ?? 0;
  const champs = view.phase === 'end' && view.finale;
  const lines = champs
    ? view.finale!.won ? 'Lightning Finale champions' : 'Tonight’s winners'
    : 'Your winners';
  const team = champs ? view.finale!.team : w;
  return (
    <div className={`scene winner ${teamClass(team)}`}>
      <Confetti />
      <div className="kicker rise" style={at(0.3)}>{lines}</div>
      <Fit className="headline slam" max={290} min={110} lines={2} style={{ width: 1760, height: 480, ...at(0.7) }}>{view.teams[team].name}</Fit>
      <div className="intro-scores rise" style={at(1.6)}>
        {([0, 1] as const).map((t) => (
          <div key={t} className={teamClass(t)}>
            <Fit max={48} style={{ width: 460, height: 58 }}>{view.teams[t].name}</Fit>
            <b>{view.teams[t].score}</b>
          </div>
        ))}
      </div>
    </div>
  );
}

function FinaleVictory({ view, live }: { view: AudienceView; live: boolean }) {
  const f = view.finale!;
  return (
    <div className={`victory ${live ? 'live' : ''}`} style={live ? at(T.finaleBeat) : undefined}>
      <Confetti />
      <div className="rays" />
      <Fit className="headline" max={260} style={{ width: 1760, height: 290 }}>They did it!</Fit>
      <div className="victory-total">{f.total} points</div>
      <Fit className="kicker" max={72} style={{ width: 1500, height: 90 }}>{`${f.players[0]} & ${f.players[1]}`}</Fit>
    </div>
  );
}

function scene(view: AudienceView, cue: Cue | null) {
  switch (view.phase) {
    case 'setup':
    case 'standby':
      return (
        <div className="scene standby">
          <TitleLockup title={view.title} tagline={view.tagline} />
          {view.room && (
            <div className="join">
              <img src={joinQr(view.room)} alt="" />
              <div><small>One phone per team. Scan to buzz.</small><b>{view.room}</b></div>
            </div>
          )}
        </div>
      );
    case 'opening':
      return cue || view.cue.type === 'opening' ? <Opening view={view} /> : null;
    case 'teams':
      return <TeamIntro view={view} />;
    case 'winner':
    case 'end':
      return <Winner view={view} />;
    case 'finale':
      return <Finale view={view} cue={cue} />;
    case 'roundIntro':
      return view.round && <RoundIntro view={view} />;
    default:
      if (!view.round) return null;
      return view.phase === 'faceoff' && view.round.step === 'ready' ? <FaceoffCard view={view} /> : <Board view={view} cue={cue} />;
  }
}

export function Show({ view }: { view: AudienceView }) {
  const cue = useLiveCue(view.cue);
  const beaten = view.phase === 'finale' && view.finale?.step === 'result' && view.finale.won;
  return (
    <>
      {scene(view, cue)}
      <Overlay view={view} cue={cue} />
      {beaten && !view.finale!.rows.some((r) => r.top) && <FinaleVictory view={view} live={cue?.type === 'finaleWin'} />}
      {view.paused && (
        <div className="paused">
          <TitleLockup title={view.title} />
          <div className="kicker">We’ll be right back</div>
        </div>
      )}
    </>
  );
}
