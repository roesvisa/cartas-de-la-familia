import { useLayoutEffect, useRef } from 'react';
import type { Card } from '../domain/models';
import { Back } from './Components';
import { PhysicalCard } from './PhysicalCard';
import s from './App.module.css';

export function CardDiscovery({card}: {card:Card}) { return <PhysicalCard key={card.id} card={card}/>; }

export function CardDetailFeed({
  cards,
  initialCardId,
  quantities,
  onBack,
}: {
  cards: Card[];
  initialCardId: string;
  quantities: (card: Card) => number;
  onBack: () => void;
}) {
  const feedRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const feed = feedRef.current;
    if (!feed) return;
    const index = cards.findIndex((c) => c.id === initialCardId);
    if (index > 0) {
      const slide = feed.children[index] as HTMLElement | undefined;
      if (slide) feed.scrollTop = slide.offsetTop;
    } else {
      feed.scrollTop = 0;
    }
  }, [initialCardId]);

  return (
    <section className={s.detail} aria-label="Detalle de carta">
      <Back onClick={onBack} />
      <div ref={feedRef} className={s.detailFeed}>
        {cards.map((card) => (
          <div key={card.id} className={s.detailSlide} data-card-id={card.id}>
            <PhysicalCard card={card} quantity={quantities(card)} scrollable />
          </div>
        ))}
      </div>
    </section>
  );
}
