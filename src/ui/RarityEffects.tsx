import { useLayoutEffect, useRef, useState } from 'react';
import { visualRarity } from './cardVisualConfig';
import { specialStarLayout, specialStarAppearance, type SpecialStar } from './specialStars';
import s from './PhysicalCard.module.css';
function SpecialStarField() {
  const ref = useRef<HTMLSpanElement>(null);
  const [stars, setStars] = useState<SpecialStar[]>([]);
  useLayoutEffect(() => {
    const field = ref.current, surface = field?.parentElement;
    if (!surface) return;
    let lastSize = '';
    const measure = (width: number, height: number) => {
      const border = parseFloat(getComputedStyle(surface).getPropertyValue('--border')) || 2;
      const size = `${width}:${height}:${border}`;
      if (size === lastSize) return;
      lastSize = size;
      setStars(specialStarLayout(width, height, border));
    };
    measure(surface.clientWidth, surface.clientHeight);
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(entries => {
      const { width, height } = entries[0].contentRect;
      measure(width, height);
    });
    observer.observe(surface);
    return () => observer.disconnect();
  }, []);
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
export function RarityEffects({ category }: { category: string }) {
  const rarity = visualRarity(category);
  if (rarity === 'common') return null;
  return <span className={s.effects} data-rarity={rarity} aria-hidden="true">
    {rarity === 'special' ? <SpecialStarField/> : <span className={s.starField}><span className={s.starsBack}/><span className={s.foil}/><span className={s.reflection}/></span>}
    <span className={s.frame}/>
  </span>;
}
