import { visualRarity } from './cardVisualConfig';

export const MOBILE_SPECIAL_QUERY = '(max-width: 600px) and (pointer: coarse)';
export type CardBounds = { left: number; top: number; width: number; height: number };
export type MobileRevealEntry = { bounds: CardBounds; angle: number; direction: number };

export function isMobileSpecialReveal(category: string) {
  return visualRarity(category) === 'special' && Boolean(window.matchMedia?.(MOBILE_SPECIAL_QUERY).matches);
}

// Bounded, deterministic particles. 36 follow the card perimeter; 20 fill the
// space above/below it. No random generation or geometry reads during gestures.
export const MOBILE_SPARK_COUNT = 56;
const palette = ['#FFFDF4', '#F8CB65', '#F1E6FF', '#FFE180'];
export const MOBILE_SPARKS = Array.from({ length: MOBILE_SPARK_COUNT }, (_, i) => ({
  size: 12 + (i * 7 % 16),
  tint: palette[i % palette.length],
  delay: (i % 4) * 38,
  duration: 2000 + (i % 5) * 130,
  spin: i % 2 ? 42 : -42,
}));
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export function mobileSparkLayout(width: number, height: number, card: CardBounds) {
  const cx = card.left + card.width / 2, cy = card.top + card.height / 2;
  return MOBILE_SPARKS.map((p, i) => {
    const pad = p.size * .7 + 4;
    const bound = (x: number, y: number) => ({ x: clamp(x, pad, width - pad), y: clamp(y, pad, height - pad) });
    const side = i % 4, t = ((Math.floor(i / 4) + .5) / 9);
    let x: number, y: number;
    if (i < 36) {
      const gap = 10 + (i % 3) * 7;
      x = side === 0 ? card.left - gap : side === 1 ? card.left + card.width + gap : card.left + t * card.width;
      y = side === 2 ? card.top - gap : side === 3 ? card.top + card.height + gap : card.top + t * card.height;
    } else {
      const j = i - 36, row = Math.floor(j / 10), col = j % 10;
      x = width * ((col + .5) / 10);
      const depth = .25 + (col % 3) * .22;
      y = row === 0 ? card.top * depth : card.top + card.height + (height - card.top - card.height) * (1 - depth);
    }
    const target = bound(x, y);
    return {
      start: bound(cx + (target.x - cx) * .78, cy + (target.y - cy) * .78),
      target,
      end: bound(target.x + (target.x < cx ? -9 : 9), target.y + 30),
    };
  });
}

/** One measurement at reveal time. Celebration is outside the 3D scene. */
export function prepareMobileSparkles(field: HTMLElement, width: number, height: number, card: CardBounds) {
  const positions = mobileSparkLayout(width, height, card);
  field.querySelectorAll<HTMLElement>('[data-mobile-spark]').forEach((el, i) => {
    const p = positions[i];
    for (const [name, point] of Object.entries(p)) {
      el.style.setProperty(`--${name}-x`, `${point.x}px`);
      el.style.setProperty(`--${name}-y`, `${point.y}px`);
    }
  });
  field.dataset.ready = 'true';
}
