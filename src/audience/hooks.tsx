import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { Cue, Timer } from '../game/types';
import { T } from '../timing';

export const isFresh = (cue: Cue) => Date.now() - cue.at < T.staleCueMs;

/** Passes on only cues that arrive while the TV is open, so a refresh never replays the last one. */
export function useLiveCue(cue: Cue): Cue | null {
  const seen = useRef<{ id: number; live: boolean }>({ id: cue.id, live: false });
  if (seen.current.id !== cue.id) seen.current = { id: cue.id, live: isFresh(cue) };
  return seen.current.live ? cue : null;
}

export function useTimeLeft(timer: Timer): number {
  const [, redraw] = useState(0);
  const running = timer.startedAt !== null;
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => redraw((n) => n + 1), 80);
    return () => window.clearInterval(id);
  }, [running, timer.startedAt]);
  return running ? Math.max(0, timer.remaining - (Date.now() - timer.startedAt!)) : timer.remaining;
}

/** Counts up (or down) to a value, like a score reel. */
export function CountUp({ value, delay = 0, duration = 0.9 }: { value: number; delay?: number; duration?: number }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    if (start === value) return;
    let frame = 0;
    const t0 = performance.now() + delay * 1000;
    const step = (t: number) => {
      const k = Math.min(1, Math.max(0, (t - t0) / (duration * 1000)));
      const now = Math.round(start + (value - start) * (1 - (1 - k) ** 3));
      from.current = now;
      setShown(now);
      if (k < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value, delay, duration]);
  return <>{shown}</>;
}

interface FitProps {
  children: string;
  max: number;
  min?: number;
  className?: string;
  style?: CSSProperties;
  /** Lines the text may wrap onto. */
  lines?: number;
}

/** Text at the largest size that fits its box. The box itself must have a fixed width and height. */
export function Fit({ children, max, min = 18, className = '', style, lines = 1 }: FitProps) {
  const box = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const fit = () => {
      const b = box.current;
      const t = text.current;
      if (!b || !t) return;
      let lo = min;
      let hi = max;
      const fits = (size: number) => {
        t.style.fontSize = `${size}px`;
        return t.scrollWidth <= b.clientWidth + 1 && t.offsetHeight <= b.clientHeight + size * 0.25;
      };
      if (fits(hi)) return;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (fits(mid)) lo = mid;
        else hi = mid;
      }
      fits(lo);
    };
    fit();
    let live = true;
    void document.fonts.ready.then(() => live && fit());
    return () => { live = false; };
  }, [children, max, min, lines]);
  return (
    <div ref={box} className={`fit ${className}`} style={style}>
      <span ref={text} style={{ whiteSpace: lines > 1 ? 'normal' : 'nowrap', fontSize: max }}>{children}</span>
    </div>
  );
}
