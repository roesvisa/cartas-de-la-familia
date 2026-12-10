import { CardBack } from './CardBack';
import { ResourceImage } from './ResourceImage';
import { memo, useState, type CSSProperties } from 'react';
import type { Card } from '../domain/models';
import { useCardMotion } from './useCardMotion';
import { cardMotion, visualRarity } from './cardVisualConfig';
import { RarityEffects } from './RarityEffects';
import s from './PhysicalCard.module.css';

export const PhysicalCard = memo(function PhysicalCard({
  card,
  compact = false,
  scrollable = false,
  eager = !compact && !scrollable,
  activeEffects = true,
  quantity = 1,
  onOpen,
}: {
  card: Card;
  compact?: boolean;
  scrollable?: boolean;
  eager?: boolean;
  activeEffects?: boolean;
  quantity?: number;
  onOpen?: () => void;
}) {
  const motion = useCardMotion({ allowScroll: compact || scrollable });
  const [failedRealistic, setFailedRealistic] = useState<string>();
  const realisticMissing = !card.realisticImageUrl || failedRealistic === card.realisticImageUrl;
  const rarity = visualRarity(card.category);
  const borderHint = compact ? 2 : 4;
  return <button type="button" ref={motion.ref} className={`${s.scene} ${compact?s.compact:s.detail}${scrollable?` ${s.scrollable}`:''}`} data-rear={motion.rear} data-frame={rarity}
    style={{'--flip-duration':`${cardMotion.flipMs}ms`,'--return-duration':`${cardMotion.returnMs}ms`} as CSSProperties}
    aria-label={`${card.title}, ${card.category}, ${quantity} copias, ${motion.rear?(rarity==='common'?'dorso':'ilustración'):'fotografía'}`}
    aria-keyshortcuts="ArrowLeft ArrowRight Space" {...motion.handlers}
    onClick={e=>{if (!motion.moved.current || e.detail===0) onOpen?.();}}
    onContextMenu={e=>e.preventDefault()} onDragStart={e=>e.preventDefault()}>
    <span className={s.tilt}><span className={s.flip}>
      <span className={`${s.face} ${s.front} ${s.rarityFrame}`} data-rarity={rarity} aria-hidden={motion.rear}>
        {!realisticMissing
          ? <ResourceImage
              fallback="Fotografía aún no disponible"
              src={card.realisticImageUrl}
              alt={`${card.title}, fotografía`}
              draggable={false}
              loading={eager ? undefined : 'lazy'}
              style={{objectPosition:card.realisticImagePosition??'center'}}
              onError={()=>setFailedRealistic(card.realisticImageUrl)}
            />
          : <span className={s.missing}>Fotografía aún no disponible</span>}
        <RarityEffects category={card.category} borderHint={borderHint} activeStars={activeEffects}/>
        {compact && quantity>1 && <small className={s.copies}>x{quantity}</small>}
      </span>
      <span
        className={`${s.face} ${s.back} ${rarity === 'common' ? s.commonBack : s.rarityFrame}`}
        data-rarity={rarity === 'common' ? undefined : rarity}
        aria-hidden={!motion.rear}
      >
        {rarity === 'common' ? (
          <CardBack/>
        ) : (
          <>
            <ResourceImage
              src={card.imageUrl}
              alt={`${card.title}, dibujo`}
              draggable={false}
              loading={!eager && (compact || scrollable) ? 'lazy' : undefined}
            />
            <RarityEffects category={card.category} borderHint={borderHint} activeStars={activeEffects}/>
          </>
        )}
      </span>
    </span></span>
  </button>;
});
