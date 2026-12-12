import { CardBack } from './CardBack';
import { ResourceImage } from './ResourceImage';
import { memo, useEffect, useRef, useState } from "react";
import type { Card } from "../domain/models";
import { tearProgress } from "../application/swipe";
import { visualRarity } from './cardVisualConfig';
import cardStyle from './PhysicalCard.module.css';
import { RarityEffects } from './RarityEffects';
import s from "./FlipCard.module.css";
import { isMobileSpecialReveal, type MobileRevealEntry } from './mobileSpecialReveal';

export const FlipCard = memo(function FlipCard({ card, index, revealed, isNew = false, onReveal }: {
  card: Card; index: number; revealed: boolean; isNew?: boolean; onReveal: (entry?: MobileRevealEntry) => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const rotorRef = useRef<HTMLSpanElement>(null);
  const committedAngleRef = useRef(0);
  const [committedAngle, setCommittedAngle] = useState(0);
  const [dragging, setDragging] = useState(false);
  const gesture = useRef<{x: number; y: number; width: number; id: number} | null>(null);
  const blocked = useRef(false);
  const moved = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  function writeAngle(deg: number) {
    committedAngleRef.current = deg;
    if (rotorRef.current) rotorRef.current.style.transform = `rotateY(${deg}deg)`;
  }

  function finish(direction = 1) {
    if (blocked.current) return;
    if (isMobileSpecialReveal(card.category) && button.current) {
      const bounds = button.current.getBoundingClientRect();
      gesture.current = null;
      setDragging(false);
      // Hand off the current flip angle and geometry; enlargement and the
      // remaining flip run together, instead of waiting 220ms to open a modal.
      onReveal({ bounds, angle: revealed ? 180 : committedAngleRef.current, direction });
      return;
    }
    if (revealed) { onReveal(); return; }
    blocked.current = true;
    gesture.current = null;
    const target = direction * 180;
    committedAngleRef.current = target;
    writeAngle(target);
    setDragging(false);
    setCommittedAngle(target);
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    timer.current = setTimeout(() => {
      onReveal();
      blocked.current = false;
    }, reduced ? 0 : 220);
  }

  function cancel() {
    gesture.current = null;
    moved.current = true;
    if (!blocked.current) {
      committedAngleRef.current = 0;
      writeAngle(0);
      setCommittedAngle(0);
    }
    setDragging(false);
  }

  const displayAngle = revealed ? (committedAngle || 180) : committedAngle;

  return (
    <button ref={button} className={s.card} aria-label={revealed ? `Ver ${card.title}` : `Revelar carta ${index + 1}`}
      onPointerDown={(e) => {
        if (blocked.current || !e.isPrimary || e.button !== 0) return;
        moved.current = false;
        if (revealed) return;
        gesture.current = {x: e.clientX, y: e.clientY, width: e.currentTarget.getBoundingClientRect().width, id: e.pointerId};
        e.currentTarget.setPointerCapture(e.pointerId);
        setDragging(true);
      }}
      onPointerMove={(e) => {
        const g = gesture.current;
        if (!g || g.id !== e.pointerId) return;
        const dx = e.clientX - g.x, dy = e.clientY - g.y;
        if (Math.hypot(dx, dy) > 10) moved.current = true;
        const progress = tearProgress(dx, dy, g.width);
        const direction = dx < 0 ? -1 : 1;
        // At the edge, commit the reveal before the user can inspect the front.
        if (progress > 0.5) finish(direction);
        else writeAngle(progress * 180 * direction);
      }}
      onPointerUp={() => {
        if (!gesture.current) return;
        gesture.current = null;
        if (!blocked.current) {
          committedAngleRef.current = 0;
          writeAngle(0);
          setCommittedAngle(0);
        }
        setDragging(false);
      }}
      onPointerCancel={cancel}
      onLostPointerCapture={() => { if (gesture.current) cancel(); }}
      onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => {
        if (moved.current && e.detail !== 0) { moved.current = false; return; }
        finish();
      }}>
      <span ref={rotorRef} className={s.rotor} data-dragging={dragging} style={{transform: `rotateY(${displayAngle}deg)`}}>
        <span className={s.back} aria-hidden="true"><CardBack/></span>
        <span className={`${s.front} ${cardStyle.rarityFrame}`} data-rarity={visualRarity(card.category)} aria-hidden="true"><ResourceImage src={card.realisticImageUrl} fallback="Fotografía aún no disponible" style={{objectPosition:card.realisticImagePosition??'center'}} alt="" draggable={false} /><RarityEffects category={card.category} borderHint={2}/></span>
      </span>
      {revealed && isNew && <span className={s.newTag}>Nueva</span>}
    </button>
  );
});
