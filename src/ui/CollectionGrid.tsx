import { useLayoutEffect, useRef, useState } from "react";
import type { Card } from "../domain/models";
import { CardTile } from "./CardTile";
import s from "./App.module.css";

const columns = 3;
const preloadRows = 2;

export function CollectionGrid({ cards, quantity, onOpen }: {
  cards: Card[];
  quantity: (card: Card) => number;
  onOpen: (card: Card) => void;
}) {
  const grid = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState<Set<number> | null>(null);
  // An unlock replaces the disabled button, even if the card IDs are unchanged.
  const layout = JSON.stringify(cards.map(card => [card.id, quantity(card) > 0]));

  useLayoutEffect(() => {
    const el = grid.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const rows = new Map<Element, number>();
    const current = new Set<number>();
    let active = true;
    const observer = new IntersectionObserver(entries => {
      if (!active) return;
      for (const entry of entries) {
        const row = rows.get(entry.target);
        if (row === undefined) continue;
        if (entry.isIntersecting) current.add(row);
        else current.delete(row);
      }
      setVisible(new Set(current));
    }, { root: el.closest("main") });
    // One anchor per rendered row, including rows that start with a locked slot.
    for (let i = 0; i < el.children.length; i += columns) {
      const anchor = el.children[i];
      rows.set(anchor, i / columns);
      observer.observe(anchor);
    }
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [layout]);

  const last = visible?.size ? Math.max(...visible) : -1;
  const firstPhoto = cards.findIndex((card, i) => visible?.has(Math.floor(i / columns)) && quantity(card) > 0);
  const firstRow = Math.floor(firstPhoto / columns);
  return <div ref={grid} className={s.albumGrid}>
    {cards.map((card, index) => {
      const row = Math.floor(index / columns);
      const load = typeof IntersectionObserver === "undefined" ? "native"
        : visible?.has(row) ? (row === firstRow ? "first" : "visible")
        : last >= 0 && row > last && row <= last + preloadRows ? "near" : "deferred";
      return <CardTile key={card.id} card={card} quantity={quantity(card)}
        load={load} onOpen={onOpen} />;
    })}
  </div>;
}
