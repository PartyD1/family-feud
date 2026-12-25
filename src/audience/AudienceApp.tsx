import { useCallback, useEffect, useRef, useState } from 'react';
import type { AudienceView } from '../game/view';
import { openLink, VIEW_KEY, type Link } from '../sync/channel';
import { load } from '../sync/storage';
import { Show } from './Show';
import { Stage } from './Stage';

/** The television window. It only ever receives the audience-safe view. */
export default function AudienceApp() {
  const [view, setView] = useState<AudienceView | null>(() => load<AudienceView>(VIEW_KEY));
  const [hint, setHint] = useState(false);
  const link = useRef<Link | null>(null);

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
    const l = openLink((m) => {
      if (m.t === 'view') setView(m.view);
      if (m.t === 'claim') l.send({ t: 'hello' });
      if (m.t === 'fullscreen') void toggleFullscreen();
    });
    link.current = l;
    const alive = () => l.send({ t: 'alive', fullscreen: !!document.fullscreenElement });
    l.send({ t: 'hello' });
    const beat = window.setInterval(alive, 1500);
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (e.key.toLowerCase() === 'f') void toggleFullscreen();
      else l.send({ t: 'key', key: e.key });
      if (e.key === ' ') e.preventDefault();
    };
    document.addEventListener('fullscreenchange', alive);
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearInterval(beat);
      document.removeEventListener('fullscreenchange', alive);
      window.removeEventListener('keydown', onKey);
      l.close();
    };
  }, [toggleFullscreen]);

  useEffect(() => {
    document.title = view ? `${view.title} (TV)` : 'TV display';
  }, [view]);

  return (
    <div className="tv" onDoubleClick={() => void toggleFullscreen()}>
      <Stage cue={view?.cue ?? null}>
        {view ? <Show view={view} /> : null}
      </Stage>
      {hint && <div className="tv-hint">Double-click this screen or press F to go fullscreen</div>}
    </div>
  );
}
