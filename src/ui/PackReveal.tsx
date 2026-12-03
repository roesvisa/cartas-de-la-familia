import { ResourceImage } from './ResourceImage';
import { useEffect, useRef, useState } from "react";
import type { RevealedCard } from "../domain/models";
import { Button, Title } from "./Components";
import { FlipCard } from "./FlipCard";
import finish from './PhysicalCard.module.css';
import { visualRarity } from './cardVisualConfig';
import { RarityEffects } from './RarityEffects';
import { NewSpecialSparkles } from './NewSpecialSparkles';
import s from "./App.module.css";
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
            <button
              autoFocus
              className={s.largeCard}
              onClick={() => setLarge(null)}
              aria-label="Cerrar carta y continuar"
            >
              {isNewActive && <span className={s.newBadge}>Nueva</span>}
              <span
                className={`${finish.packArtwork} ${finish.rarityFrame}`}
                data-rarity={visualRarity(active.card.category)}
                data-new-reveal={freshReveal && isNewActive ? 'true' : undefined}
              >
                <ResourceImage
                  src={visualRarity(active.card.category) === 'common' ? active.card.realisticImageUrl : active.card.imageUrl}
                  fallback={visualRarity(active.card.category) === 'common' ? 'Fotografía aún no disponible' : 'Ilustración aún no disponible'}
                  style={{objectPosition:visualRarity(active.card.category) === 'common' ? (active.card.realisticImagePosition??'center') : 'center'}}
                  alt={active.card.title}
                />
                <RarityEffects category={active.card.category}/>
              </span>
            </button>
          </>
        )}
      </dialog>
    </section>
  );
}
