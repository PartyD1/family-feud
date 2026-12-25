import { memo, useEffect, useState, type ReactNode } from 'react';
import type { Cue } from '../game/types';
import { archPath } from './arch';
import { isFresh } from './hooks';

export const W = 1920;
export const H = 1080;

/** The set: a receding tunnel of lit arches, sweeping beams and a glossy floor. */
const Backdrop = memo(function Backdrop() {
  const arches = [
    { w: 2320, h: 1190, c: '#1b56d8' },
    { w: 1880, h: 1010, c: '#2f7bff' },
    { w: 1480, h: 850, c: '#4f9bff' },
    { w: 1110, h: 690, c: '#ffc247' },
    { w: 780, h: 540, c: '#ffdf94' },
  ];
  return (
    <div className="backdrop" aria-hidden>
      <div className="beams">
        {[-34, -16, 14, 32].map((deg, i) => (
          <i key={deg} style={{ ['--deg' as string]: `${deg}deg`, animationDelay: `${i * -2.7}s`, left: `${14 + i * 24}%` }} />
        ))}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="arches">
        {arches.map((a, i) => {
          const d = archPath(W / 2, 1000, a.w, a.h, 5);
          return (
            <g key={a.w} className="arch" style={{ animationDelay: `${(arches.length - i) * -0.5}s` }}>
              <path d={d} stroke={a.c} strokeWidth={34} opacity={0.07} />
              <path d={d} stroke={a.c} strokeWidth={14} opacity={0.14} />
              <path d={d} stroke={a.c} strokeWidth={3.5} opacity={0.85} />
              <path d={d} stroke="#fff" strokeWidth={9} strokeDasharray="0 46" strokeLinecap="round" opacity={0.5} />
            </g>
          );
        })}
      </svg>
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
