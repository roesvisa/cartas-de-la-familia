import { useEffect, useState } from 'react';
import { supabase } from '../data/supabaseClient';
import styles from './AdminDashboard.module.css';

const pageSize = 25;
const dateTime = new Intl.DateTimeFormat('es-CL', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Santiago',
});

interface Pack {
  id: string;
  opened_at: string;
  results: number;
  duplicates: number;
  cards: { number: number; title: string; category: string; duplicate: boolean }[];
}

interface Activity {
  total: number;
  visits?: string[];
  packs?: Pack[];
  currentStreak?: number;
  longestStreak?: number;
}

export default function MemberActivity({ userId, collectionId, section }: {
  userId: string; collectionId: string; section: 'packs' | 'visits';
}) {
  const [report, setReport] = useState<Activity | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [page, setPage] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setReport(null);
      setError(false);
      try {
        const { data, error } = await supabase.rpc('admin_member_activity', {
          target: userId, collection_key: collectionId, section, page_offset: page * pageSize,
        }).abortSignal(controller.signal);
        if (controller.signal.aborted) return;
        if (error || !data) setError(true);
        else setReport(data as Activity);
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    }
    void load();
    return () => controller.abort();
  }, [attempt, page, section, userId, collectionId]);

  if (error) return <div role="alert">No pudimos cargar la actividad. <button type="button" onClick={() => setAttempt(value => value + 1)}>Reintentar</button></div>;
  if (!report) return <p role="status">Cargando actividad…</p>;

  return <>
    {section === 'visits' ? <>
      <p>Hora de Chile. Se registra al abrir la app o volver tras 30 minutos en segundo plano. Las entradas cercanas con la misma sesión se agrupan en una visita.</p>
      <p>El historial empieza con esta actualización.</p>
      <h3>{report.total} visitas registradas</h3>
      {report.visits?.length ? <ul className={styles.activityList}>
        {report.visits.map(visit => <li key={visit}><time dateTime={visit}>{dateTime.format(new Date(visit))}</time></li>)}
      </ul> : <p>Aún no hay entradas registradas para esta persona.</p>}
    </> : <>
      <h3>{report.total} sobres abiertos</h3>
      <dl className={styles.figures}>
        <div><dt>Racha actual de sobres con todas repetidas</dt><dd>{report.currentStreak}</dd></div>
        <div><dt>Racha más larga</dt><dd>{report.longestStreak}</dd></div>
      </dl>
      <p>Hora de Chile. Las rachas cuentan sobres consecutivos con tres cartas repetidas.</p>
      {report.packs?.length ? <ol className={styles.activityList}>
        {report.packs.map(pack => <li key={pack.id}>
          <p><strong><time dateTime={pack.opened_at}>{dateTime.format(new Date(pack.opened_at))}</time></strong>
            {' · '}{pack.results ? `${pack.duplicates} de ${pack.results} repetidas` : 'Sin cartas registradas'}</p>
          {pack.cards.length > 0 && <ul>{pack.cards.map((card, index) => <li key={index}>
            N.º {card.number} · {card.title} · {card.category} · <strong>{card.duplicate ? 'Repetida' : 'Nueva'}</strong>
          </li>)}</ul>}
        </li>)}
      </ol> : <p>Aún no hay sobres abiertos.</p>}
    </>}
    {report.total > pageSize && <nav aria-label="Páginas de actividad" className={styles.activityPagination}>
      <button type="button" disabled={page === 0} onClick={() => setPage(value => value - 1)}>Anterior</button>
      <span>Página {page + 1} de {Math.ceil(report.total / pageSize)}</span>
      <button type="button" disabled={(page + 1) * pageSize >= report.total} onClick={() => setPage(value => value + 1)}>Siguiente</button>
    </nav>}
  </>;
}
