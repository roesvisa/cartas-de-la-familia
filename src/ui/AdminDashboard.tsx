import { useEffect, useState } from 'react';
import { supabase } from '../data/supabaseClient';
import styles from './AdminDashboard.module.css';

interface Report {
  collections: { id: string; name: string }[];
  collection: string | null;
  cards: number;
  summary: {
    members: number; active: number; regular: number; started: number;
    completed: number; active_week: number; avg_unique: number;
  };
  packs: number;
  packs_with_results: number;
  packs_with_discovery: number;
  draws: number;
  duplicates: number;
  rarities: { category: string; copies: number }[];
  daily: { day: string; packs: number }[];
  users: {
    id: string; name: string; email: string | null; position: number | null;
    unique_cards: number; total_cards: number; packs_opened: number;
    active_days: number; last_opened: string | null; test_account: boolean;
  }[];
}

const number = new Intl.NumberFormat('es-CL');
const percent = new Intl.NumberFormat('es-CL', { style: 'percent', maximumFractionDigits: 1 });
const shortDate = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const activityDate = new Intl.DateTimeFormat('es-CL', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Santiago' });
const ratio = (value: number, total: number) => total ? percent.format(value / total) : '—';

export default function AdminDashboard() {
  const [collection, setCollection] = useState('');
  const [days, setDays] = useState(7);
  const [includeTest, setIncludeTest] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [report, setReport] = useState<Report | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'denied' | 'error'>('loading');

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setStatus('loading');
      setReport(null);
      try {
        const { data, error } = await supabase.rpc('admin_metrics', {
          collection_key: collection || null, report_days: days, include_test: includeTest,
        }).abortSignal(controller.signal);
        if (controller.signal.aborted) return;
        if (error || !data) {
          setStatus(error?.code === '42501' ? 'denied' : 'error');
          return;
        }
        setReport(data as Report);
        setStatus('ready');
      } catch {
        if (!controller.signal.aborted) setStatus('error');
      }
    }
    void load();
    return () => controller.abort();
  }, [collection, days, includeTest, attempt]);

  const summary = report?.summary;
  const maxPacks = Math.max(1, ...(report?.daily.map(day => day.packs) ?? []));

  return (
    <main className={styles.panel}>
      <header className={styles.header}>
        <h1>Administración</h1>
        <a href="#/inicio">Volver a Inicio</a>
      </header>
      {status === 'loading' && <p role="status">Cargando métricas…</p>}
      {status === 'denied' && <p role="alert">Tu cuenta no tiene acceso al panel de administración.</p>}
      {status === 'error' && <div role="alert">
        <p>No pudimos cargar las métricas.</p>
        <button onClick={() => setAttempt(value => value + 1)}>Reintentar</button>
      </div>}
      {status === 'ready' && report && summary && <>
        <div className={styles.filters}>
          <label>Colección
            <select value={collection || report.collection || ''} onChange={e => setCollection(e.target.value)}>
              {report.collections.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
          <label>Período de aperturas
            <select value={days} onChange={e => setDays(Number(e.target.value))}>
              {[7, 30, 90].map(value => <option key={value} value={value}>Últimos {value} días</option>)}
            </select>
          </label>
          <label className={styles.check}>
            <input type="checkbox" checked={includeTest} onChange={e => setIncludeTest(e.target.checked)} />
            Incluir cuenta de prueba
          </label>
        </div>
        <section aria-labelledby="overview">
          <h2 id="overview">Resumen</h2>
          <dl className={styles.metrics}>
            <Metric label="Abrieron sobres en 3 días o más" value={ratio(summary.regular, summary.members)} detail={`${summary.regular} de ${summary.members} miembros en los últimos 7 días`} />
            <Metric label="Miembros con aperturas" value={number.format(summary.active)} detail={`De ${summary.members} miembros, en el período`} />
            <Metric label="Sobres abiertos" value={number.format(report.packs)} detail={`Últimos ${days} días`} />
            <Metric label="Sobres con cartas nuevas" value={ratio(report.packs_with_discovery, report.packs_with_results)} detail={`${report.packs_with_discovery} de ${report.packs_with_results} sobres con resultados registrados`} />
            <Metric label="Cartas repetidas" value={ratio(report.duplicates, report.draws)} detail={`${report.duplicates} de ${report.draws} cartas obtenidas en el período`} />
            <Metric label="Progreso medio actual" value={ratio(summary.avg_unique, report.cards)} detail={`${summary.completed} colecciones completas · ${summary.started} miembros con cartas`} />
          </dl>
        </section>
        <div className={styles.charts}>
          <section className={styles.card} aria-labelledby="pack-activity">
            <h2 id="pack-activity">Aperturas por día</h2>
            {report.packs ? <>
              <div className={styles.bars} aria-hidden="true">
                {report.daily.map(day => <span key={day.day} title={`${day.day} · ${day.packs} sobres`}
                  style={{ height: `max(2px, ${day.packs / maxPacks * 100}%)` }} />)}
              </div>
              <p>{shortDate.format(new Date(report.daily[0].day))} – {shortDate.format(new Date(report.daily.at(-1)!.day))} · Chile</p>
              <details>
                <summary>Ver cifras por día</summary>
                <dl className={styles.figures}>
                  {report.daily.map(day => <div key={day.day}><dt>{shortDate.format(new Date(day.day))}</dt><dd>{day.packs}</dd></div>)}
                </dl>
              </details>
            </> : <p>Sin aperturas en este período.</p>}
          </section>
          <section className={styles.card} aria-labelledby="rarity">
            <h2 id="rarity">Rarezas obtenidas</h2>
            {report.rarities.length ? <dl className={styles.figures}>
              {report.rarities.map(item => <div key={item.category}><dt>{item.category}</dt><dd>{item.copies} · {ratio(item.copies, report.draws)}</dd></div>)}
            </dl> : <p>Sin resultados de sobres en este período.</p>}
          </section>
        </div>
        <section aria-labelledby="players">
          <h2 id="players">Usuarios y ranking</h2>
          {report.users.length ? <div className={styles.table} role="region" aria-label="Usuarios y ranking" tabIndex={0}>
            <table>
              <thead><tr><th scope="col">Puesto</th><th scope="col">Usuario</th><th scope="col">Cartas únicas</th><th scope="col">Copias extra</th><th scope="col">Sobres del período</th><th scope="col">Última apertura</th></tr></thead>
              <tbody>{report.users.map(user => <tr key={user.id}>
                <td>{user.position ?? '—'}</td>
                <th scope="row">{user.name}{user.test_account && ' (prueba)'}<small>{user.email}</small></th>
                <td>{user.unique_cards} / {report.cards}</td>
                <td>{user.total_cards - user.unique_cards}</td>
                <td>{user.packs_opened}</td>
                <td>{user.last_opened ? activityDate.format(new Date(user.last_opened)) : 'Sin aperturas'}</td>
              </tr>)}</tbody>
            </table>
          </div> : <p>Esta colección aún no tiene usuarios incluidos en el informe.</p>}
        </section>
      </>}
    </main>
  );
}

function Metric({ label, value, detail }: { label: string; value: string; detail: string }) {
  return <div className={styles.card}><dt>{label}</dt><dd>{value}<small>{detail}</small></dd></div>;
}
