import { memo } from "react";
import { Logo } from "./Components";
import { PhysicalCard } from './PhysicalCard';
import locked from "./LockedCard.module.css";
import type { Card } from "../domain/models";
import s from "./App.module.css";
export const CardTile = memo(function CardTile({
  card,
  quantity,
  eager = false,
  onClick,
}: {
  card: Card;
  quantity: number;
  eager?: boolean;
  onClick?: () => void;
}) {
  if (quantity) return <PhysicalCard key={card.id} card={card} quantity={quantity} compact eager={eager} onOpen={onClick}/>;
  return (
    <button
      className={`${s.card} ${locked.slot}`}
      onClick={onClick}
      disabled
      aria-label={`${card.title}, por descubrir`}
    >
      <span className={locked.symbol} aria-hidden="true"><Logo /></span>
      <span className={locked.number}>{String(card.number).padStart(2, "0")}</span>
    </button>
  );
});
