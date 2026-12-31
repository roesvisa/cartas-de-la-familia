import { useCollectionArtwork } from "./CollectionArtwork";
import { useId } from "react";
import { Trophy } from "lucide-react";
import { SeasonalHolly } from "./SeasonalDecorations";
import s from "./CollectionSummary.module.css";

type Props = {
  unique: number;
  capacity: number;
  ownedTotal: number;
  rank?: number;
  onRanking?: () => void;
  onCollection?: () => void;
};
const count = (value: number) => String(value).padStart(2, "0");

function PodiumTrophy({ rank }: { rank: number }) {
  const finishId = useId();
  return <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false" data-podium={rank}>
    <defs>
      <linearGradient id={finishId} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="currentColor" />
        <stop offset=".38" stopColor="currentColor" />
        <stop offset=".48" className={s.trophyHighlight} />
        <stop offset=".58" stopColor="currentColor" />
        <stop offset="1" stopColor="currentColor" />
      </linearGradient>
    </defs>
    <path d="M6 4H4.5a2.5 2.5 0 0 0 0 5H6M18 4h1.5a2.5 2.5 0 0 1 0 5H18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    <path d="M6 2h12v7a6 6 0 0 1-4 5.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 21h3v2H4v-2h3c0-.76.85-2.25 2.03-2.79.5-.23.97-.66.97-1.21v-2.34A6 6 0 0 1 6 9Z" fill={`url(#${finishId})`} />
    <path className={s.trophyGlint} d="M8 4v4M8 10l.5 1" fill="none" strokeWidth="1.2" strokeLinecap="round" />
  </svg>;
}

export function CollectionSummary({ unique, capacity, ownedTotal, rank, onRanking, onCollection }: Props) {
  const artwork = useCollectionArtwork();
  const home = rank !== undefined;
  const Metric = home ? "button" : "div";
  const pct = capacity > 0 ? Math.min(100, Math.round((unique / capacity) * 100)) : 0;
  return (
    <div className={`${s.panel} ${home ? s.home : s.collection}`}>
      <SeasonalHolly />
      <Metric className={`${s.metric} ${home ? s.collectionLink : ""}`} onClick={home ? onCollection : undefined}>
        {home && <img src={artwork.summary} alt="" />}
        <div className={s.metricBody}>
          <span>{home ? "Mi colección" : "Cartas distintas"}</span>
          <p><strong>{count(unique)}</strong> / {capacity}</p>
          {home && (
            <div className={s.miniTrack} aria-hidden="true">
              <span className={s.miniFill} style={{ width: `${pct}%` }} />
            </div>
          )}
        </div>
      </Metric>
      {home ? (
        <button className={s.ranking} onClick={onRanking}>
          {rank >= 1 && rank <= 3 ? <PodiumTrophy rank={rank}/> : <Trophy aria-hidden="true" />}
          <div><span>Mi ranking</span><p><strong># {rank}</strong></p></div>
        </button>
      ) : (
        <>
          <img className={s.centerIcon} src={artwork.summary} alt="" />
          <div className={s.metric}>
            <div><span>Cartas totales</span><p><strong>{count(ownedTotal)}</strong></p></div>
          </div>
        </>
      )}
    </div>
  );
}
