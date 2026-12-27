import { AnimatedCardBack } from "./AnimatedCardBack";
import { CardBack } from './CardBack';
import { ResourceImage } from './ResourceImage';
import { memo, useEffect, useState, type CSSProperties } from 'react';
import type { Card } from '../domain/models';
import { useCardMotion } from './useCardMotion';
import { cardMotion, visualRarity } from './cardVisualConfig';
import { RarityEffects } from './RarityEffects';
import s from './PhysicalCard.module.css';

export type GridLoad = 'native' | 'first' | 'visible' | 'near' | 'deferred';

export const PhysicalCard = memo(function PhysicalCard({
  card,
  compact = false,
  gridLoad = 'native',
  scrollable = false,
  eager = !compact && !scrollable,
  activeEffects = true,
  quantity = 1,
  onOpen,
}: {
  card: Card;
  compact?: boolean;
  gridLoad?: GridLoad;
  scrollable?: boolean;
  eager?: boolean;
  activeEffects?: boolean;
  quantity?: number;
  onOpen?: () => void;
}) {
  const motion = useCardMotion({ allowScroll: compact || scrollable });
  const rarity = visualRarity(card.category);
  const borderHint = compact ? 2 : 4;
  const [interacted, setInteracted] = useState(false);
  const [backReady, setBackReady] = useState(false);
  const visible = gridLoad === 'visible' || gridLoad === 'first';
  const managed = gridLoad !== 'native';
  const [requested, setRequested] = useState(false);
  const showFront = gridLoad !== 'deferred' || interacted || requested;
  const showBack = !managed || interacted || backReady || (visible && rarity === 'common');
  const priority = interacted || gridLoad === 'first' ? 'high' : visible ? 'auto' : 'low';
  const copies = quantity === 1 ? '1 copia' : `${compact ? 'x' : ''}${quantity} copias`;

  useEffect(() => {
    // Keep both visited and prefetched images mounted when scrolling back.
    if (visible || gridLoad === 'near') setRequested(true);
    // Don't download illustrations for rows passed during a quick scroll.
    if (!visible || rarity === 'common' || backReady || interacted) return;
    const timer = setTimeout(() => setBackReady(true), 180);
    return () => clearTimeout(timer);
  }, [gridLoad, visible, rarity, backReady, interacted]);

  return <button type="button" ref={motion.ref} className={`${s.scene} ${compact?s.compact:s.detail}${scrollable?` ${s.scrollable}`:''}`} data-rear={motion.rear} data-frame={rarity}
    style={{'--flip-duration':`${cardMotion.flipMs}ms`,'--return-duration':`${cardMotion.returnMs}ms`} as CSSProperties}
    aria-label={`${card.title}, ${card.category}, ${copies}, ${motion.rear?(card.backVideoUrl?'animación':rarity==='common'?'dorso':'ilustración'):'fotografía'}`}
    onPointerDownCapture={managed ? () => setInteracted(true) : undefined}
    onFocus={managed ? () => setInteracted(true) : undefined}
    aria-keyshortcuts="ArrowLeft ArrowRight Space" {...motion.handlers}
    onClick={e=>{if (!motion.moved.current || e.detail===0) onOpen?.();}}
    onContextMenu={e=>e.preventDefault()} onDragStart={e=>e.preventDefault()}>
    <span className={s.tilt}><span className={s.flip}>
      <span className={`${s.face} ${s.front} ${s.rarityFrame}`} data-rarity={rarity} aria-hidden={motion.rear}>
        {showFront && <ResourceImage
          fallback="Fotografía aún no disponible"
          fallbackClassName={s.missing}
          src={card.realisticImageUrl}
          thumbnailSrc={compact ? card.realisticThumbnailUrl : undefined}
          alt={`${card.title}, fotografía`}
          draggable={false}
          loading={managed || eager ? undefined : 'lazy'}
          fetchPriority={managed ? priority : undefined}
          style={{objectPosition:card.realisticImagePosition??'center'}}
        />}
        <RarityEffects category={card.category} borderHint={borderHint} activeStars={activeEffects && gridLoad !== 'deferred'}/>
        {compact && quantity>1 && <small className={s.copies}>x{quantity}</small>}
      </span>
      <span
        className={`${s.face} ${s.back} ${rarity === 'common' ? s.commonBack : s.rarityFrame}`}
        data-rarity={rarity === 'common' ? undefined : rarity}
        aria-hidden={!motion.rear}
      >
        {showBack && (card.backVideoUrl ? (
          <>
            <AnimatedCardBack src={card.backVideoUrl} poster={card.backVideoPosterUrl || card.imageUrl}
              active={motion.rear && activeEffects} compact={compact} title={card.title}/>
            <RarityEffects category={card.category} borderHint={borderHint} activeStars={activeEffects && gridLoad !== 'deferred'}/>
          </>
        ) : rarity === 'common' ? (
          <CardBack/>
        ) : (
          <>
            <ResourceImage
              src={card.imageUrl}
              thumbnailSrc={compact ? card.illustratedThumbnailUrl : undefined}
              alt={`${card.title}, dibujo`}
              draggable={false}
              loading={!managed && !eager && (compact || scrollable) ? 'lazy' : undefined}
              fetchPriority={managed ? (interacted ? 'high' : 'low') : undefined}
            />
            <RarityEffects category={card.category} borderHint={borderHint} activeStars={activeEffects && gridLoad !== 'deferred'}/>
          </>
        ))}
      </span>
    </span></span>
  </button>;
});
