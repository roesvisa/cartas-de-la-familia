import { Eye, KeyRound } from 'lucide-react';
import { ResourceImage } from './ResourceImage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../data/supabaseClient';
import { useMetricsUpdates, useOnlineMembers } from './useMemberPresence';
import { isActivityToday } from './adminActivityDate';
import DailyOpeningsChart from './DailyOpeningsChart';
import MemberCardsDialog from './MemberCardsDialog';
import ResetAccessDialog from './ResetAccessDialog';
import styles from './AdminDashboard.module.css';

interface Report {
  collections: { id: string; name: string }[];
  collection: string | null;
  cards: number;
  summary: {
    members: number; active: number; regular: number; started: number;
    completed: number; active_week: number; avg_unique: number;
    trades_enabled?: number;
  };
  birthday?: {
    total_cards: number;
    active_today?: boolean;
    members_total: number;
    members_opened: number;
    claims: { user_id: string; name: string; card_id: string; claimed_at: string }[];
  } | null;
  packs: number;
  packs_with_results: number;
  packs_with_discovery: number;
  draws: number;
  duplicates: number;
  rarities: { category: string; copies: number }[];
  daily: { day: string; packs: number }[];
  users: {
    id: string; name: string; initials?: string | null; avatar_url?: string | null;
    email: string | null; position: number | null;
    unique_cards: number; total_cards: number; packs_opened: number;
    packs_available?: number;
    next_pack_at?: string | null;
    active_days: number; last_opened: string | null; last_entered: string | null;
    birthday_opened_at?: string | null;
    trades_enabled?: boolean;
    trades_updated_at?: string | null;
  }[];
}

const number = new Intl.NumberFormat('es-CL');
const percent = new Intl.NumberFormat('es-CL', { style: 'percent', maximumFractionDigits: 1 });
const shortDate = new Intl.DateTimeFormat('es-CL', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const activityDate = new Intl.DateTimeFormat('es-CL', { dateStyle: 'short', timeZone: 'America/Santiago' });
const activityTime = new Intl.DateTimeFormat('es-CL', { timeStyle: 'short', timeZone: 'America/Santiago' });
const ratio = (value: number, total: number) => total ? percent.format(value / total) : '—';

type ColumnKey = 'position' | 'user' | 'cards' | 'packs' | 'nextPack' | 'lastOpened' | 'lastEntered' | 'trades' | 'birthday' | 'actions';
const DEFAULT_COL_ORDER: ColumnKey[] = ['position', 'user', 'cards', 'packs', 'nextPack', 'lastOpened', 'lastEntered', 'trades', 'birthday', 'actions'];
const COL_ORDER_KEY = 'admin-table-col-order-v1';

function loadColOrder(): ColumnKey[] {
  try {
    const raw = localStorage.getItem(COL_ORDER_KEY);
    if (!raw) return DEFAULT_COL_ORDER;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return DEFAULT_COL_ORDER;
    const valid = parsed.filter((k): k is ColumnKey => DEFAULT_COL_ORDER.includes(k as ColumnKey));
    const missing = DEFAULT_COL_ORDER.filter(k => !valid.includes(k));
    return [...valid, ...missing];
  } catch {
    return DEFAULT_COL_ORDER;
  }
}

function formatTimeUntil(targetIso: string | null | undefined, available: number, now: Date): string {
  if (available >= 3) return 'Lleno';
  if (!targetIso) return '—';
  const diffMs = Date.parse(targetIso) - now.getTime();
  if (Number.isNaN(diffMs)) return '—';
  if (diffMs <= 0) return 'Listo';
  const totalMinutes = Math.ceil(diffMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0) return `${hours} h ${minutes} m`;
  return `${minutes} m`;
}

export default function AdminDashboard() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const refresh = () => setNow(new Date());
    const timer = window.setInterval(refresh, 30_000);
    window.addEventListener('focus', refresh);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, []);
  const [collection, setCollection] = useState('');
  const [days, setDays] = useState(7);
  const [member, setMember] = useState<Report['users'][number] | null>(null);
  const [target, setTarget] = useState<Report['users'][number] | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [report, setReport] = useState<Report | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'denied' | 'error'>('loading');
  const [visibleCols, setVisibleCols] = useState({
    cards: true,
    packs: true,
    nextPack: true,
    lastOpened: true,
    lastEntered: true,
    trades: true,
  });
  const [birthdayOverride, setBirthdayOverride] = useState<boolean | null>(null);
  const [colOrder, setColOrder] = useState<ColumnKey[]>(loadColOrder);
  const [dragCol, setDragCol] = useState<ColumnKey | null>(null);
  const [dragOverCol, setDragOverCol] = useState<ColumnKey | null>(null);

  function reorderCol(from: ColumnKey, to: ColumnKey) {
    if (from === to) return;
    setColOrder(prev => {
      const next = [...prev];
      const fromIdx = next.indexOf(from);
      const toIdx = next.indexOf(to);
      if (fromIdx === -1 || toIdx === -1) return prev;
      next.splice(fromIdx, 1);
      next.splice(toIdx, 0, from);
      try { localStorage.setItem(COL_ORDER_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }
  const activeRequest = useRef<AbortController | null>(null);
  const latest = useRef({ collection, days });
  latest.current = { collection, days };

  const fetchMetrics = useCallback(async (silent: boolean) => {
    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;
    if (!silent) {
      setStatus('loading');
      setReport(null);
    }
    try {
      const { data, error } = await supabase.rpc('admin_metrics', {
        collection_key: latest.current.collection || null,
        report_days: latest.current.days,
        include_test: true,
      }).abortSignal(controller.signal);
      if (controller.signal.aborted) return;
      if (error || !data) {
        if (!silent) setStatus(error?.code === '42501' ? 'denied' : 'error');
        return;
      }
      setReport(data as Report);
      setStatus('ready');
    } catch {
      if (!controller.signal.aborted && !silent) setStatus('error');
    }
  }, []);

  useEffect(() => {
    void fetchMetrics(false);
    return () => activeRequest.current?.abort();
  }, [collection, days, attempt, fetchMetrics]);

  const silentRefresh = useCallback(() => {
    if (document.visibilityState === 'visible') void fetchMetrics(true);
  }, [fetchMetrics]);

  useMetricsUpdates(status === 'ready', silentRefresh);

  useEffect(() => {
    if (status !== 'ready') return;
    const timer = window.setInterval(silentRefresh, 10_000);
    window.addEventListener('focus', silentRefresh);
    document.addEventListener('visibilitychange', silentRefresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', silentRefresh);
      document.removeEventListener('visibilitychange', silentRefresh);
    };
  }, [status, silentRefresh]);

  const summary = report?.summary;
  const onlineUsers = useOnlineMembers(status === 'ready');
  const birthdayActiveToday = Boolean(report?.birthday?.active_today);
  const showBirthdayCol = Boolean(report?.birthday) && (birthdayOverride ?? birthdayActiveToday);
  const hasTrades = report?.collection === 'familia-2026' || report?.collection === 'naviweed';
  const showTradesCol = hasTrades && visibleCols.trades;
  const tradesEnabledCount = summary?.trades_enabled ?? report?.users.filter(u => u.trades_enabled).length ?? 0;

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
        </div>
        <section aria-labelledby="overview">
          <h2 id="overview">Resumen</h2>
          <dl className={styles.metrics}>
            <Metric label="Abrieron sobres en 3 días o más"
              description="Porcentaje de miembros que abrieron al menos un sobre en tres o más días distintos durante los últimos siete días."
              example="Si baja del 50 % al 25 %, revisa si el cambio coincide con una mayor proporción de sobres sin cartas nuevas." value={ratio(summary.regular, summary.members)} detail={`${summary.regular} de ${summary.members} miembros en los últimos 7 días`} />
            <Metric label="Miembros con aperturas"
              description="Cantidad de personas distintas que abrieron al menos un sobre durante el período seleccionado."
              example="Si abren 4 de 10 miembros, pregunta a quienes aún no abren si tuvieron problemas para encontrar el sobre." value={number.format(summary.active)} detail={`De ${summary.members} miembros, en el período`} />
            <Metric label="Sobres abiertos"
              description="Número total de sobres abiertos en el período. Una persona puede abrir varios."
              example="Si se abren 30 sobres entre 5 personas, el promedio es de 6 sobres por persona activa." value={number.format(report.packs)} detail={`Últimos ${days} días`} />
            <Metric label="Sobres con cartas nuevas"
              description="Porcentaje de sobres con resultados registrados que incluyeron al menos una carta que su propietario aún no tenía."
              example="Si solo 2 de 10 sobres traen una carta nueva, comprueba si quienes los abren ya están cerca de completar su colección." value={ratio(report.packs_with_discovery, report.packs_with_results)} detail={`${report.packs_with_discovery} de ${report.packs_with_results} sobres con resultados registrados`} />
            <Metric label="Cartas repetidas"
              description="Porcentaje de cartas extraídas en el período que ya estaban en el inventario de quien las recibió en el momento de la apertura."
              example="Si 18 de 30 cartas son repetidas, compara ese 60 % con el avance de los jugadores para investigar dónde baja la novedad." value={ratio(report.duplicates, report.draws)} detail={`${report.duplicates} de ${report.draws} cartas obtenidas en el período`} />
            <Metric label="Progreso medio actual"
              description="Promedio del porcentaje de cartas distintas que posee cada miembro incluido. Se calcula con el inventario actual, aunque cambies el período."
              example="Si el promedio es 70 %, revisa si la mayoría está cerca de ese avance o si unos pocos coleccionistas completos elevan la cifra." value={ratio(summary.avg_unique, report.cards)} detail={`${summary.completed} colecciones completas · ${summary.started} miembros con cartas`} />
            {hasTrades && <Metric label="Intercambios activos"
              description="Cantidad y porcentaje de miembros de la colección que ya activaron su participación en intercambios."
              example="Permite saber cuántos ya pueden aparecer en Personas y recibir propuestas de intercambio."
              value={ratio(tradesEnabledCount, summary.members)}
              detail={`${tradesEnabledCount} de ${summary.members} miembros`} />}
            {report.birthday && <Metric label="Abrieron sobre de cumpleaños"
              description="Cantidad y porcentaje de miembros de la colección que ya abrieron el sobre sorpresa de cumpleaños."
              example="No incluye la cuenta de pruebas. Permite seguir cuántos ya descubrieron el regalo especial."
              value={ratio(report.birthday.members_opened, report.birthday.members_total)}
              detail={`${report.birthday.members_opened} de ${report.birthday.members_total} miembros`} />}
          </dl>
        </section>
        <div className={styles.charts}>
          <section className={styles.card} aria-labelledby="pack-activity">
            <div className={styles.cardHeading}>
              <h2 id="pack-activity">Aperturas por día</h2>
              <MetricHelp label="Aperturas por día"
                description="Cuenta los sobres abiertos por fecha en el horario de Chile. Incluye los días con cero aperturas."
                example="Si hay picos el fin de semana, prueba enviar una invitación un sábado y observa cuántos abren su primer sobre." />
            </div>
            {report.daily.length ? <>
              <DailyOpeningsChart days={report.daily} />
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
            <div className={styles.cardHeading}>
              <h2 id="rarity">Rarezas obtenidas</h2>
              <MetricHelp label="Rarezas obtenidas"
                description="Muestra cuántas cartas de cada rareza salieron en el período y qué porcentaje representan de las cartas registradas. Incluye repetidas."
                example="Si salen pocas Especiales, compara la proporción observada con la esperada cuando hayas acumulado suficientes aperturas." />
            </div>
            {report.rarities.length ? <dl className={styles.figures}>
              {report.rarities.map(item => <div key={item.category}><dt>{item.category}</dt><dd>{item.copies} · {ratio(item.copies, report.draws)}</dd></div>)}
            </dl> : <p>Sin resultados de sobres en este período.</p>}
          </section>
        </div>
        <section aria-labelledby="players">
          <div className={styles.tableToolbar}>
            <h2 id="players">Usuarios y ranking</h2>
            <details className={styles.columnMenu}>
              <summary>Columnas</summary>
              <div className={styles.columnOptions}>
                <label>
                  <input
                    type="checkbox"
                    checked={visibleCols.cards}
                    onChange={e => setVisibleCols(c => ({ ...c, cards: e.target.checked }))}
                  />
                  Cartas
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={visibleCols.packs}
                    onChange={e => setVisibleCols(c => ({ ...c, packs: e.target.checked }))}
                  />
                  Sobres
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={visibleCols.nextPack}
                    onChange={e => setVisibleCols(c => ({ ...c, nextPack: e.target.checked }))}
                  />
                  Próximo sobre
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={visibleCols.lastOpened}
                    onChange={e => setVisibleCols(c => ({ ...c, lastOpened: e.target.checked }))}
                  />
                  Última apertura
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={visibleCols.lastEntered}
                    onChange={e => setVisibleCols(c => ({ ...c, lastEntered: e.target.checked }))}
                  />
                  Última entrada
                </label>
                {hasTrades && (
                  <label>
                    <input
                      type="checkbox"
                      checked={visibleCols.trades}
                      onChange={e => setVisibleCols(c => ({ ...c, trades: e.target.checked }))}
                    />
                    Intercambios
                  </label>
                )}
                {report.birthday && (
                  <label>
                    <input
                      type="checkbox"
                      checked={showBirthdayCol}
                      onChange={e => setBirthdayOverride(e.target.checked)}
                    />
                    Cumpleaños
                  </label>
                )}
              </div>
            </details>
          </div>
          {report.users.length ? (() => {
            const visibleColumnKeys = colOrder.filter(key => {
              if (key === 'cards') return visibleCols.cards;
              if (key === 'packs') return visibleCols.packs;
              if (key === 'nextPack') return visibleCols.nextPack;
              if (key === 'lastOpened') return visibleCols.lastOpened;
              if (key === 'lastEntered') return visibleCols.lastEntered;
              if (key === 'trades') return showTradesCol;
              if (key === 'birthday') return showBirthdayCol;
              return true;
            });

            const renderHeader = (key: ColumnKey) => {
              const isNum = key === 'cards' || key === 'packs' || key === 'nextPack';
              const dragProps = {
                draggable: true,
                onDragStart: (e: React.DragEvent) => {
                  setDragCol(key);
                  e.dataTransfer.effectAllowed = 'move';
                },
                onDragOver: (e: React.DragEvent) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dragOverCol !== key) setDragOverCol(key);
                },
                onDragLeave: () => {
                  if (dragOverCol === key) setDragOverCol(null);
                },
                onDrop: (e: React.DragEvent) => {
                  e.preventDefault();
                  if (dragCol) reorderCol(dragCol, key);
                  setDragCol(null);
                  setDragOverCol(null);
                },
                onDragEnd: () => {
                  setDragCol(null);
                  setDragOverCol(null);
                },
              };
              const cls = `${styles.draggableTh} ${isNum ? styles.numCol : ''} ${dragOverCol === key && dragCol !== key ? styles.colDragOver : ''}`.trim();
              const label = {
                position: 'Puesto',
                user: 'Usuario',
                cards: <span className={styles.headerTooltip} tabIndex={0} data-tooltip="Únicas - Repetidas">Cartas</span>,
                packs: <span className={styles.headerTooltip} tabIndex={0} data-tooltip="Abiertos - Disponibles">Sobres</span>,
                nextPack: 'Próximo sobre',
                lastOpened: 'Última apertura',
                lastEntered: 'Última entrada',
                trades: 'Intercambios',
                birthday: 'Cumpleaños',
                actions: 'Acceso',
              }[key];
              return <th key={key} scope="col" className={cls} {...dragProps}>{label}</th>;
            };

            const renderCell = (key: ColumnKey, user: Report['users'][number]) => {
              switch (key) {
                case 'position':
                  return <td key={key}>{user.position ?? '—'}</td>;
                case 'user':
                  return (
                    <th key={key} scope="row">
                      <span className={styles.memberCell}>
                        <span className={styles.avatarWrap}>
                          <ResourceImage
                            src={user.avatar_url ?? undefined}
                            alt=""
                            width={28}
                            height={28}
                            className={styles.memberAvatar}
                            fallback={user.initials || user.name.slice(0, 2).toUpperCase()}
                            fallbackClassName={styles.memberAvatarFallback}
                          />
                          <span
                            className={`${styles.presenceDot} ${onlineUsers.has(user.id) ? styles.presenceOnline : styles.presenceOffline}`}
                            title={onlineUsers.has(user.id) ? 'En línea' : 'Desconectado'}
                            aria-label={onlineUsers.has(user.id) ? 'En línea' : 'Desconectado'}
                            role="img"
                          />
                        </span>
                        <span>{user.name}</span>
                      </span>
                    </th>
                  );
                case 'cards':
                  return <td key={key} className={`${styles.numCol} ${report.cards > 0 && user.unique_cards === report.cards ? styles.positive : ''}`.trim()}>{user.unique_cards} - {user.total_cards - user.unique_cards}</td>;
                case 'packs':
                  return <td key={key} className={styles.numCol}>{user.packs_opened} - {user.packs_available ?? 0}</td>;
                case 'nextPack':
                  return <td key={key} className={`${styles.numCol} ${(user.packs_available ?? 0) >= 3 ? styles.mutedCell : ''}`.trim()}>{formatTimeUntil(user.next_pack_at, user.packs_available ?? 0, now)}</td>;
                case 'lastOpened':
                  return <td key={key}>{user.last_opened ? <ActivityTimestamp value={user.last_opened} now={now} /> : 'Sin aperturas'}</td>;
                case 'lastEntered':
                  return <td key={key}>{user.last_entered ? <ActivityTimestamp value={user.last_entered} now={now} /> : 'Sin registro'}</td>;
                case 'trades':
                  return (
                    <td key={key} className={user.trades_enabled ? styles.positive : styles.mutedCell}>
                      {user.trades_enabled
                        ? (user.trades_updated_at
                          ? <span className={styles.activityTimestamp} title={`Activado el ${activityDate.format(new Date(user.trades_updated_at))} ${activityTime.format(new Date(user.trades_updated_at))}`}>
                              <span>Activo</span>
                              <span>{activityDate.format(new Date(user.trades_updated_at))}</span>
                            </span>
                          : 'Activo')
                        : 'Sin activar'}
                    </td>
                  );
                case 'birthday':
                  return <td key={key}>{user.birthday_opened_at ? <ActivityTimestamp value={user.birthday_opened_at} now={now} /> : 'Pendiente'}</td>;
                case 'actions':
                  return (
                    <td key={key}><div className={styles.memberActions}>
                      <button
                        type="button"
                        className={styles.iconAction}
                        aria-label="Ver detalles"
                        data-tooltip="Ver detalles"
                        onClick={() => setMember(user)}
                      ><Eye size={18} aria-hidden="true" /></button>
                      <button
                        type="button"
                        className={styles.iconAction}
                        aria-label="Restablecer acceso"
                        data-tooltip="Restablecer acceso"
                        onClick={() => setTarget(user)}
                      ><KeyRound size={18} aria-hidden="true" /></button>
                    </div></td>
                  );
              }
            };

            return (
              <div className={styles.table} role="region" aria-label="Usuarios y ranking" tabIndex={0}>
                <table>
                  <thead><tr>{visibleColumnKeys.map(renderHeader)}</tr></thead>
                  <tbody>{report.users.map(user => <tr key={user.id}>{visibleColumnKeys.map(key => renderCell(key, user))}</tr>)}</tbody>
                </table>
              </div>
            );
          })() : <p>Esta colección aún no tiene usuarios incluidos en el informe.</p>}
        </section>
      </>}
      {member && report?.collection && <MemberCardsDialog userId={member.id} name={member.name}
        collectionId={report.collection} onClose={() => setMember(null)} />}
      {target && report?.collection && <ResetAccessDialog userId={target.id} name={target.name}
        collectionId={report.collection} onClose={() => setTarget(null)} />}
    </main>
  );
}

interface MetricHelpProps {
  label: string;
  description: string;
  example: string;
}

function MetricHelp({ label, description, example }: MetricHelpProps) {
  return <details className={styles.help}>
    <summary aria-label={`Información sobre ${label}`}>i</summary>
    <div className={styles.helpContent}>
      <p>{description}</p>
      <p><strong>Ejemplo de uso</strong> {example}</p>
    </div>
  </details>;
}

function Metric({ label, value, detail, description, example }: MetricHelpProps & { value: string; detail: string }) {
  return <div className={styles.card}>
    <dt className={styles.cardHeading}>
      <span>{label}</span>
      <MetricHelp label={label} description={description} example={example} />
    </dt>
    <dd>{value}<small>{detail}</small></dd>
  </div>;
}

function ActivityTimestamp({ value, now }: { value: string; now: Date }) {
  const date = new Date(value);
  return <time dateTime={value} className={`${styles.activityTimestamp} ${isActivityToday(value, now) ? styles.positive : ''}`}>
    <span>{activityDate.format(date)}</span>
    <span>{activityTime.format(date)}</span>
  </time>;
}
