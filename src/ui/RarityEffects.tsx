import { memo, useLayoutEffect, useRef, useState } from 'react';
import { visualRarity } from './cardVisualConfig';
import { specialStarLayout, specialStarAppearance, type SpecialStar } from './specialStars';
import s from './PhysicalCard.module.css';

type ResizeCallback = (width: number, height: number) => void;
const resizeListeners = new WeakMap<Element, Set<ResizeCallback>>();
let sharedObserver: ResizeObserver | null = null;
let sharedObserverCtor: typeof ResizeObserver | undefined;

function observeSurface(surface: Element, callback: ResizeCallback) {
  if (typeof ResizeObserver === 'undefined') return () => {};
  // Recreate if test environment stubs a new ResizeObserver constructor
  if (!sharedObserver || sharedObserverCtor !== ResizeObserver) {
    sharedObserverCtor = ResizeObserver;
    sharedObserver = new ResizeObserver(entries => {
      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        const callbacks = resizeListeners.get(entry.target);
        if (!callbacks) continue;
        const { width, height } = entry.contentRect;
        callbacks.forEach(fn => fn(width, height));
      }
    });
  }
  const observer = sharedObserver;
  let set = resizeListeners.get(surface);
  if (!set) {
    set = new Set([callback]);
    resizeListeners.set(surface, set);
    observer.observe(surface);
  } else {
    set.add(callback);
  }
  return () => {
    const current = resizeListeners.get(surface);
    if (!current) return;
    current.delete(callback);
    if (current.size === 0) {
      resizeListeners.delete(surface);
      observer.unobserve?.(surface);
    }
  };
}

function SpecialStarField({ borderHint }: { borderHint?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [stars, setStars] = useState<SpecialStar[]>([]);
  useLayoutEffect(() => {
    const field = ref.current, surface = field?.parentElement;
    if (!surface) return;
    let lastSize = '';
    let resolvedBorder = borderHint;
    const measure = (width: number, height: number) => {
      const w = Math.round(width), h = Math.round(height);
      const border = resolvedBorder ?? (resolvedBorder = parseFloat(getComputedStyle(surface).getPropertyValue('--border')) || 2);
      const size = `${w}:${h}:${border}`;
      if (size === lastSize) return;
      lastSize = size;
      setStars(specialStarLayout(w, h, border));
    };
    measure(surface.clientWidth, surface.clientHeight);
    return observeSurface(surface, measure);
  }, [borderHint]);
  return <span ref={ref} className={s.starField}>
    {[0,1,2].map(depth => <span key={depth} className={s.starDepth} data-star-depth={depth}>
      {stars.map((star,index) => {
        if (star.depth !== depth) return null;
        const look = specialStarAppearance(star.phase, 0, 0);
        return <span key={index} className={s.specialStar} data-star-phase={star.phase} style={{
          left:star.x, top:star.y, width:star.size, height:star.size,
          backgroundColor:look.color, opacity:look.opacity, transform:'translate(-50%, -50%) scale(1)',
        }}/>;
      })}
    </span>)}
  </span>;
}

export const RarityEffects = memo(function RarityEffects({
  category,
  borderHint,
  activeStars = true,
}: {
  category: string;
  borderHint?: number;
  activeStars?: boolean;
}) {
  const rarity = visualRarity(category);
  if (rarity === 'common') return null;
  return <span className={s.effects} data-rarity={rarity} aria-hidden="true">
    {rarity === 'special'
      ? (activeStars ? <SpecialStarField borderHint={borderHint}/> : null)
      : <span className={s.starField}><span className={s.starsBack}/><span className={s.foil}/><span className={s.reflection}/></span>}
    <span className={s.frame}/>
  </span>;
});
