import { useId, type CSSProperties, type ReactNode } from 'react';
import type { TeamId, Timer } from '../game/types';
import { archPath } from './arch';
import { Fit, useTimeLeft } from './hooks';

export const teamClass = (t: TeamId | null | undefined) => (t === 0 ? 'team-a' : t === 1 ? 'team-b' : '');
export const at = (delay: number, extra: CSSProperties = {}): CSSProperties => ({ animationDelay: `${delay}s`, ...extra });

export const MULTIPLIER_WORD: Record<number, string> = { 1: 'Single points', 2: 'Double points', 3: 'Triple points' };
export const multiplierLabel = (m: number) => MULTIPLIER_WORD[m] ?? `${m}× points`;

/** A cusped arch panel with a lit, bulb-studded frame. */
export function ArchPanel({ width, height, lobes = 4, className = '', children }: { width: number; height: number; lobes?: number; className?: string; children: ReactNode }) {
  const pad = 26;
  const d = archPath(width / 2, height - pad, width - pad * 2, height - pad * 2, lobes, true);
  const id = useId();
  return (
    <div className={`arch-panel ${className}`} style={{ width, height }}>
      <svg viewBox={`0 0 ${width} ${height}`} aria-hidden>
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--panel-top, #1c50c9)" />
            <stop offset="0.55" stopColor="#0a1c56" />
            <stop offset="1" stopColor="#050d2c" />
          </linearGradient>
        </defs>
        <path d={d} fill={`url(#${id})`} stroke="var(--rim, #ffc247)" strokeWidth={26} strokeOpacity={0.16} strokeLinejoin="round" />
        <path d={d} fill="none" stroke="#7a4a07" strokeWidth={13} strokeLinejoin="round" />
        <path d={d} fill="none" stroke="var(--rim, #ffc247)" strokeWidth={8} strokeLinejoin="round" />
        <path d={d} fill="none" stroke="#fffbe8" strokeWidth={9} strokeLinecap="round" strokeDasharray="0 27" className="bulbs" />
      </svg>
      <div className="arch-body">{children}</div>
    </div>
  );
}

export function TitleLockup({ title, tagline, animate = false }: { title: string; tagline?: string; animate?: boolean }) {
  return (
    <div className={animate ? 'lockup animate' : 'lockup'}>
      <Fit className="lockup-title" max={210} min={70} lines={2} style={{ width: 1640, height: 440 }}>{title}</Fit>
      {tagline && <Fit className="lockup-tag" max={64} style={{ width: 1400, height: 80 }}>{tagline}</Fit>}
    </div>
  );
}

export function Clock({ timer, size = 150, always = false }: { timer: Timer; size?: number; always?: boolean }) {
  const left = useTimeLeft(timer);
  const idle = timer.startedAt === null && left === timer.duration;
  if (idle && !always) return null;
  const share = timer.duration ? left / timer.duration : 0;
  const urgent = left <= 5000 && !idle;
  const r = 44;
  const around = 2 * Math.PI * r;
  return (
    <div className={`clock ${urgent ? 'urgent' : ''} ${timer.startedAt === null && !idle ? 'held' : ''}`} style={{ width: size, height: size }} role="timer">
      <svg viewBox="0 0 100 100" aria-hidden>
        <circle cx="50" cy="50" r="48" fill="#040a20" />
        <circle cx="50" cy="50" r={r} className="clock-track" />
        <circle cx="50" cy="50" r={r} className="clock-arc" strokeDasharray={around} strokeDashoffset={around * (1 - share)} transform="rotate(-90 50 50)" />
      </svg>
      <span style={{ fontSize: size * 0.52 }}>{Math.ceil(left / 1000)}</span>
    </div>
  );
}

export function StrikeMark({ lit }: { lit: boolean }) {
  return (
    <svg viewBox="0 0 100 100" className={lit ? 'strike-mark lit' : 'strike-mark'} aria-label={lit ? 'Strike' : 'No strike'}>
      <rect x="4" y="4" width="92" height="92" rx="14" />
      <path d="M27 27 73 73M73 27 27 73" />
    </svg>
  );
}
