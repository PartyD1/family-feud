import type { AudienceView, RoundView, TileView } from '../game/view';
import type { Cue, TeamId } from '../game/types';
import { T } from '../timing';
import { ArchPanel, Clock, StrikeMark, at, multiplierLabel, teamClass } from './parts';
import { CountUp, Fit } from './hooks';

function Tile({ tile, number, height, delay, nudge }: { tile: TileView; number: number; height: number; delay: number; nudge: boolean }) {
  return (
    <div className={`tile ${tile.revealed ? 'open' : ''} ${tile.late ? 'late' : ''} ${nudge ? 'nudge' : ''}`} style={{ height }}>
      <div className="tile-flip" style={{ transitionDelay: `${delay}s` }}>
        <div className="tile-face tile-front">
          <span className="tile-number" style={{ height: height - 26, width: height - 26, fontSize: height * 0.62 }}>{number}</span>
        </div>
        <div className="tile-face tile-back">
          {tile.revealed && (
            <>
              <Fit className="tile-text" max={Math.min(72, height * 0.66)} min={30} style={{ height: height - 24 }}>{tile.text!}</Fit>
              <span className="tile-points" style={{ fontSize: Math.min(80, height * 0.72) }}>{tile.points}</span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Tiles({ round, cue }: { round: RoundView; cue: Cue | null }) {
  const n = round.tiles.length;
  const rows = n === 1 ? 1 : Math.ceil(n / 2);
  const gap = 16;
  const height = n === 1 ? 190 : Math.min(128, (480 - gap * (rows - 1)) / rows);
  let order = 0;
  return (
    <div className={`tiles ${n === 1 ? 'solo' : ''}`} style={{ gridTemplateRows: `repeat(${rows}, auto)`, gap }}>
      {round.tiles.map((tile, i) => {
        const delay = cue?.type === 'revealAll' && tile.late ? order++ * T.tileStep : 0;
        return <Tile key={i} tile={tile} number={i + 1} height={height} delay={delay} nudge={cue?.type === 'duplicate' && cue.n === i} />;
      })}
      {n > 1 && n % 2 === 1 && <div className="tile blank" style={{ height }} />}
    </div>
  );
}

export function Podium({ view, team, active }: { view: AudienceView; team: TeamId; active: boolean }) {
  const { name, score } = view.teams[team];
  const paying = view.phase === 'roundEnd' && view.round?.result?.winner === team;
  return (
    <div className={`podium ${teamClass(team)} ${active ? 'active' : ''}`}>
      <div className="spot" />
      <Fit className="podium-name" max={58} min={26} style={{ width: 540, height: 66 }}>{name}</Fit>
      <div className="podium-score"><CountUp value={score} delay={paying ? T.beat : 0} duration={1.4} /></div>
    </div>
  );
}

function status(view: AudienceView): { text: string; tone?: TeamId | null } | null {
  const r = view.round!;
  const name = (t: TeamId) => view.teams[t].name;
  switch (view.phase) {
    case 'faceoff':
      if (r.step === 'open') return { text: 'Hands on the buzzer' };
      return r.player ? { text: `${r.player}, your answer?`, tone: r.active } : null;
    case 'playPass':
      return { text: 'Play or pass?', tone: r.control };
    case 'play':
      return { text: `${r.player}, your answer?`, tone: r.control };
    case 'steal': {
      const thief = r.active!;
      return r.stealAnnounced ? { text: `${r.player} answers for the steal`, tone: thief } : { text: `${name(thief)} can steal`, tone: thief };
    }
    case 'roundEnd':
      if (!r.result || r.result.winner === null) return { text: 'No points this round' };
      return { text: `${name(r.result.winner)} +${r.result.points}`, tone: r.result.winner };
    default:
      return null;
  }
}

export function Board({ view, cue }: { view: AudienceView; cue: Cue | null }) {
  const r = view.round!;
  const line = status(view);
  const tiebreaker = r.kind === 'tiebreaker';
  return (
    <div className="board-scene scrim">
      <div className="round-tag">
        <span>{tiebreaker ? 'Tiebreaker' : `Round ${r.number}`}</span>
        <Fit max={56} min={28} style={{ width: 560, height: 64 }}>{r.name}</Fit>
      </div>
      <ArchPanel width={420} height={232} lobes={4} className="bank">
        <div className="bank-value"><CountUp value={r.bank} duration={0.7} /></div>
      </ArchPanel>
      <div className={`multiplier-tag m${Math.min(3, r.multiplier)}`}>
        {tiebreaker ? 'Top answer only' : multiplierLabel(r.multiplier)}
      </div>
      <Fit className="question" max={72} min={36} lines={2} style={{ width: 1720, height: 142 }}>{r.question ?? ''}</Fit>
      <Tiles key={r.key} round={r} cue={cue} />
      <div className="deck">
        <Podium view={view} team={0} active={r.active === 0} />
        <div className="deck-centre">
          {line && <Fit key={line.text} className={`status ${teamClass(line.tone)}`} max={50} min={26} style={{ width: 600, height: 60 }}>{line.text}</Fit>}
          <div className="deck-row">
            {!tiebreaker && [1, 2, 3].map((n) => <StrikeMark key={n} lit={r.strikes >= n} />)}
            <Clock timer={view.timer} />
          </div>
        </div>
        <Podium view={view} team={1} active={r.active === 1} />
      </div>
    </div>
  );
}

export function RoundIntro({ view }: { view: AudienceView }) {
  const r = view.round!;
  const tiebreaker = r.kind === 'tiebreaker';
  const big = r.multiplier > 1 && !tiebreaker;
  return (
    <div className={`scene round-intro ${/bollywood/i.test(r.name) ? 'bollywood-intro' : ''}`} key={r.key}>
      <div className="kicker rise" style={at(0.2)}>{tiebreaker ? 'The scores are tied' : `Round ${r.number}`}</div>
      <Fit className="headline slam" max={210} min={90} lines={2} style={{ width: 1700, height: big ? 330 : 420, ...at(0.55) }}>{r.name}</Fit>
      <div className={`multiplier-hero m${Math.min(3, r.multiplier)} ${big ? 'big' : ''}`} style={at(1.2)}>
        {big && <b>×{r.multiplier}</b>}
        <span>{tiebreaker ? 'One answer. Winner takes the game.' : multiplierLabel(r.multiplier)}</span>
      </div>
      <div className="intro-scores rise" style={at(1.7)}>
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

export function FaceoffCard({ view }: { view: AudienceView }) {
  const r = view.round!;
  return (
    <div className="scene faceoff-card" key={`${r.key}:${r.reps.join()}`}>
      {([0, 1] as const).map((t) => (
        <div key={t} className={`contender ${teamClass(t)} ${t === 0 ? 'from-left' : 'from-right'}`}>
          <ArchPanel width={690} height={760} lobes={5}>
            <Fit className="contender-name" max={150} min={26} lines={2} style={{ width: 540, height: 280 }}>{r.reps[t]}</Fit>
            <Fit className="contender-team" max={56} min={26} style={{ width: 520, height: 70 }}>{view.teams[t].name}</Fit>
          </ArchPanel>
        </div>
      ))}
      <div className="versus"><span>Face</span><span>Off</span></div>
    </div>
  );
}
