import type { CSSProperties } from 'react';
import s from './NewSpecialSparkles.module.css';

const GOLD_PALETTE = ['#FFFDF2', '#FFF2B2', '#FFE07D', '#F8CB65', '#EBA937'];

type SparkParticle = {
  bx: number;
  by: number;
  drift: number;
  fall: number;
  size: number;
  delay: number;
  dur: number;
  twinkle: number;
  spin: number;
  tint: string;
};

const STAR_SPARKS: SparkParticle[] = Array.from({ length: 32 }, (_, i) => {
  const wave2 = i >= 20;
  let bx: number;
  let by: number;
  if (i % 3 !== 2) {
    // Upper crown fan emerging above the top and upper corners of the card
    const slot = Math.floor((i * 2) / 3);
    const t = (slot / 21) * 2 - 1; // -1 .. +1
    bx = Math.round(t * 152 + ((i % 2 === 0 ? 1 : -1) * ((i * 7) % 14)));
    by = -(220 + ((i * 19) % 76)) + Math.round(Math.abs(t) * 18);
  } else {
    // Left and right side firework plumes emerging past the card edges
    const side = i % 2 === 0 ? 1 : -1;
    bx = side * (164 + ((i * 11) % 28));
    by = -182 + ((i * 29) % 220);
  }
  const outward = bx >= 0 ? 1 : -1;
  const drift = outward * (10 + ((i * 13) % 22));
  const fall = 145 + ((i * 17) % 95);
  const size = 10 + ((i * 7) % 10);
  const delay = wave2 ? 170 + ((i * 23) % 170) : (i * 19) % 110;
  const dur = (wave2 ? 2680 : 2840) + ((i * 37) % 260);
  const twinkle = 460 + ((i * 41) % 280);
  const spin = outward * (45 + ((i * 29) % 75));
  const tint = GOLD_PALETTE[i % GOLD_PALETTE.length];
  return { bx, by, drift, fall, size, delay, dur, twinkle, spin, tint };
});

const EMBER_SPARKS = Array.from({ length: 26 }, (_, i) => {
  let bx: number;
  let by: number;
  if (i < 14) {
    const t = (i / 13) * 2 - 1;
    bx = Math.round(t * 166 + ((i % 2 === 0 ? -1 : 1) * ((i * 9) % 12)));
    by = -(216 + ((i * 23) % 84));
  } else {
    const side = i % 2 === 0 ? 1 : -1;
    bx = side * (162 + ((i * 13) % 30));
    by = -165 + (((i - 14) * 31) % 235);
  }
  const outward = bx >= 0 ? 1 : -1;
  const drift = outward * (8 + ((i * 11) % 20));
  const fall = 175 + ((i * 19) % 95);
  const size = 4 + ((i * 5) % 4);
  const delay = 35 + ((i * 31) % 310);
  const dur = 2720 + ((i * 43) % 320);
  const tint = GOLD_PALETTE[(i + 1) % GOLD_PALETTE.length];
  return { bx, by, drift, fall, size, delay, dur, tint };
});

export function NewSpecialSparkles() {
  return (
    <span className={s.field} data-special-sparkles="true" aria-hidden="true">
      <span className={s.backdropFlash} />
      <span className={s.shockRing} />
      {STAR_SPARKS.map((p, i) => (
        <span
          key={`star-${i}`}
          className={s.sparkle}
          style={{
            '--bx': `${p.bx}px`,
            '--by': `${p.by}px`,
            '--drift': `${p.drift}px`,
            '--fall': `${p.fall}px`,
            '--size': `${p.size}px`,
            '--delay': `${p.delay}ms`,
            '--dur': `${p.dur}ms`,
            '--twinkle': `${p.twinkle}ms`,
            '--spin': `${p.spin}deg`,
            '--tint': p.tint,
          } as CSSProperties}
        >
          <span className={s.sparkInner}>
            <svg viewBox="0 0 24 24" focusable="false" aria-hidden="true">
              <path
                fill="currentColor"
                d="M12 0.8Q13.1 10.9 23.2 12Q13.1 13.1 12 23.2Q10.9 13.1 0.8 12Q10.9 10.9 12 0.8Z"
              />
              <circle cx="12" cy="12" r="2.1" fill="#FFFDF8" />
            </svg>
          </span>
        </span>
      ))}
      {EMBER_SPARKS.map((e, i) => (
        <span
          key={`ember-${i}`}
          className={s.ember}
          style={{
            '--bx': `${e.bx}px`,
            '--by': `${e.by}px`,
            '--drift': `${e.drift}px`,
            '--fall': `${e.fall}px`,
            '--size': `${e.size}px`,
            '--delay': `${e.delay}ms`,
            '--dur': `${e.dur}ms`,
            '--tint': e.tint,
          } as CSSProperties}
        />
      ))}
    </span>
  );
}
