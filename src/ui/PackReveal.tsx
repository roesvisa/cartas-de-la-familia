import { AnimatedCardBack } from "./AnimatedCardBack";
import { ResourceImage } from './ResourceImage';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { Card, RevealedCard } from "../domain/models";
import { Button, Title } from "./Components";
import { FlipCard } from "./FlipCard";
import finish from './PhysicalCard.module.css';
import { cardMotion, visualRarity } from './cardVisualConfig';
import { RarityEffects } from './RarityEffects';
import { NewSpecialSparkles } from './NewSpecialSparkles';
import { useCardMotion } from './useCardMotion';
import s from "./App.module.css";
import { CardBack } from './CardBack';
import mobileStyle from './MobileSpecialReveal.module.css';
import { prepareMobileSparkles, type MobileRevealEntry } from './mobileSpecialReveal';

function RevealedLargeCard({
  card,
  isNew,
  mobile,
  onClose,
}: {
  card: Card;
  isNew: boolean;
  mobile: boolean;
  onClose: () => void;
}) {
  const motion = useCardMotion({ allowScroll: false, allowFlip: false, mobileReveal: mobile, freeRotation: true });
  const rarity = visualRarity(card.category);
  const [entranceComplete, setEntranceComplete] = useState(!mobile);
  useEffect(() => {
    if (!mobile) return;
    const timer = setTimeout(() => setEntranceComplete(true),
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : 220);
    return () => clearTimeout(timer);
  }, [mobile]);
  const artwork = <span className={finish.tilt}>
    <span className={finish.flip}>
      <span className={`${finish.packArtwork} ${finish.rarityFrame}`} data-rarity={rarity} aria-hidden={motion.rear}>
        {isNew && <span className={s.newBadge}>Nueva</span>}
        <ResourceImage src={card.realisticImageUrl} fallback="Fotografía aún no disponible"
          style={{ objectPosition: card.realisticImagePosition ?? 'center' }}
          alt={card.title} draggable={false} />
        <RarityEffects category={card.category} borderHint={4} />
      </span>
      <span className={`${finish.packArtwork} ${mobileStyle.back} ${rarity === 'common' ? '' : finish.rarityFrame}`}
        data-rarity={rarity === 'common' ? undefined : rarity}
        aria-hidden={!motion.rear} style={{ position: 'absolute', visibility: entranceComplete ? undefined : 'hidden' }}>
        {card.backVideoUrl ? <>
          <AnimatedCardBack src={card.backVideoUrl} poster={card.backVideoPosterUrl || card.imageUrl}
            active={motion.rear && entranceComplete} compact={false} title={card.title}/>
          <RarityEffects category={card.category} borderHint={4}/>
        </> : rarity === 'common' ? <CardBack /> : <>
          <ResourceImage src={card.imageUrl} fallback="Ilustración aún no disponible"
            alt={`${card.title}, ilustración`} draggable={false} />
          <RarityEffects category={card.category} borderHint={4} />
        </>}
      </span>
      {!entranceComplete && <span className={mobileStyle.back} aria-hidden="true"><CardBack /></span>}
    </span>
  </span>;
  return (
    <button
      ref={motion.ref}
      type="button"
      autoFocus
      className={`${finish.scene} ${finish.revealScene} ${s.largeCard}`}
      data-frame={rarity}
      data-mobile-special-reveal={mobile || undefined}
      style={{ '--return-duration': `${cardMotion.returnMs}ms` } as CSSProperties}
      aria-label="Cerrar carta y continuar"
      {...motion.handlers}
      onClick={(e) => {
        if (!motion.moved.current || e.detail === 0) onClose();
      }}
      onContextMenu={(e) => e.preventDefault()}
      onDragStart={(e) => e.preventDefault()}
    >
      {mobile ? <span className={mobileStyle.entry} data-mobile-entry>{artwork}</span> : artwork}
    </button>
  );
}
export function PackReveal({
  cards,
  onAlbum,
  onHome,
  onNext,
  available,
  birthday = false,
}: {
  cards: RevealedCard[];
  onAlbum: () => void;
  onHome: () => void;
  onNext: () => void;
  available: boolean;
  birthday?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [entry, setEntry] = useState<MobileRevealEntry | null>(null);
  const [shown, setShown] = useState<number[]>(() => (birthday && cards.length ? [0] : [])),
    [large, setLarge] = useState<number | null>(() => (birthday && cards.length ? 0 : null)),
    [freshReveal, setFreshReveal] = useState(() => Boolean(birthday && cards.length)),
    [sparkleKey, setSparkleKey] = useState(() => (birthday && cards.length ? 1 : 0));
  useEffect(() => {
    if (entry) return;
    if (large !== null) dialog.current?.showModal();
    else dialog.current?.close();
  }, [large, entry]);
  useLayoutEffect(() => {
    if (!entry || large === null) return;
    const modal = dialog.current;
    if (!modal) return;
    modal.showModal();
    const card = modal.querySelector<HTMLElement>('[data-mobile-special-reveal]');
    const rotor = modal.querySelector<HTMLElement>('[data-mobile-entry]');
    if (!card || !rotor) return;
    // Measure before any animation/style writes. Only the outer entrance
    // transform changes size/position; touch tilt stays on its existing layers.
    const target = card.getBoundingClientRect();
    const field = modal.querySelector<HTMLElement>('[data-mobile-celebration]');
    if (field) prepareMobileSparkles(field, window.innerWidth, window.innerHeight, target);
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || !card.animate || !target.width) return;
    const dx = entry.bounds.left + entry.bounds.width / 2 - target.left - target.width / 2;
    const dy = entry.bounds.top + entry.bounds.height / 2 - target.top - target.height / 2;
    const zoom = card.animate([
      { transform: `translate3d(${dx}px, ${dy}px, 0) scale(${entry.bounds.width / target.width}, ${entry.bounds.height / target.height})` },
      { transform: 'translate3d(0, 0, 0) scale(1)' },
    ], { duration: 220, easing: 'cubic-bezier(.2,.7,.3,1)' });
    const startAngle = entry.angle - entry.direction * 180;
    const turn = rotor.animate([{ transform: `rotateY(${startAngle}deg)` }, { transform: 'rotateY(0deg)' }],
      { duration: 220, easing: 'ease-out' });
    return () => { zoom.cancel(); turn.cancel(); };
  }, [large, entry]);
  function closeLarge() { setLarge(null); setEntry(null); }
  const active = large !== null ? cards[large] : null;
  const isNewActive = Boolean(active && !active.duplicate);
  const isSpecialActive = Boolean(
    active && visualRarity(active.card.category) === 'special',
  );
  return (
    <section className={s.reveal}>
      <Title>{birthday ? "Tu sorpresa" : "Tus nuevas cartas"}</Title>
      <p className={s.pill} aria-live="polite">
        <b>{shown.length}</b> de {cards.length} {cards.length === 1 ? "descubierta" : "descubiertas"}
      </p>
      <div className={`${s.revealCards} ${birthday ? s.singleReveal : ''}`}>
        {cards.map(({ card, duplicate }, i) => (
          <FlipCard
            key={i}
            card={card}
            index={i}
            revealed={shown.includes(i)}
            isNew={!duplicate}
            onReveal={(origin) => {
              setEntry(origin ?? null);
              const firstTime = !shown.includes(i);
              setShown((a) => (firstTime ? [...a, i] : a));
              setFreshReveal(firstTime);
              if (firstTime) setSparkleKey((k) => k + 1);
              setLarge(i);
            }}
          />
        ))}
      </div>
      {shown.length === cards.length && (
        <div className={s.revealActions}>
          {available && <Button onClick={onNext}>Abrir siguiente sobre</Button>}
          {available ? (
            <button className={s.textButton} onClick={onAlbum}>{birthday ? "Ver cumpleaños" : "Ver mi colección"}</button>
          ) : (
            <>
              <Button onClick={onAlbum}>{birthday ? "Ver cumpleaños" : "Ver mi colección"}</Button>
              <button className={s.textButton} onClick={onHome}>Ir al Home</button>
            </>
          )}
        </div>
      )}
      <dialog
        ref={dialog}
        className={s.largeOverlay}
        aria-label="Carta descubierta"
        onCancel={closeLarge}
        onClick={(e) => {
          if (e.target === e.currentTarget) closeLarge();
        }}
      >
        {active && (
          <>
            {freshReveal && isSpecialActive && <NewSpecialSparkles key={sparkleKey} mobile={Boolean(entry)} />}
            <RevealedLargeCard
              key={large}
              card={active.card}
              isNew={isNewActive}
              mobile={Boolean(entry)}
              onClose={closeLarge}
            />
          </>
        )}
      </dialog>
    </section>
  );
}
