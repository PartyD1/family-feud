import { useCallback, useEffect, useRef, useState } from 'react';
import type { AudienceView } from '../game/view';
import { openLink, VIEW_KEY, type Link } from '../sync/channel';
import { openRemoteLink } from '../sync/remote';
import { load } from '../sync/storage';
import { cleanRoom } from '../buzz/room';
import { Show } from './Show';
import { Stage } from './Stage';

const roomFromUrl = () => cleanRoom(window.location.hash.split('=')[1] ?? '');

function JoinRoom() {
  const [code, setCode] = useState('');
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (code.length === 4) window.location.hash = `#tv=${code}`; }}>
      Host on another laptop? Room code
      <input value={code} onChange={(e) => setCode(cleanRoom(e.target.value))} aria-label="Room code" autoComplete="off" />
      <button disabled={code.length !== 4}>Connect</button>
    </form>
  );
}

/** With a room code the display follows a host on another computer; without one, a host in this browser. */
export default function AudienceApp() {
  const [room, setRoom] = useState(roomFromUrl);
  useEffect(() => {
    const onHash = () => setRoom(roomFromUrl());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  return <Display key={room} room={room.length === 4 ? room : null} />;
}

/** The television window. It only ever receives the audience-safe view. */
function Display({ room }: { room: string | null }) {
  const isPreview = window.location.hash.startsWith('#tv-preview');
  const [view, setView] = useState<AudienceView | null>(() => (room ? null : load<AudienceView>(VIEW_KEY)));
  const [hint, setHint] = useState(false);
  const [disconnected, setDisconnected] = useState(false);
  const link = useRef<Link | null>(null);
  const lastHost = useRef(0);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      // Browsers only allow fullscreen from a click or key press inside this window.
      setHint(true);
      window.setTimeout(() => setHint(false), 5000);
    }
  }, []);

  useEffect(() => {
    const startedAt = Date.now();
    const hostSeen = () => {
      lastHost.current = Date.now();
      setDisconnected(false);
    };
    const l = (room ? openRemoteLink.bind(null, room) : openLink)((m) => {
      if (m.t === 'view') { setView(m.view); hostSeen(); }
      if (m.t === 'hostAlive') hostSeen();
      if (m.t === 'claim' && !isPreview) l.send({ t: 'hello' });
      if (m.t === 'fullscreen' && !isPreview) void toggleFullscreen();
    });
    link.current = l;
    const alive = () => l.send({ t: 'alive', fullscreen: !!document.fullscreenElement });
    if (!isPreview) l.send({ t: 'hello' });
    const beat = isPreview ? null : window.setInterval(alive, 1500);
    const health = isPreview ? null : window.setInterval(() => {
      setDisconnected(Date.now() - Math.max(lastHost.current, startedAt) > 4500);
    }, 1000);
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || (e.target as HTMLElement).matches('input, button')) return;
      if (e.key.toLowerCase() === 'f') void toggleFullscreen();
      else if (!room) l.send({ t: 'key', key: e.key });
      if (e.key === ' ') e.preventDefault();
    };
    if (!isPreview) {
      document.addEventListener('fullscreenchange', alive);
      window.addEventListener('keydown', onKey);
    }
    return () => {
      if (beat !== null) window.clearInterval(beat);
      if (health !== null) window.clearInterval(health);
      document.removeEventListener('fullscreenchange', alive);
      window.removeEventListener('keydown', onKey);
      l.close();
    };
  }, [toggleFullscreen, isPreview, room]);

  useEffect(() => {
    document.title = view ? `${view.title} (${isPreview ? 'preview' : 'TV'})` : 'TV display';
  }, [view, isPreview]);

  return (
    <div className="tv" onDoubleClick={isPreview ? undefined : () => void toggleFullscreen()}>
      <Stage cue={view?.cue ?? null}>
        {view ? <Show view={view} /> : null}
      </Stage>
      {!isPreview && disconnected && <div className="tv-disconnected" role="status">{room ? `Waiting for the host panel in room ${room}. Check that it is open and online.` : 'Waiting for the host panel. Open this TV display from the host in the same browser and at the same address.'}<JoinRoom /></div>}
      {!isPreview && hint && <div className="tv-hint">Double-click this screen or press F to go fullscreen</div>}
    </div>
  );
}
