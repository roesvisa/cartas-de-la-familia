import { Logo } from "./Components";
import { PhysicalCard } from './PhysicalCard';
import locked from "./LockedCard.module.css";
import type { Card } from "../domain/models";
import s from "./App.module.css";
export function CardTile({
  card,
  quantity,
  onClick,
}: {
  card: Card;
  quantity: number;
  onClick?: () => void;
}) {
  if (quantity) return <PhysicalCard key={card.id} card={card} quantity={quantity} compact onOpen={onClick}/>;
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
}
