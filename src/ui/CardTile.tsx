import { memo } from "react";
import { Logo } from "./Components";
import { PhysicalCard, type GridLoad } from './PhysicalCard';
import locked from "./LockedCard.module.css";
import type { Card } from "../domain/models";
import s from "./App.module.css";
export const CardTile = memo(function CardTile({
  card,
  quantity,
  load,
  onOpen,
}: {
  card: Card;
  quantity: number;
  load?: GridLoad;
  onOpen?: (card: Card) => void;
}) {
  if (quantity) return <PhysicalCard key={card.id} card={card} quantity={quantity} compact
    gridLoad={load} onOpen={() => onOpen?.(card)}/>;
  return (
    <button
      className={`${s.card} ${locked.slot}`}
      disabled
      aria-label={`${card.title}, por descubrir`}
    >
      <span className={locked.symbol} aria-hidden="true"><Logo /></span>
      <span className={locked.number}>{String(card.number).padStart(2, "0")}</span>
    </button>
  );
});
