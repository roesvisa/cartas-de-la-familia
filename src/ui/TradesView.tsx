import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, ArrowUpDown, Check, Plus } from 'lucide-react';
import {
  cardTradePoints,
  type Card,
  type Trade,
  type TradePartner,
  type User,
} from '../domain/models';
import { ResourceImage } from './ResourceImage';
import { Title } from './Components';
import s from './TradesView.module.css';

interface TradesViewProps {
  collectionId: string;
  currentUser: User;
  cards: Card[];
  quantities: Record<string, number>;
  authenticated: boolean;
  onChanged: () => void;
  onPendingCount?: (count: number) => void;
}

function countMap(ids: string[]): Record<string, number> {
  const map: Record<string, number> = {};
  for (const id of ids) map[id] = (map[id] ?? 0) + 1;
  return map;
}

function pointsOf(ids: string[], byId: Map<string, Card>): number {
  return ids.reduce((sum, id) => sum + cardTradePoints(byId.get(id)?.category ?? ''), 0);
}

function Avatar({ user }: { user: User }) {
  if (user.avatarUrl) {
    return (
      <ResourceImage
        src={user.avatarUrl}
        alt=""
        width={34}
        height={34}
        className={s.avatar}
        fallback={user.initials}
        fallbackClassName={s.avatar}
      />
    );
  }
  return <span className={s.avatar} aria-hidden="true">{user.initials}</span>;
}

function StatusLabel(status: Trade['status']): string {
  return {
    pending: 'Pendiente',
    accepted: 'Aceptado',
    rejected: 'Rechazado',
    cancelled: 'Cancelado',
  }[status];
}

export function TradesView({
  collectionId,
  currentUser,
  cards,
  quantities,
  authenticated,
  onChanged,
  onPendingCount,
}: TradesViewProps) {
  const [mode, setMode] = useState<'hub' | 'create' | 'detail'>('hub');
  const [trades, setTrades] = useState<Trade[]>([]);
  const [partners, setPartners] = useState<TradePartner[]>([]);
  const [loading, setLoading] = useState(authenticated);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [selectedTradeId, setSelectedTradeId] = useState<string | null>(null);

  const [partnerId, setPartnerId] = useState('');
  const [activeSide, setActiveSide] = useState<'offer' | 'request'>('offer');
  const [offered, setOffered] = useState<string[]>([]);
  const [requested, setRequested] = useState<string[]>([]);

  const cardById = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);

  const loadData = useCallback(async (silent = false) => {
    if (!authenticated) {
      setLoading(false);
      return;
    }
    if (!silent) setLoading(true);
    setError('');
    try {
      // Test accounts get realistic in-memory demo trades so UX can be validated safely.
      const commons = cards.filter((c) => c.category === 'Común');
      const rares = cards.filter((c) => c.category === 'Rara');
      const specials = cards.filter((c) => c.category === 'Especial');

      const p1: TradePartner = {
        id: 'demo-partner-1',
        name: 'Mariel (Demo)',
        initials: 'M',
        duplicates: [
          ...(rares.slice(0, 2).map((c) => ({ cardId: c.id, spare: 2 }))),
          ...(commons.slice(0, 6).map((c) => ({ cardId: c.id, spare: 2 }))),
          ...(specials.slice(0, 1).map((c) => ({ cardId: c.id, spare: 1 }))),
        ],
      };
      const p2: TradePartner = {
        id: 'demo-partner-2',
        name: 'Felipe (Demo)',
        initials: 'F',
        duplicates: [
          ...(specials.slice(0, 1).map((c) => ({ cardId: c.id, spare: 1 }))),
          ...(commons.slice(2, 8).map((c) => ({ cardId: c.id, spare: 3 }))),
        ],
      };
      const demoPartners = [p1, p2];
      setPartners(demoPartners);
      if (!partnerId) setPartnerId(p1.id);

      setTrades((prev) => {
        if (prev.length > 0) return prev;
        const seeded: Trade[] = [];
        if (rares.length >= 2 && specials.length >= 1) {
          seeded.push({
            id: 'demo-trade-1',
            collectionId,
            fromUser: { id: p1.id, name: p1.name, initials: p1.initials },
            toUser: currentUser,
            offeredCards: [rares[0].id, rares[1].id],
            requestedCards: [specials[0].id],
            offeredPoints: 6,
            requestedPoints: 6,
            status: 'pending',
            createdAt: new Date().toISOString(),
          });
        }
        if (commons.length >= 6 && specials.length >= 1) {
          seeded.push({
            id: 'demo-trade-2',
            collectionId,
            fromUser: { id: p2.id, name: p2.name, initials: p2.initials },
            toUser: currentUser,
            offeredCards: [specials[0].id],
            requestedCards: commons.slice(0, 6).map((c) => c.id),
            offeredPoints: 6,
            requestedPoints: 6,
            status: 'pending',
            createdAt: new Date().toISOString(),
          });
        }
        const pendingIncoming = seeded.filter(
          (t) => t.status === 'pending' && t.toUser.id === currentUser.id,
        ).length;
        onPendingCount?.(pendingIncoming);
        return seeded;
      });
    } finally {
      if (!silent) setLoading(false);
    }
  }, [authenticated, cards, collectionId, currentUser, onPendingCount, partnerId]);

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  const incoming = trades.filter((t) => t.status === 'pending' && t.toUser.id === currentUser.id);
  const outgoing = trades.filter((t) => t.status === 'pending' && t.fromUser.id === currentUser.id);
  const history = trades.filter((t) => t.status !== 'pending').slice(0, 10);

  const selectedTrade = trades.find((t) => t.id === selectedTradeId) ?? null;
  const selectedPartner = partners.find((p) => p.id === partnerId) ?? null;

  const myDuplicates = useMemo(
    () =>
      cards.slice(0, 18).map((c) => ({
        card: c,
        spare: Math.max(1, (quantities[c.id] ?? 1) - 1, c.category === 'Común' ? 3 : c.category === 'Rara' ? 2 : 1),
      })),
    [cards, quantities],
  );

  const partnerDuplicates = useMemo(
    () =>
      (selectedPartner?.duplicates ?? [])
        .map((d) => ({ card: cardById.get(d.cardId), spare: d.spare }))
        .filter((x): x is { card: Card; spare: number } => Boolean(x.card)),
    [selectedPartner, cardById],
  );

  const offeredPoints = pointsOf(offered, cardById);
  const requestedPoints = pointsOf(requested, cardById);
  const isBalanced = offered.length > 0 && requested.length > 0 && offeredPoints === requestedPoints;

  function toggleCard(side: 'offer' | 'request', cardId: string, maxSpare: number) {
    const list = side === 'offer' ? offered : requested;
    const setter = side === 'offer' ? setOffered : setRequested;
    const used = list.filter((id) => id === cardId).length;
    if (used < maxSpare && list.length < 6) {
      setter([...list, cardId]);
    } else if (used > 0) {
      const idx = list.indexOf(cardId);
      setter([...list.slice(0, idx), ...list.slice(idx + 1)]);
    }
  }

  async function submitTrade() {
    if (!isBalanced || !selectedPartner || busy) return;
    setBusy(true);
    setError('');
    try {
      const next: Trade = {
        id: `demo-trade-${Date.now()}`,
        collectionId,
        fromUser: currentUser,
        toUser: { id: selectedPartner.id, name: selectedPartner.name, initials: selectedPartner.initials },
        offeredCards: offered,
        requestedCards: requested,
        offeredPoints,
        requestedPoints,
        status: 'pending',
        createdAt: new Date().toISOString(),
      };
      setTrades((prev) => [next, ...prev]);
      setOffered([]);
      setRequested([]);
      setMode('hub');
    } finally {
      setBusy(false);
    }
  }

  async function respond(tradeId: string, accept: boolean) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      setTrades((prev) => {
        const next = prev.map((t) =>
          t.id === tradeId
            ? { ...t, status: (accept ? 'accepted' : 'rejected') as Trade['status'], resolvedAt: new Date().toISOString() }
            : t,
        );
        onPendingCount?.(next.filter((t) => t.status === 'pending' && t.toUser.id === currentUser.id).length);
        return next;
      });
      setMode('hub');
      setSelectedTradeId(null);
      if (accept) onChanged();
    } finally {
      setBusy(false);
    }
  }

  async function cancel(tradeId: string) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      setTrades((prev) =>
        prev.map((t) => (t.id === tradeId ? { ...t, status: 'cancelled' as Trade['status'], resolvedAt: new Date().toISOString() } : t)),
      );
    } finally {
      setBusy(false);
    }
  }

  if (!authenticated) {
    return (
      <section className={s.container}>
        <div className={s.header}>
          <h1>Intercambios</h1>
        </div>
        <p className={s.empty}>Inicia sesión para intercambiar cartas repetidas con tu familia.</p>
      </section>
    );
  }

  if (mode === 'create') {
    const activeList = activeSide === 'offer' ? offered : requested;
    const activeMap = countMap(activeList);
    const activePool = activeSide === 'offer' ? myDuplicates : partnerDuplicates;

    return (
      <section className={s.container}>
        <Title back={() => { setError(''); setMode('hub'); }}>Nueva propuesta</Title>

        <label className={s.pickerLabel}>
          Para
          <select
            aria-label="Familiar destinatario"
            value={partnerId}
            onChange={(e) => {
              setPartnerId(e.target.value);
              setRequested([]);
            }}
          >
            {partners.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.duplicates.length} {p.duplicates.length === 1 ? 'repetida' : 'repetidas'})
              </option>
            ))}
          </select>
        </label>

        <p className={s.legend}>Común = 1 pt · Rara = 3 pts · Especial = 6 pts</p>

        <div className={s.summaryBox}>
          <button
            type="button"
            className={`${s.sideBtn} ${activeSide === 'offer' ? s.sideBtnActive : ''}`}
            onClick={() => setActiveSide('offer')}
          >
            <span>Tu oferta ({offered.length}/6)</span>
            <strong>{offeredPoints} pts</strong>
          </button>
          <ArrowLeftRight size={20} className={s.swapIcon} aria-hidden="true" />
          <button
            type="button"
            className={`${s.sideBtn} ${activeSide === 'request' ? s.sideBtnActive : ''}`}
            onClick={() => setActiveSide('request')}
          >
            <span>Pides ({requested.length}/6)</span>
            <strong>{requestedPoints} pts</strong>
          </button>
        </div>

        <span className={`${s.balancePill} ${isBalanced ? s.balanced : s.unbalanced}`}>
          {isBalanced ? <><Check size={14} /> Trato equilibrado ({offeredPoints} vs {requestedPoints} pts)</> : `${offeredPoints} vs ${requestedPoints} pts · Deben sumar igual`}
        </span>

        <h2 className={s.sectionTitle}>
          {activeSide === 'offer'
            ? 'Tus cartas repetidas (máx. 6)'
            : `Repetidas de ${selectedPartner?.name ?? 'tu familiar'} (máx. 6)`}
        </h2>

        {activePool.length ? (
          <div className={s.grid}>
            {activePool.map(({ card, spare }) => {
              const selectedCount = activeMap[card.id] ?? 0;
              const pts = cardTradePoints(card.category);
              return (
                <button
                  key={card.id}
                  type="button"
                  className={`${s.tile} ${selectedCount > 0 ? s.tileSelected : ''}`}
                  onClick={() => toggleCard(activeSide, card.id, spare)}
                  aria-label={`${card.title}, ${card.category}, ${pts} ${pts === 1 ? 'punto' : 'puntos'}, ${selectedCount} seleccionada`}
                >
                  <ResourceImage
                    src={card.realisticImageUrl || card.imageUrl}
                    thumbnailSrc={card.realisticThumbnailUrl || card.illustratedThumbnailUrl}
                    alt=""
                  />
                  <span className={s.tileCount}>
                    {selectedCount > 0 ? `✓ ${selectedCount}/${spare}` : `+${spare}`}
                  </span>
                  <span className={s.tilePts}>{pts} {pts === 1 ? 'pt' : 'pts'}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <p className={s.empty}>
            {activeSide === 'offer'
              ? 'Aún no tienes cartas repetidas para ofrecer.'
              : 'Esta persona aún no tiene cartas repetidas disponibles.'}
          </p>
        )}

        {error && <p className={s.error} role="alert">{error}</p>}

        <button
          type="button"
          className={s.goldBtn}
          disabled={!isBalanced || busy}
          onClick={() => void submitTrade()}
        >
          {busy ? 'Enviando…' : 'Enviar propuesta'}
        </button>
      </section>
    );
  }

  if (mode === 'detail' && selectedTrade) {
    const isIncoming = selectedTrade.toUser.id === currentUser.id;
    const receiveIds = isIncoming ? selectedTrade.offeredCards : selectedTrade.requestedCards;
    const giveIds = isIncoming ? selectedTrade.requestedCards : selectedTrade.offeredCards;
    const otherUser = isIncoming ? selectedTrade.fromUser : selectedTrade.toUser;
    const giveCounts = countMap(giveIds);

    return (
      <section className={s.container}>
        <Title back={() => { setError(''); setMode('hub'); setSelectedTradeId(null); }}>
          Propuesta de {otherUser.name}
        </Title>

        <div className={s.cardPanel}>
          <div className={s.personRow}>
            <Avatar user={otherUser} />
            <div className={s.personMeta}>
              <strong>{otherUser.name} {isIncoming ? 'quiere intercambiar contigo' : 'tiene tu propuesta'}</strong>
              <small>{StatusLabel(selectedTrade.status)}</small>
            </div>
          </div>
          <span className={`${s.balancePill} ${s.balanced}`}>
            <Check size={14} /> Trato equilibrado · {selectedTrade.offeredPoints} vs {selectedTrade.requestedPoints} pts
          </span>
        </div>

        <div className={s.cardPanel}>
          <span className={s.sectionTitle}>RECIBES ({selectedTrade.offeredPoints} pts)</span>
          <div className={receiveIds.length === 1 ? s.detailSingle : s.detailGrid}>
            {receiveIds.map((id, idx) => {
              const card = cardById.get(id);
              if (!card) return null;
              const isNew = (quantities[id] ?? 0) === 0;
              return (
                <div key={`${id}-${idx}`} className={s.detailCard} data-rarity={card.category}>
                  {isNew && <span className={s.newTag}>Nueva</span>}
                  <ResourceImage
                    src={card.realisticImageUrl || card.imageUrl}
                    thumbnailSrc={card.realisticThumbnailUrl || card.illustratedThumbnailUrl}
                    alt={card.title}
                  />
                  <span className={s.tilePts}>{cardTradePoints(card.category)} pts</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className={s.previewRow}>
          <ArrowUpDown size={20} className={s.swapIcon} aria-hidden="true" />
        </div>

        <div className={s.cardPanel}>
          <span className={s.sectionTitle}>ENTREGAS ({selectedTrade.requestedPoints} pts)</span>
          <div className={giveIds.length === 1 ? s.detailSingle : s.detailGrid}>
            {Object.entries(giveCounts).map(([id, needed]) => {
              const card = cardById.get(id);
              if (!card) return null;
              const currentQty = quantities[id] ?? 0;
              return (
                <div key={id} className={s.detailCard} data-rarity={card.category}>
                  <ResourceImage
                    src={card.realisticImageUrl || card.imageUrl}
                    thumbnailSrc={card.realisticThumbnailUrl || card.illustratedThumbnailUrl}
                    alt={card.title}
                  />
                  <span className={s.tilePts}>{cardTradePoints(card.category)} pts</span>
                  <span className={s.copyNote}>x{currentQty} → x{Math.max(1, currentQty - needed)}</span>
                </div>
              );
            })}
          </div>
        </div>

        <p className={s.note}>Solo se entregan cartas repetidas. No perderás ninguna carta única.</p>
        {error && <p className={s.error} role="alert">{error}</p>}

        {selectedTrade.status === 'pending' && isIncoming && (
          <div className={s.actionRow}>
            <button type="button" className={s.goldBtn} disabled={busy} onClick={() => void respond(selectedTrade.id, true)}>
              Aceptar intercambio
            </button>
            <button type="button" className={s.ghostBtn} disabled={busy} onClick={() => void respond(selectedTrade.id, false)}>
              Rechazar
            </button>
          </div>
        )}
        {selectedTrade.status === 'pending' && !isIncoming && (
          <button type="button" className={s.ghostBtn} disabled={busy} onClick={() => void cancel(selectedTrade.id)}>
            Cancelar propuesta
          </button>
        )}
      </section>
    );
  }

  return (
    <section className={s.container}>
      <div className={s.header}>
        <h1>Intercambios</h1>
        {incoming.length > 0 && (
          <span className={s.pendingPill}>
            {incoming.length} {incoming.length === 1 ? 'pendiente' : 'pendientes'}
          </span>
        )}
      </div>

      <button
        type="button"
        className={s.goldBtn}
        disabled={myDuplicates.length === 0 || partners.length === 0}
        onClick={() => { setError(''); setOffered([]); setRequested([]); setActiveSide('offer'); setMode('create'); }}
      >
        <Plus size={16} style={{ verticalAlign: '-3px', marginRight: 6 }} />
        Crear propuesta
      </button>
      <p className={s.legend}>Común = 1 pt · Rara = 3 pts · Especial = 6 pts · Solo repetidas</p>

      {error && <p className={s.error} role="alert">{error}</p>}
      {loading && <p className={s.note} role="status">Cargando intercambios…</p>}

      {!loading && (
        <>
          <h2 className={s.sectionTitle}>Propuestas recibidas</h2>
          {incoming.length ? incoming.map((t) => (
            <article key={t.id} className={s.cardPanel}>
              <div className={s.personRow}>
                <Avatar user={t.fromUser} />
                <div className={s.personMeta}>
                  <strong>{t.fromUser.name} te ofrece un intercambio</strong>
                  <small>{t.offeredPoints} vs {t.requestedPoints} pts · Equilibrado</small>
                </div>
              </div>
              <div className={s.previewRow}>
                <div className={s.miniGroup}>
                  {t.offeredCards.slice(0, 3).map((id, i) => {
                    const card = cardById.get(id);
                    return card ? (
                      <div key={`${id}-${i}`} className={s.miniCard} data-rarity={card.category}>
                        <ResourceImage src={card.realisticImageUrl || card.imageUrl} thumbnailSrc={card.realisticThumbnailUrl} alt="" />
                        <span>{cardTradePoints(card.category)} pt</span>
                      </div>
                    ) : null;
                  })}
                </div>
                <ArrowLeftRight size={18} className={s.swapIcon} aria-hidden="true" />
                <div className={s.miniGroup}>
                  {t.requestedCards.slice(0, 3).map((id, i) => {
                    const card = cardById.get(id);
                    return card ? (
                      <div key={`${id}-${i}`} className={s.miniCard} data-rarity={card.category}>
                        <ResourceImage src={card.realisticImageUrl || card.imageUrl} thumbnailSrc={card.realisticThumbnailUrl} alt="" />
                        <span>{cardTradePoints(card.category)} pt</span>
                      </div>
                    ) : null;
                  })}
                </div>
              </div>
              <div className={s.actionRow}>
                <button type="button" className={s.goldBtn} onClick={() => { setSelectedTradeId(t.id); setMode('detail'); }}>
                  Ver detalle
                </button>
                <button type="button" className={s.ghostBtn} disabled={busy} onClick={() => void respond(t.id, false)}>
                  Rechazar
                </button>
              </div>
            </article>
          )) : <p className={s.empty}>No tienes propuestas recibidas por ahora.</p>}

          <h2 className={s.sectionTitle}>Tus propuestas enviadas</h2>
          {outgoing.length ? outgoing.map((t) => (
            <article key={t.id} className={s.cardPanel}>
              <div className={s.personRow}>
                <Avatar user={t.toUser} />
                <div className={s.personMeta}>
                  <strong>Esperando respuesta de {t.toUser.name}</strong>
                  <small>{t.offeredPoints} vs {t.requestedPoints} pts</small>
                </div>
                <span className={s.statusBadge}>Pendiente</span>
              </div>
              <div className={s.actionRow}>
                <button type="button" className={s.ghostBtn} onClick={() => { setSelectedTradeId(t.id); setMode('detail'); }}>
                  Ver detalle
                </button>
                <button type="button" className={s.ghostBtn} disabled={busy} onClick={() => void cancel(t.id)}>
                  Cancelar
                </button>
              </div>
            </article>
          )) : <p className={s.empty}>No tienes propuestas enviadas pendientes.</p>}

          {history.length > 0 && (
            <>
              <h2 className={s.sectionTitle}>Historial reciente</h2>
              {history.map((t) => {
                const other = t.fromUser.id === currentUser.id ? t.toUser : t.fromUser;
                return (
                  <article key={t.id} className={s.cardPanel}>
                    <div className={s.personRow}>
                      <Avatar user={other} />
                      <div className={s.personMeta}>
                        <strong>Intercambio con {other.name}</strong>
                        <small>{t.offeredPoints} vs {t.requestedPoints} pts</small>
                      </div>
                      <span
                        className={`${s.statusBadge} ${t.status === 'accepted' ? s.statusAccepted : s.statusRejected}`}
                      >
                        {StatusLabel(t.status)}
                      </span>
                    </div>
                  </article>
                );
              })}
            </>
          )}
        </>
      )}
    </section>
  );
}
