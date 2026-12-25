import { useEffect, useRef } from 'react';
import { H, W } from './Stage';

const COLORS = ['#ffc247', '#ff8a1f', '#ffdf94', '#4f9bff', '#ff3d8b', '#ffffff'];

/** Foil confetti and marigold petals: two cannon bursts, then a steady fall. */
export function Confetti() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const g = ref.current!.getContext('2d')!;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const make = (burst: boolean, i: number) => {
      const side = i % 2 ? 1 : -1;
      return {
        x: burst ? (side < 0 ? -20 : W + 20) : Math.random() * W,
        y: burst ? H * 0.8 : -40 - Math.random() * H,
        vx: burst ? -side * (500 + Math.random() * 1300) : (Math.random() - 0.5) * 90,
        vy: burst ? -(700 + Math.random() * 1100) : 170 + Math.random() * 190,
        size: 12 + Math.random() * 16,
        petal: Math.random() < 0.4,
        color: COLORS[Math.floor(Math.random() * COLORS.length)],
        spin: Math.random() * 6,
        rate: 2 + Math.random() * 6,
        burst,
      };
    };
    const bits = [...Array.from({ length: 170 }, (_, i) => make(true, i)), ...Array.from({ length: 130 }, (_, i) => make(false, i))];
    let last = performance.now();
    let frame = 0;
    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      g.clearRect(0, 0, W, H);
      bits.forEach((p, i) => {
        if (p.burst) {
          p.vx *= 1 - 1.1 * dt;
          p.vy = Math.min(300, p.vy + 900 * dt);
        }
        p.x += (p.vx + Math.sin(now / 600 + p.spin) * 40) * dt;
        p.y += p.vy * dt;
        p.spin += p.rate * dt;
        if (p.y > H + 40) bits[i] = { ...make(false, i), y: -40 };
        g.save();
        g.translate(p.x, p.y);
        g.rotate(p.spin * 0.6);
        g.scale(1, Math.cos(p.spin * 1.7));
        g.fillStyle = p.petal ? '#ff9a1f' : p.color;
        if (p.petal) {
          g.beginPath();
          g.ellipse(0, 0, p.size * 0.75, p.size * 0.42, 0, 0, 7);
          g.fill();
        } else g.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        g.restore();
      });
      if (!still) frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, []);
  return <canvas ref={ref} width={W} height={H} className="confetti" />;
}
