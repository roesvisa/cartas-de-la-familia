import { memo, type CSSProperties } from 'react';
import s from './NewSpecialSparkles.module.css';
import { MOBILE_SPARKS } from './mobileSpecialReveal';

const GOLD_PALETTE = ['#FFFDF4', '#FFF3B8', '#FFE180', '#F8CB65', '#EBA937'];
const GOLDEN_ANGLE = 2.399963229728653;

function hash(n: number): number {
  let x = (n | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

type SparkParticle = {
  bx: number;
  by: number;
  drift: number;
  fall: number;
  size: number;
  delay: number;
  dur: number;
  spin: number;
  tint: string;
};

// 32 * 5 = 160 golden star sparkles exploding far out in 360° around the card
const STAR_SPARKS: SparkParticle[] = Array.from({ length: 160 }, (_, i) => {
  const angle = i * GOLDEN_ANGLE + (hash(i * 11 + 3) - 0.5) * 0.28;
  // Stratified far radial explosion: 240px .. 680px away from card center
  const tRadius = hash(i * 17 + 7);
  const radius = 240 + Math.pow(tRadius, 0.78) * 440;
  const bx = Math.round(Math.cos(angle) * radius);
  const by = Math.round(Math.sin(angle) * radius * 0.96 - 48);
  const outward = bx >= 0 ? 1 : -1;
  const drift = Math.round(Math.cos(angle) * (32 + hash(i * 23 + 11) * 58));
  const fall = Math.round(165 + hash(i * 29 + 13) * 145);
  const size = Math.round(9 + hash(i * 31 + 17) * 13);
  const wave = i % 3;
  const delay = Math.round(wave * 95 + hash(i * 37 + 19) * 140);
  const dur = Math.round(2620 + hash(i * 41 + 23) * 560);
  const spin = Math.round(outward * (50 + hash(i * 47 + 31) * 95));
  const tint = GOLD_PALETTE[i % GOLD_PALETTE.length];
  return { bx, by, drift, fall, size, delay, dur, spin, tint };
});

// 26 * 5 = 130 glowing golden embers exploding far out and cascading down
const EMBER_SPARKS = Array.from({ length: 130 }, (_, i) => {
  const angle = (i + 0.5) * GOLDEN_ANGLE + (hash(i * 53 + 5) - 0.5) * 0.32;
  const tRadius = hash(i * 59 + 9);
  const radius = 230 + Math.pow(tRadius, 0.75) * 460;
  const bx = Math.round(Math.cos(angle) * radius);
  const by = Math.round(Math.sin(angle) * radius * 0.96 - 44);
  const drift = Math.round(Math.cos(angle) * (28 + hash(i * 61 + 15) * 64));
  const fall = Math.round(185 + hash(i * 67 + 21) * 155);
  const size = Math.round(8 + hash(i * 71 + 27) * 8);
  const wave = i % 3;
  const delay = Math.round(wave * 105 + hash(i * 73 + 33) * 155);
  const dur = Math.round(2580 + hash(i * 79 + 37) * 600);
  const tint = GOLD_PALETTE[(i + 2) % GOLD_PALETTE.length];
  return { bx, by, drift, fall, size, delay, dur, tint };
});

export const NewSpecialSparkles = memo(function NewSpecialSparkles({ mobile = false }: { mobile?: boolean }) {
  if (mobile) return (
    <span className={s.mobileField} data-special-sparkles="true" data-mobile-celebration aria-hidden="true">
      {MOBILE_SPARKS.map((p, i) => <span key={i} className={s.mobileSpark} data-mobile-spark style={{
        '--size': `${p.size}px`, '--tint': p.tint, '--delay': `${p.delay}ms`,
        '--dur': `${p.duration}ms`, '--spin': `${p.spin}deg`,
      } as CSSProperties} />)}
    </span>
  );
  return (
    <span className={s.field} data-special-sparkles="true" aria-hidden="true">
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
            '--spin': `${p.spin}deg`,
            '--tint': p.tint,
          } as CSSProperties}
        >
          <svg viewBox="0 0 24 24" focusable="false" aria-hidden="true">
            <path
              fill="currentColor"
              d="M12 0.8Q13.1 10.9 23.2 12Q13.1 13.1 12 23.2Q10.9 13.1 0.8 12Q10.9 10.9 12 0.8Z"
            />
            <circle cx="12" cy="12" r="2.2" fill="#FFFDF8" />
          </svg>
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
});
