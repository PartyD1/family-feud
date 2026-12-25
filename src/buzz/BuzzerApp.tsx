import { useEffect, useRef, useState } from 'react';
import type { TeamId } from '../game/types';
import { load, save } from '../sync/storage';
import { buzzTopic, cleanRoom, type BuzzMessage, type BuzzState } from './room';
import { openWire, type Wire } from './wire';
import './buzzer.css';

const phone = (() => {
  const id = load<string>('parivaar.phone') ?? Math.random().toString(36).slice(2);
  save('parivaar.phone', id);
  return id;
})();

const roomFromUrl = () => cleanRoom(window.location.hash.split('=')[1] ?? '');

/** Keeps the phone from dimming mid-round. Not every browser allows it. */
function useAwake() {
  useEffect(() => {
    const ask = () => { if (document.visibilityState === 'visible') navigator.wakeLock?.request('screen').catch(() => {}); };
    ask();
    document.addEventListener('visibilitychange', ask);
    document.addEventListener('click', ask);
    return () => {
      document.removeEventListener('visibilitychange', ask);
      document.removeEventListener('click', ask);
    };
  }, []);
}

function EnterRoom() {
  const [code, setCode] = useState('');
  return (
    <form className="buzz-page" onSubmit={(e) => { e.preventDefault(); if (code.length === 4) window.location.hash = `#buzz=${code}`; }}>
      <h1>Enter the room code</h1>
      <p>It’s on the TV and the host’s screen.</p>
      <input value={code} onChange={(e) => setCode(cleanRoom(e.target.value))} aria-label="Room code" autoCapitalize="characters" autoComplete="off" autoFocus />
      <button className="buzz-go" disabled={code.length !== 4}>Join</button>
    </form>
  );
}

function Buzzer({ room }: { room: string }) {
  const teamKey = `parivaar.buzzTeam.${room}`;
  const [state, setState] = useState<BuzzState | null>(null);
  const [seats, setSeats] = useState<[string | null, string | null]>([null, null]);
  const [notice, setNotice] = useState('');
  const [online, setOnline] = useState(false);
  const [team, setTeam] = useState<TeamId | null>(() => load<TeamId>(teamKey));
  const [pressed, setPressed] = useState<string | null>(null);
  const wire = useRef<Wire<BuzzMessage> | null>(null);
  const teamRef = useRef(team);
  teamRef.current = team;
  useAwake();

  useEffect(() => {
    let heard = Date.now();
    let current: Wire<BuzzMessage>;
    const ping = () => current.send({ t: 'ping', phone, team: teamRef.current });
    const join = () => {
      heard = Date.now();
      current = openWire<BuzzMessage>(buzzTopic(room), (m) => {
        if (m.t !== 'state') return;
        heard = Date.now();
        setState(m.state);
        setSeats(m.seats);
        const t = teamRef.current;
        if (t !== null && (m.removed.includes(phone) || (m.seats[t] !== null && m.seats[t] !== phone))) {
          setNotice(m.removed.includes(phone) ? 'The host removed this phone.' : `Another phone is already the buzzer for ${m.state.teams[t]}.`);
          save(teamKey, null);
          teamRef.current = null;
          setTeam(null);
          ping();
        }
        setOnline(true);
      }, (up) => { if (up) ping(); else setOnline(false); });
      wire.current = current;
    };
    const rejoin = () => { current.close(); join(); };
    join();
    const beat = window.setInterval(() => {
      ping();
      const quiet = Date.now() - heard;
      if (quiet > 5000) setOnline(false);
      if (quiet > 12000) rejoin();
    }, 1500);
    // A phone that was locked often comes back with a dead connection.
    const onShow = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - heard > 4000) { setOnline(false); rejoin(); } else ping();
    };
    document.addEventListener('visibilitychange', onShow);
    return () => {
      window.clearInterval(beat);
      document.removeEventListener('visibilitychange', onShow);
      current.close();
    };
  }, [room, teamKey]);

  const open = state?.open ?? null;
  const sending = open !== null && pressed === open;
  // Repeat until the host locks the buzzers, in case a message is lost.
  useEffect(() => {
    if (!sending || team === null || open === null) return;
    const id = window.setInterval(() => wire.current?.send({ t: 'buzz', phone, team, open }), 300);
    return () => window.clearInterval(id);
  }, [sending, team, open]);

  const pick = (t: TeamId | null) => {
    save(teamKey, t);
    setTeam(t);
    teamRef.current = t;
    setNotice('');
    wire.current?.send({ t: 'ping', phone, team: t });
  };

  if (!state) {
    return (
      <div className="buzz-page">
        <h1>Connecting…</h1>
        <p>Room <b>{room}</b>. The host’s screen needs to be open.</p>
        <button className="buzz-link" onClick={() => { window.location.hash = '#buzz'; }}>Use a different code</button>
      </div>
    );
  }
  if (team === null) {
    return (
      <div className="buzz-page">
        <h1>Which team is this phone for?</h1>
        {([0, 1] as const).map((t) => {
          const taken = seats[t] !== null && seats[t] !== phone;
          return (
            <button key={t} className={`buzz-team team-${t}`} disabled={taken} onClick={() => pick(t)}>
              {state.teams[t]}{taken && <small>Already has a phone</small>}
            </button>
          );
        })}
        <p role="alert">{notice}</p>
      </div>
    );
  }

  const seated = seats[team] === phone;
  const live = online && seated && open !== null && !sending;
  const mine = state.turn === team;
  const name = state.reps?.[team];
  const [big, small] = !online ? ['Reconnecting…', 'Hold on a second']
    : !seated ? ['Joining…', 'Hold on a second']
    : state.paused ? ['Paused', 'We’ll be right back']
      : sending ? ['Buzzed!', 'Checking who was first']
        : open !== null ? ['BUZZ!', name ? `${name}, hit it when you know it` : 'Hit it when you know it']
          : state.turn !== null ? (mine
            ? (state.second ? ['Your turn', `${name}, give your answer`] : ['You’re first!', `${name}, give your answer`])
            : (state.second ? ['Wait', 'The other team is answering'] : ['Too late', `${state.teams[state.turn]} got in first`]))
            : state.ready ? ['Get ready', name ? `${name} is up` : ''] : ['Buzzer locked', 'It lights up at the next face-off'];

  const buzz = () => {
    if (!live || open === null) return;
    wire.current?.send({ t: 'buzz', phone, team, open });
    setPressed(open);
    navigator.vibrate?.(80);
  };

  return (
    <div className={`buzz-page buzz-play team-${team}`}>
      <header><b>{state.teams[team]}</b><button className="buzz-link" onClick={() => pick(null)}>Switch team</button></header>
      <button className={`buzz-button ${live ? 'live' : ''} ${mine && online ? 'won' : ''}`} disabled={!live}
        onPointerDown={buzz} onClick={buzz}>{big}</button>
      <p role="status">{small}</p>
    </div>
  );
}

/** The page a team opens on its phone. */
export default function BuzzerApp() {
  const [room, setRoom] = useState(roomFromUrl);
  useEffect(() => {
    document.title = 'Buzzer';
    const onHash = () => setRoom(roomFromUrl());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  return room.length === 4 ? <Buzzer key={room} room={room} /> : <EnterRoom />;
}
