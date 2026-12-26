import { paintSpecialStars } from './specialStars';
import { useEffect, useRef, useState, type PointerEvent, type KeyboardEvent } from 'react';
import { cardMotion, cardFinish, gestureAngles, starFinish, starColor, starDepthModifiers } from './cardVisualConfig';

// Only the active card schedules frames (coalesced once per vsync). React updates only when its face changes.
export function useCardMotion({ allowScroll = true, allowFlip = true, mobileReveal = false, freeRotation = false } = {}) {
  const ref = useRef<HTMLButtonElement>(null);
  const heldTilt = useRef(0);
  const base = useRef(0), busy = useRef(false), moved = useRef(false);
  const gesture = useRef<{id:number;x:number;y:number;width:number} | null>(null);
  const raf = useRef(0), rafPending = useRef(false);
  const pending = useRef<{y:number;x:number}>({ y: 0, x: 0 });
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const appliedEl = useRef<HTMLButtonElement | null>(null);
  const applied = useRef<Record<string, string>>({});
  const [rear, setRear] = useState(false);
  const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  function setVar(el: HTMLButtonElement, name: string, value: string) {
    if (appliedEl.current !== el) {
      appliedEl.current = el;
      applied.current = {};
    }
    if (applied.current[name] === value) return;
    applied.current[name] = value;
    el.style.setProperty(name, value);
  }

  function setMotionState(el: HTMLButtonElement | null, state: string) {
    if (el && el.dataset.motion !== state) el.dataset.motion = state;
  }

  function cancelFrame() {
    if (rafPending.current) {
      cancelAnimationFrame(raf.current);
      rafPending.current = false;
    }
  }

  function paint(y: number, x = 0, active = false, skipStars = false) {
    const el = ref.current; if (!el) return;
    const isReduced = reduced();
    setVar(el, '--turn', `${isReduced && !freeRotation ? base.current : y}deg`);
    setVar(el, '--tilt', `${isReduced ? 0 : x}deg`);
    const offset = freeRotation ? y : y - base.current;
    const effOffset = isReduced ? 0 : offset;
    const effTilt = isReduced ? 0 : x;
    const shiftX = isReduced ? 0 : Math.sin(offset * Math.PI / 180) * cardFinish.reflectionTravel;
    const shiftY = isReduced ? 0 : x * 4;
    const rarity = el.dataset.frame;
    if (!skipStars && rarity === 'special') paintSpecialStars(el, effOffset, effTilt);
    setVar(el, '--light-x', `${50 + shiftX}%`);
    setVar(el, '--light-y', `${50 + shiftY}%`);
    setVar(el, '--rim-angle', `${offset * 4 + x * 12}deg`);
    setVar(el, '--foil-strength', `${active ? cardFinish.foilActive : cardFinish.foilRest}`);
    if (rarity === 'special') {
      const mods = starDepthModifiers(effOffset, effTilt);
      setVar(el, '--star-shift-x', `${shiftX.toFixed(2)}%`);
      setVar(el, '--star-shift-y', `${shiftY.toFixed(2)}%`);
      setVar(el, '--star-mod-back', `${mods.back}`);
      setVar(el, '--star-mod-mid', `${mods.mid}`);
      setVar(el, '--star-mod-front', `${mods.front}`);
      setVar(el, '--star-bright-back', `${mods.brightBack}`);
      setVar(el, '--star-bright-mid', `${mods.brightMid}`);
      setVar(el, '--star-bright-front', `${mods.brightFront}`);
      setVar(el, '--star-strength', `${active ? starFinish.active : starFinish.rest}`);
      setVar(el, '--star-color', starColor(isReduced ? 0 : y, effTilt));
    }
  }

  function settle() {
    cancelFrame();
    if (freeRotation && gesture.current) {
      base.current = pending.current.y;
      heldTilt.current = pending.current.x;
    }
    gesture.current = null;
    if (freeRotation) {
      setMotionState(ref.current, 'idle');
      paint(base.current, heldTilt.current);
      return;
    }
    if (!busy.current) { setMotionState(ref.current, 'return'); paint(base.current); }
  }

  function flip(direction: number) {
    if (busy.current) return;
    cancelFrame(); gesture.current = null; busy.current = true; moved.current = true;
    base.current += direction * 180;
    setRear(Math.abs(base.current / 180) % 2 === 1);
    setMotionState(ref.current, 'flip'); paint(base.current, 0, false, true);
    timer.current = setTimeout(() => {
      busy.current = false;
      const el = ref.current;
      if (el) {
        setMotionState(el, 'idle');
        if (el.dataset.frame === 'special') paintSpecialStars(el, 0, 0);
      }
    }, reduced() ? 0 : cardMotion.flipMs);
  }

  useEffect(() => {
    const reset = () => settle();
    window.addEventListener('blur', reset); document.addEventListener('visibilitychange', reset);
    return () => { cancelFrame(); clearTimeout(timer.current); window.removeEventListener('blur',reset); document.removeEventListener('visibilitychange',reset); };
  }, []);

  return { ref, rear, moved, handlers: {
    onPointerDown(e: PointerEvent<HTMLButtonElement>) {
      if (busy.current || gesture.current || !e.isPrimary || e.button !== 0) return;
      moved.current = false;
      // Use the final width even if the user touches during the entrance zoom.
      const width = (mobileReveal && e.currentTarget.offsetWidth) || e.currentTarget.getBoundingClientRect().width;
      gesture.current = {id:e.pointerId,x:e.clientX,y:e.clientY,width};
      pending.current = { y: base.current, x: freeRotation ? heldTilt.current : 0 };
      paint(base.current, pending.current.x, true);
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
      if (!freeRotation && allowFlip && Math.abs(angles.y)>=cardMotion.threshold) { flip(Math.sign(angles.y)); return; }
      const turnY = freeRotation ? dx / Math.max(1, g.width) * 360 : allowFlip ? angles.y : Math.tanh(angles.y / cardMotion.maxTurnNoFlip) * cardMotion.maxTurnNoFlip;
      setMotionState(e.currentTarget, 'drag');
      pending.current.y = base.current + turnY;
      pending.current.x = freeRotation ? Math.max(-cardMotion.maxTilt, Math.min(cardMotion.maxTilt, heldTilt.current + angles.x)) : angles.x;
      if (!rafPending.current) {
        rafPending.current = true;
        raf.current = requestAnimationFrame(() => {
          rafPending.current = false;
          paint(pending.current.y, pending.current.x, true);
        });
      }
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
      if (freeRotation && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
        base.current += e.key === 'ArrowLeft' ? -30 : 30;
        paint(base.current, heldTilt.current);
        return;
      }
      if (allowFlip && ['ArrowLeft','ArrowRight',' '].includes(e.key)) { e.preventDefault(); if (!e.repeat) flip(e.key==='ArrowLeft'?-1:1); }
      if (e.key==='Escape') settle();
    },
    onBlur: settle,
  }};
}
