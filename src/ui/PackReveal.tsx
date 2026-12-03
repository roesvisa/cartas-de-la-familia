import { ResourceImage } from './ResourceImage';
import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { Card, RevealedCard } from "../domain/models";
import { Button, Title } from "./Components";
import { FlipCard } from "./FlipCard";
import finish from './PhysicalCard.module.css';
import { cardMotion, visualRarity } from './cardVisualConfig';
import { RarityEffects } from './RarityEffects';
import { NewSpecialSparkles } from './NewSpecialSparkles';
import { useCardMotion } from './useCardMotion';
import s from "./App.module.css";

function RevealedLargeCard({
  card,
  isNew,
  freshReveal,
  onClose,
}: {
  card: Card;
  isNew: boolean;
  freshReveal: boolean;
  onClose: () => void;
}) {
  const motion = useCardMotion({ allowScroll: false, allowFlip: false });
  const rarity = visualRarity(card.category);
  return (
    <button
      ref={motion.ref}
      type="button"
      autoFocus
      className={`${finish.scene} ${finish.revealScene} ${s.largeCard}`}
      data-frame={rarity}
      style={{ '--return-duration': `${cardMotion.returnMs}ms` } as CSSProperties}
      aria-label="Cerrar carta y continuar"
      {...motion.handlers}
      onClick={(e) => {
        if (!motion.moved.current || e.detail === 0) onClose();
      }}
      onContextMenu={(e) => e.preventDefault()}
      onDragStart={(e) => e.preventDefault()}
    >
      <span className={finish.tilt}>
        <span className={finish.flip}>
          {isNew && <span className={s.newBadge}>Nueva</span>}
          <span
            className={`${finish.packArtwork} ${finish.rarityFrame}`}
            data-rarity={rarity}
            data-new-reveal={freshReveal && isNew ? 'true' : undefined}
            aria-hidden={false}
          >
            <ResourceImage
              src={rarity === 'common' ? card.realisticImageUrl : card.imageUrl}
              fallback={rarity === 'common' ? 'Fotografía aún no disponible' : 'Ilustración aún no disponible'}
              style={{ objectPosition: rarity === 'common' ? (card.realisticImagePosition ?? 'center') : 'center' }}
              alt={card.title}
              draggable={false}
            />
            <RarityEffects category={card.category} />
          </span>
        </span>
      </span>
    </button>
  );
}
export function PackReveal({
  cards,
  onAlbum,
  onHome,
  onNext,
  available,
}: {
  cards: RevealedCard[];
  onAlbum: () => void;
  onHome: () => void;
  onNext: () => void;
  available: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [shown, setShown] = useState<number[]>([]),
    [large, setLarge] = useState<number | null>(null),
    [freshReveal, setFreshReveal] = useState(false),
    [sparkleKey, setSparkleKey] = useState(0);
  useEffect(() => {
    if (large !== null) dialog.current?.showModal();
    else dialog.current?.close();
  }, [large]);
  const active = large !== null ? cards[large] : null;
  const isNewActive = Boolean(active && !active.duplicate);
  const isSpecialNew = Boolean(
    active && !active.duplicate && visualRarity(active.card.category) === 'special',
  );
  return (
    <section className={s.reveal}>
      <Title>Tus nuevas cartas</Title>
      <p className={s.pill} aria-live="polite">
        <b>{shown.length}</b> de 3 descubiertas
      </p>
      <div className={s.revealCards}>
        {cards.map(({ card, duplicate }, i) => (
          <FlipCard
            key={i}
            card={card}
            index={i}
            revealed={shown.includes(i)}
            isNew={!duplicate}
            onReveal={() => {
              const firstTime = !shown.includes(i);
              setShown((a) => (firstTime ? [...a, i] : a));
              setFreshReveal(firstTime);
              if (firstTime) setSparkleKey((k) => k + 1);
              setLarge(i);
            }}
          />
        ))}
      </div>
      {shown.length === 3 && (
        <div className={s.revealActions}>
          {available && <Button onClick={onNext}>Abrir siguiente sobre</Button>}
          {available ? (
            <button className={s.textButton} onClick={onAlbum}>Ver mi colección</button>
          ) : (
            <>
              <Button onClick={onAlbum}>Ver mi colección</Button>
              <button className={s.textButton} onClick={onHome}>Ir al Home</button>
            </>
          )}
        </div>
      )}
      <dialog
        ref={dialog}
        className={s.largeOverlay}
        aria-label="Carta descubierta"
        onCancel={() => setLarge(null)}
        onClick={(e) => {
          if (e.target === e.currentTarget) setLarge(null);
        }}
      >
        {active && (
          <>
            {freshReveal && isSpecialNew && <NewSpecialSparkles key={sparkleKey} />}
            <RevealedLargeCard
              key={large}
              card={active.card}
              isNew={isNewActive}
              freshReveal={freshReveal}
              onClose={() => setLarge(null)}
            />
          </>
        )}
      </dialog>
    </section>
  );
}
