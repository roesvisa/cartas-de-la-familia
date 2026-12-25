import { useRef, useState, type MouseEvent, type FocusEvent, type PointerEvent } from 'react';
import styles from './AdminDashboard.module.css';

const date = new Intl.DateTimeFormat('es-CL', { dateStyle: 'long', timeZone: 'UTC' });

interface Day {
  day: string;
  packs: number;
}

function openings(count: number) {
  return `${count} ${count === 1 ? 'apertura' : 'aperturas'}`;
}

export default function DailyOpeningsChart({ days }: { days: Day[] }) {
  const chart = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<{ day: Day; center: number } | null>(null);
  const max = Math.max(1, ...days.map(day => day.packs));

  function show(event: MouseEvent<HTMLButtonElement> | PointerEvent<HTMLButtonElement> | FocusEvent<HTMLButtonElement>, day: Day) {
    const column = event.currentTarget.getBoundingClientRect();
    const bounds = chart.current?.getBoundingClientRect();
    if (bounds) setActive({ day, center: column.left + column.width / 2 - bounds.left });
  }

  return <div className={styles.chart} ref={chart}>
    <div className={styles.bars} role="group" aria-label="Aperturas por fecha"
      onScroll={() => setActive(null)}
      onKeyDown={event => { if (event.key === 'Escape') setActive(null); }}>
      {days.map(day => <button type="button" key={day.day}
        className={styles.chartDay}
        data-active={active?.day.day === day.day}
        aria-label={`${date.format(new Date(day.day))}, ${openings(day.packs)}`}
        onPointerEnter={event => { if (event.pointerType === 'mouse') show(event, day); }}
        onPointerLeave={event => {
          if (event.pointerType === 'mouse' && document.activeElement !== event.currentTarget) setActive(null);
        }}
        onFocus={event => show(event, day)}
        onBlur={() => setActive(null)}
        onClick={event => show(event, day)}>
        <span aria-hidden="true" className={styles.chartBar}
          style={{ height: day.packs === 0 ? '2px' : `max(4px, ${day.packs / max * 100}%)` }} />
      </button>)}
    </div>
    {active && <div className={styles.chartTooltip} aria-hidden="true"
      style={{ left: `clamp(min(92px, 50%), ${active.center}px, max(50%, calc(100% - 92px)))` }}>
      <time dateTime={active.day.day}>{date.format(new Date(active.day.day))}</time>
      <strong>{openings(active.day.packs)}</strong>
    </div>}
  </div>;
}
