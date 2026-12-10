import { useEffect, useLayoutEffect, useRef, useState } from 'react';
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
  const initialIndex = Math.max(0, cards.findIndex((c) => c.id === initialCardId));
  const [activeIndex, setActiveIndex] = useState(initialIndex);

  useLayoutEffect(() => {
    const feed = feedRef.current;
    if (!feed) return;
    const index = cards.findIndex((c) => c.id === initialCardId);
    const resolved = Math.max(0, index);
    setActiveIndex(resolved);
    if (index > 0) {
      const slide = feed.children[index] as HTMLElement | undefined;
      if (slide) feed.scrollTop = slide.offsetTop;
    } else {
      feed.scrollTop = 0;
    }
  }, [initialCardId]);

  useEffect(() => {
    const feed = feedRef.current;
    if (!feed) return;
    let raf = 0;
    let pending = false;
    const onScroll = () => {
      if (pending) return;
      pending = true;
      raf = requestAnimationFrame(() => {
        pending = false;
        const h = feed.clientHeight;
        if (h <= 0) return;
        const idx = Math.max(0, Math.min(cards.length - 1, Math.round(feed.scrollTop / h)));
        setActiveIndex((prev) => (prev === idx ? prev : idx));
      });
    };
    feed.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      feed.removeEventListener('scroll', onScroll);
      if (pending) cancelAnimationFrame(raf);
    };
  }, [cards.length]);

  return (
    <section className={s.detail} aria-label="Detalle de carta">
      <Back onClick={onBack} />
      <div ref={feedRef} className={s.detailFeed}>
        {cards.map((card, index) => {
          const near = Math.abs(index - activeIndex) <= 1;
          return (
            <div key={card.id} className={s.detailSlide} data-card-id={card.id}>
              <PhysicalCard
                card={card}
                quantity={quantities(card)}
                scrollable
                eager={near}
                activeEffects={near}
              />
            </div>
          );
        })}
      </div>
    </section>
  );
}
