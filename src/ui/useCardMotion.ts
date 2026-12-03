import { paintSpecialStars } from './specialStars';
import { useEffect, useRef, useState, type PointerEvent, type KeyboardEvent } from 'react';
import { cardMotion, cardFinish, gestureAngles, starFinish, starColor, starDepthModifiers } from './cardVisualConfig';
// Only the active card schedules frames. React updates only when its face changes.
export function useCardMotion({ allowScroll = true, allowFlip = true } = {}) {
  const ref = useRef<HTMLButtonElement>(null);
  const base = useRef(0), busy = useRef(false), moved = useRef(false);
  const gesture = useRef<{id:number;x:number;y:number;width:number} | null>(null);
  const raf = useRef(0), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [rear, setRear] = useState(false);
  const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  function paint(y: number, x = 0, active = false, skipStars = false) {
    const el = ref.current; if (!el) return;
    el.style.setProperty('--turn', `${reduced() ? base.current : y}deg`);
    el.style.setProperty('--tilt', `${reduced() ? 0 : x}deg`);
    const offset = y - base.current;
    const isReduced = reduced();
    const shiftX = isReduced ? 0 : Math.sin(offset * Math.PI / 180) * cardFinish.reflectionTravel;
    const shiftY = isReduced ? 0 : x * 4;
    const mods = starDepthModifiers(isReduced ? 0 : offset, isReduced ? 0 : x);
    if (!skipStars && el.dataset.frame === 'special') paintSpecialStars(el, isReduced ? 0 : offset, isReduced ? 0 : x);
    el.style.setProperty('--light-x', `${50 + shiftX}%`);
    el.style.setProperty('--light-y', `${50 + shiftY}%`);
    el.style.setProperty('--rim-angle', `${offset * 4 + x * 12}deg`);
    el.style.setProperty('--star-shift-x', `${shiftX.toFixed(2)}%`);
    el.style.setProperty('--star-shift-y', `${shiftY.toFixed(2)}%`);
    el.style.setProperty('--star-mod-back', `${mods.back}`);
    el.style.setProperty('--star-mod-mid', `${mods.mid}`);
    el.style.setProperty('--star-mod-front', `${mods.front}`);
    el.style.setProperty('--star-bright-back', `${mods.brightBack}`);
    el.style.setProperty('--star-bright-mid', `${mods.brightMid}`);
    el.style.setProperty('--star-bright-front', `${mods.brightFront}`);
    el.style.setProperty('--star-strength', `${active ? starFinish.active : starFinish.rest}`);
    el.style.setProperty('--star-color', starColor(isReduced ? 0 : y, isReduced ? 0 : x));
    el.style.setProperty('--foil-strength', `${active ? cardFinish.foilActive : cardFinish.foilRest}`);
  }
  function settle() {
    cancelAnimationFrame(raf.current); gesture.current = null;
    if (!busy.current) { ref.current?.setAttribute('data-motion','return'); paint(base.current); }
  }
  function flip(direction: number) {
    if (busy.current) return;
    cancelAnimationFrame(raf.current); gesture.current = null; busy.current = true; moved.current = true;
    base.current += direction * 180;
    setRear(Math.abs(base.current / 180) % 2 === 1);
    ref.current?.setAttribute('data-motion','flip'); paint(base.current, 0, false, true);
    timer.current = setTimeout(() => {
      busy.current = false;
      const el = ref.current;
      if (el) {
        el.setAttribute('data-motion','idle');
        if (el.dataset.frame === 'special') paintSpecialStars(el, 0, 0);
      }
    }, reduced() ? 0 : cardMotion.flipMs);
  }
  useEffect(() => {
    const reset = () => settle();
    window.addEventListener('blur', reset); document.addEventListener('visibilitychange', reset);
    return () => { cancelAnimationFrame(raf.current); clearTimeout(timer.current); window.removeEventListener('blur',reset); document.removeEventListener('visibilitychange',reset); };
  }, []);
  return { ref, rear, moved, handlers: {
    onPointerDown(e: PointerEvent<HTMLButtonElement>) {
      if (busy.current || gesture.current || !e.isPrimary || e.button !== 0) return;
      moved.current = false;
      paint(base.current, 0, true);
      gesture.current = {id:e.pointerId,x:e.clientX,y:e.clientY,width:e.currentTarget.getBoundingClientRect().width};
      if (!allowScroll) e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove(e: PointerEvent<HTMLButtonElement>) {
      const g = gesture.current; if (!g || g.id !== e.pointerId || busy.current) return;
      const dx=e.clientX-g.x, dy=e.clientY-g.y;
      if (Math.hypot(dx,dy)<3) return;
      moved.current=true;
      // Leave vertical scrolling to the browser; capture only a horizontal gesture.
      if (allowScroll && Math.abs(dy)>Math.abs(dx) && e.currentTarget.dataset.motion !== 'drag') { settle(); return; }
      if (!e.currentTarget.hasPointerCapture?.(e.pointerId)) e.currentTarget.setPointerCapture(e.pointerId);
      const angles=gestureAngles(dx,dy,g.width);
      if (allowFlip && Math.abs(angles.y)>=cardMotion.threshold) { flip(Math.sign(angles.y)); return; }
      const turnY = allowFlip ? angles.y : Math.tanh(angles.y / cardMotion.maxTurnNoFlip) * cardMotion.maxTurnNoFlip;
      e.currentTarget.dataset.motion='drag'; cancelAnimationFrame(raf.current);
      raf.current=requestAnimationFrame(()=>paint(base.current+turnY,angles.x,true));
    },
    onPointerUp(e: PointerEvent<HTMLButtonElement>) {
      if (gesture.current?.id === e.pointerId) settle();
    },
    onPointerCancel(e: PointerEvent<HTMLButtonElement>) {
      if (gesture.current?.id === e.pointerId) settle();
    },
    onLostPointerCapture(e: PointerEvent<HTMLButtonElement>) {
      // Touch implicitly captures descendants. Transferring that capture bubbles
      // a lost event from the old target; it is not the end of our gesture.
      if (e.target !== e.currentTarget || gesture.current?.id !== e.pointerId) return;
      if (!e.currentTarget.hasPointerCapture?.(e.pointerId)) settle();
    },
    onKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
      if (allowFlip && ['ArrowLeft','ArrowRight',' '].includes(e.key)) { e.preventDefault(); if (!e.repeat) flip(e.key==='ArrowLeft'?-1:1); }
      if (e.key==='Escape') settle();
    },
    onBlur: settle,
  }};
}
