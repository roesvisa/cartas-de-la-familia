import type { CSSProperties } from 'react';
import s from './NewSpecialSparkles.module.css';

const TINTS = ['#FFE89A', '#FFF7D6', '#F8CB65', '#E7B8FF', '#9BEAF4', '#FFB8EC'];

const PARTICLES = Array.from({ length: 34 }, (_, i) => {
  const gx = (i * 37 + 13) % 84 + 8;
  const gy = (i * 29 + 7) % 54 + 6;
  const size = 9 + ((i * 7) % 12);
  const drift = ((i % 2 === 0 ? 1 : -1) * (10 + ((i * 11) % 24)));
  const fall = 125 + ((i * 19) % 115);
  const delay = ((i * 43) % 620);
  const dur = 1850 + ((i * 137) % 1150);
  const twinkle = 520 + ((i * 83) % 360);
  const spin = (i % 2 === 0 ? 1 : -1) * (35 + ((i * 23) % 65));
  const tint = TINTS[i % TINTS.length];
  return { gx, gy, size, drift, fall, delay, dur, twinkle, spin, tint };
});

export function NewSpecialSparkles() {
  return (
    <span className={s.field} data-special-sparkles="true" aria-hidden="true">
      {PARTICLES.map((p, i) => (
        <span
          key={i}
          className={s.sparkle}
          style={{
            '--x': `${p.gx}%`,
            '--y': `${p.gy}%`,
            '--size': `${p.size}px`,
            '--drift': `${p.drift}px`,
            '--fall': `${p.fall}px`,
            '--delay': `${p.delay}ms`,
            '--dur': `${p.dur}ms`,
            '--twinkle': `${p.twinkle}ms`,
            '--spin': `${p.spin}deg`,
            '--tint': p.tint,
          } as CSSProperties}
        >
          <svg viewBox="0 0 24 24" focusable="false" aria-hidden="true">
            <path
              fill="currentColor"
              d="M12 1Q13.2 10.8 23 12Q13.2 13.2 12 23Q10.8 13.2 1 12Q10.8 10.8 12 1Z"
            />
          </svg>
        </span>
      ))}
    </span>
  );
}
