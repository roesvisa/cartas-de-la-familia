import { useRef, useState, type CSSProperties } from "react";
import { tearProgress } from "../application/swipe";
import s from "./App.module.css";
import { useCollectionArtwork } from "./CollectionArtwork";

export function SwipeToOpen({
  disabled,
  onOpen,
  artworkSrc,
  cardCount = 3,
}: {
  disabled: boolean;
  onOpen: () => Promise<boolean>;
  artworkSrc?: string;
  cardCount?: number;
}) {
  const artwork = useCollectionArtwork();
  const zone = useRef<HTMLDivElement>(null);
  const packet = useRef<HTMLButtonElement>(null);
  const start = useRef<{
    x: number;
    y: number;
    id: number;
    width: number;
  } | null>(null);
  const locked = useRef(false),
    suppressClick = useRef(false),
    progressRef = useRef(0),
    directionRef = useRef(1);
  const [completed, setCompleted] = useState(false),
    [dragging, setDragging] = useState(false);

  function applyTear(progress: number, direction = directionRef.current) {
    progressRef.current = progress;
    directionRef.current = direction;
    const el = zone.current;
    if (!el) return;
    el.style.setProperty("--tear-progress", String(progress));
    el.style.setProperty("--tear-percent", `${progress * 100}%`);
    el.style.setProperty("--tear-direction", String(direction));
    const dirLabel = direction === 1 ? "right" : "left";
    if (el.dataset.direction !== dirLabel) el.dataset.direction = dirLabel;
  }

  async function complete() {
    if (locked.current || disabled) return;
    locked.current = true;
    start.current = null;
    applyTear(1);
    setCompleted(true);
    setDragging(false);
    try {
      if (await onOpen()) return;
    } catch {
      /* Parent reports repository errors. */
    }
    locked.current = false;
    applyTear(0);
    setCompleted(false);
  }

  function cancel() {
    start.current = null;
    setDragging(false);
    if (!locked.current) applyTear(0);
    suppressClick.current = true;
  }

  const style = {
    "--tear-progress": progressRef.current,
    "--tear-percent": `${progressRef.current * 100}%`,
    "--tear-direction": directionRef.current,
  } as CSSProperties;

  return (
    <div
      ref={zone}
      className={s.swipeZone}
      style={style}
      data-tearing={dragging}
      data-complete={completed}
      data-direction={directionRef.current === 1 ? "right" : "left"}
      onPointerDown={(e) => {
        if (disabled || locked.current || !e.isPrimary || e.button !== 0)
          return;
        const width = packet.current?.getBoundingClientRect().width ?? 180;
        start.current = { x: e.clientX, y: e.clientY, id: e.pointerId, width };
        suppressClick.current = false;
        setDragging(true);
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const p = start.current;
        if (!p || p.id !== e.pointerId || locked.current) return;
        const dx = e.clientX - p.x,
          dy = e.clientY - p.y;
        const value = tearProgress(dx, dy, p.width);
        applyTear(value, dx < 0 ? -1 : 1);
        if (Math.hypot(dx, dy) > 12) suppressClick.current = true;
        if (value >= 1) void complete();
      }}
      onPointerUp={(e) => {
        const p = start.current;
        if (!p || p.id !== e.pointerId) return;
        const value = tearProgress(e.clientX - p.x, e.clientY - p.y, p.width);
        if (value >= 1) {
          suppressClick.current = true;
          void complete();
        } else {
          start.current = null;
          applyTear(0);
          setDragging(false);
          if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > 12)
            suppressClick.current = true;
        }
      }}
      onPointerCancel={cancel}
      onLostPointerCapture={() => {
        if (start.current) cancel();
      }}
      onClickCapture={(e) => {
        if (suppressClick.current && e.detail !== 0) {
          e.preventDefault();
          e.stopPropagation();
          suppressClick.current = false;
        }
      }}
    >
      <div className={s.packetHalo} aria-hidden="true" />
      <button
        ref={packet}
        className={s.tearPacket}
        disabled={disabled || completed}
        onClick={() => void complete()}
        aria-label={cardCount === 3 ? "Abrir sobre de tres cartas" : "Abrir sobre de cumpleaños"}
      >
        <img
          className={s.packetBody}
          src={artworkSrc ?? artwork.pack}
          alt="Sobre de prueba"
          decoding="async"
          draggable={false}
        />
        <span className={s.packetInterior} aria-hidden="true" />
        <img
          className={s.packetSeal}
          src={artworkSrc ?? artwork.pack}
          alt=""
          decoding="async"
          draggable={false}
        />
        <span className={s.tearTrack} aria-hidden="true" />
        <span className={s.tearSpark} aria-hidden="true" />
      </button>
    </div>
  );
}
