import { memo, useEffect, useState, type ReactNode } from 'react';
import type { Cue } from '../game/types';
import { isFresh } from './hooks';

export const W = 1920;
export const H = 1080;

/** A restrained studio set with an illuminated oval and broadcast lighting. */
const Backdrop = memo(function Backdrop() {
  return (
    <div className="backdrop" aria-hidden>
      <div className="set-halo" />
      <div className="beams">
        {[-25, -11, 11, 25].map((deg, i) => (
          <i key={deg} style={{ ['--deg' as string]: `${deg}deg`, animationDelay: `${i * -2.7}s`, left: `${20 + i * 20}%` }} />
        ))}
      </div>
      <div className="set-oval set-oval-outer" />
      <div className="set-oval set-oval-inner" />
      <div className="floor" />
      <div className="vignette" />
    </div>
  );
});

/** A fixed 1920×1080 canvas scaled to fit any screen, so the layout is identical on every TV. */
export function Stage({ children, cue }: { children: ReactNode; cue: Cue | null }) {
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const fit = () => setScale(Math.min(window.innerWidth / W, window.innerHeight / H));
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
  const shake = cue && (cue.type === 'strike' || cue.type === 'miss' || cue.type === 'stealFail') && isFresh(cue);
  return (
    <div className="stage" style={{ transform: `translate(-50%, -50%) scale(${scale})` }}>
      <Backdrop />
      <div className={shake ? 'stage-content shake' : 'stage-content'} style={shake ? { animationName: cue.id % 2 ? 'shakeA' : 'shakeB' } : undefined}>
        {children}
      </div>
    </div>
  );
}
