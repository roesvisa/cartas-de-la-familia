import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeftRight, Bell, Check, ChevronDown, Inbox, Send, Sparkles } from 'lucide-react';
import { supabase } from '../data/supabaseClient';
import type { Card, Trade, TradePartner, User } from '../domain/models';
import { CardBack } from './CardBack';
import { PhysicalCard } from './PhysicalCard';
import { ResourceImage } from './ResourceImage';
import { visualRarity } from './cardVisualConfig';
import { useTheme } from '../theme/ThemeProvider';
import { notifyMetricsChanged, useMetricsUpdates } from './useMemberPresence';
import s from './TradeMvpView.module.css';

type Partner = TradePartner & { needs: string[] };
type State = { enabled: boolean; watchIds: string[]; availableCardIds: string[] };
type Tab = 'missing' | 'people' | 'requests';
type SheetState = { cardId: string; partnerId: string | null; giveId: string | null };
type RevealPhase = 'exchange' | 'toast' | 'faceDown' | 'flipping' | 'revealed';
type RevealState = { card: Card; partnerName: string; ackTradeId?: string; phase: RevealPhase };

interface Props {
  collectionId: string;
  currentUser: User;
  cards: Card[];
  quantities: Record<string, number>;
  authenticated: boolean;
  onChanged: () => void;
  onPendingCount?: (count: number) => void;
}

export function tradeChoices(card: Card, partners: Partner[], cards: Card[], quantities: Record<string, number>, availableCardIds: string[]) {
  const mine = cards.filter(c => c.category === card.category && (quantities[c.id] ?? 0) >= 2);
  const available = partners.filter(p => p.duplicates.some(d => d.cardId === card.id && d.spare > 0));
  return {
    available: availableCardIds.includes(card.id),
    matches: available
      .map(p => ({ partner: p, give: mine.filter(c => p.needs.includes(c.id)) }))
      .filter(x => x.give.length > 0),
  };
}

export function unseenAcceptedTrades(trades: Trade[], userId: string): Trade[] {
  return trades.filter(t => t.status === 'accepted' && t.fromUser.id === userId && !t.fromSeenAt);
}

function shortName(name: string): string {
  return name.trim().split(/\s+/)[0] || name;
}

function statusText(t: Trade): string {
  if (t.status === 'accepted') return 'Completado';
  if (t.status === 'rejected') return 'Rechazado';
  if (t.status === 'cancelled' && t.resolutionReason === 'expired') return 'Venció';
  if (t.status === 'cancelled' && t.resolutionReason === 'unavailable') return 'Ya no hay copias disponibles';
  if (t.status === 'cancelled' && t.resolutionReason === 'participation_disabled') return 'Participación desactivada';
  if (t.status === 'cancelled') return 'Cancelado';
  return 'Pendiente';
}

function historyDateLabel(t: Trade): string {
  const iso = t.resolvedAt || t.createdAt;
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('es-CL', { day: 'numeric', month: 'short' });
}

function ChampagneFlute({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 40 68" className={className} fill="none" aria-hidden="true">
      <path d="M13 6h14l-2 26a5 5 0 0 1-5 4.5A5 5 0 0 1 15 32L13 6Z" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M14.4 17h11.2l-1.2 14.2a4.4 4.4 0 0 1-4.4 4 4.4 4.4 0 0 1-4.4-4L14.4 17Z" fill="currentColor" fillOpacity="0.45" />
      <path d="M20 36.5V58M12 60h16" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

function HandSilhouette({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 64 44" className={className} fill="currentColor" aria-hidden="true">
      <path d="M22 4c2.2 0 4 1.8 4 4v12h3V6c0-2.2 1.8-4 4-4s4 1.8 4 4v14h3V9c0-2.2 1.8-4 4-4s4 1.8 4 4v15l3-2c1.8-1.2 4.3-.7 5.5 1.1 1.2 1.8.7 4.3-1.1 5.5l-12.5 8.5C41.7 40.3 37.8 42 33.8 42H24c-6.6 0-12-5.4-12-12V16c0-2.2 1.8-4 4-4s4 1.8 4 4v4h2V8c0-2.2 1.8-4 4-4z" />
    </svg>
  );
}

function VeiledCardFace({
  card,
  compact = false,
  partners,
}: {
  card: Card;
  compact?: boolean;
  partners?: User[];
}) {
  const rarity = visualRarity(card.category);
  if (compact) {
    return (
      <span className={s.veiledCard} data-rarity={rarity} style={{ padding: 3 }}>
        <span className={s.veiledBody} aria-hidden="true" />
      </span>
    );
  }
  const hasOverflow = Boolean(partners && partners.length > 4);
  const visiblePartners = partners ? (hasOverflow ? partners.slice(0, 3) : partners) : [];
  return (
    <span className={s.veiledCard} data-rarity={rarity}>
      <span className={s.veiledBody}>
        <span className={s.veiledCenter}>
          <strong className={s.veiledNumber}>{card.number}</strong>
          <span className={s.veiledRarityCenter}>{card.category}</span>
        </span>
        {partners && partners.length > 0 && (
          <span className={s.cardAvatars} aria-hidden="true">
            {visiblePartners.map(partner => (
              <Avatar key={partner.id} user={partner} className={s.cardAvatar} />
            ))}
            {hasOverflow && <span className={`${s.cardAvatar} ${s.cardAvatarMore}`}>+4</span>}
          </span>
        )}
      </span>
    </span>
  );
}

function rarityPlural(category: string): string {
  const rarity = visualRarity(category);
  if (rarity === 'rare') return 'Raras';
  if (rarity === 'special') return 'Especiales';
  return 'Comunes';
}

function expiryLabel(expiresAt?: string | null): string {
  if (!expiresAt) return 'Vence en 48 h';
  const diffMs = new Date(expiresAt).getTime() - Date.now();
  if (Number.isNaN(diffMs)) return 'Vence en 48 h';
  if (diffMs <= 0) return 'Vencida';
  const mins = Math.ceil(diffMs / 60_000);
  if (mins < 60) return `Vence en ${mins} min`;
  const hours = Math.round(diffMs / 3_600_000);
  if (hours <= 72) return `Vence en ${hours} h`;
  return `Vence el ${new Date(expiresAt).toLocaleDateString('es-CL', { day: 'numeric', month: 'short' })}`;
}

function Avatar({ user, className }: { user: User; className: string }) {
  return (
    <span className={className} aria-hidden="true">
      {user.avatarUrl ? <img src={user.avatarUrl} alt="" /> : user.initials}
    </span>
  );
}

export function TradeMvpView({ collectionId, currentUser, cards, quantities, authenticated, onChanged, onPendingCount }: Props) {
  const theme = useTheme();
  const isNewYear = theme === 'anio-nuevo';
  const [state, setState] = useState<State | null>(null);
  const [partners, setPartners] = useState<Partner[]>([]);
  const [trades, setTrades] = useState<Trade[]>([]);
  const [tab, setTab] = useState<Tab>('missing');
  const [expandedPersonId, setExpandedPersonId] = useState<string | null>(null);
  const [sheet, setSheet] = useState<SheetState | null>(null);
  const [reveal, setReveal] = useState<RevealState | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const sheetDialogRef = useRef<HTMLDialogElement>(null);
  const sheetFooterRef = useRef<HTMLDivElement>(null);
  const revealDialogRef = useRef<HTMLDialogElement>(null);

  const byId = useMemo(() => new Map(cards.map(c => [c.id, c])), [cards]);

  const load = useCallback(async (quiet = false) => {
    if (!authenticated) { setLoading(false); return; }
    if (!quiet) setLoading(true);
    try {
      const [st, people, proposals] = await Promise.all([
        supabase.rpc('trade_mvp_state', { cid: collectionId }),
        supabase.rpc('trade_partners', { cid: collectionId }),
        supabase.rpc('list_trades', { cid: collectionId }),
      ]);
      if (st.error || people.error || proposals.error) throw new Error('No pudimos cargar los intercambios.');
      setState(st.data as State);
      setPartners(Array.isArray(people.data) ? people.data as Partner[] : []);
      const next = Array.isArray(proposals.data) ? proposals.data as Trade[] : [];
      setTrades(next);
      onPendingCount?.(next.filter(t => t.status === 'pending' && t.toUser.id === currentUser.id).length);
      setError('');
    } catch {
      if (!quiet) setError('No pudimos cargar los intercambios. Inténtalo nuevamente.');
    } finally {
      if (!quiet) setLoading(false);
    }
  }, [authenticated, collectionId, currentUser.id, onPendingCount]);

  useEffect(() => { void load(); }, [load]);
  useMetricsUpdates(authenticated, () => { void load(true); });

  useEffect(() => {
    const dialog = sheetDialogRef.current;
    if (!dialog) return;
    if (sheet) {
      if (!dialog.open) {
        if (typeof dialog.showModal === 'function') dialog.showModal();
        else dialog.setAttribute('open', '');
      }
    } else if (dialog.open) {
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
    }
  }, [sheet]);

  useEffect(() => {
    const dialog = revealDialogRef.current;
    if (!dialog) return;
    if (reveal) {
      if (!dialog.open) {
        if (typeof dialog.showModal === 'function') dialog.showModal();
        else dialog.setAttribute('open', '');
      }
    } else if (dialog.open) {
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
    }
  }, [reveal]);

  useEffect(() => {
    if (!reveal) return;
    const src = reveal.card.realisticImageUrl || reveal.card.imageUrl;
    if (src && typeof Image !== 'undefined') {
      const preload = new Image();
      preload.src = src;
    }
  }, [reveal?.card.id]);

  useEffect(() => {
    if (!reveal || (reveal.phase !== 'exchange' && reveal.phase !== 'toast' && reveal.phase !== 'flipping')) return;
    const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const nextPhase: RevealPhase =
      reveal.phase === 'exchange'
        ? (isNewYear && !reduced ? 'toast' : 'faceDown')
        : reveal.phase === 'toast'
          ? 'faceDown'
          : 'revealed';
    const delay = reduced ? 0 : reveal.phase === 'exchange' ? 2600 : reveal.phase === 'toast' ? 2200 : 880;
    const timer = window.setTimeout(
      () => setReveal(prev => (prev && prev.phase === reveal.phase ? { ...prev, phase: nextPhase } : prev)),
      delay,
    );
    return () => window.clearTimeout(timer);
  }, [reveal, isNewYear]);

  function startReveal(card: Card, partnerName: string, ackTradeId?: string) {
    const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    setReveal({ card, partnerName, ackTradeId, phase: reduced ? 'faceDown' : 'exchange' });
  }

  const missing = useMemo(() => cards.filter(c => (quantities[c.id] ?? 0) === 0), [cards, quantities]);
  const ownedCount = cards.length - missing.length;
  const spareCount = useMemo(
    () => cards.reduce((acc, c) => acc + Math.max(0, (quantities[c.id] ?? 0) - 1), 0),
    [cards, quantities],
  );
  const choices = useMemo(
    () => new Map(missing.map(c => [c.id, tradeChoices(c, partners, cards, quantities, state?.availableCardIds ?? [])])),
    [missing, partners, cards, quantities, state?.availableCardIds],
  );
  const ready = missing.filter(c => (choices.get(c.id)?.matches.length ?? 0) > 0);
  const waiting = missing.filter(c => (choices.get(c.id)?.matches.length ?? 0) === 0);
  const watchedReady = ready.filter(c => state?.watchIds.includes(c.id));
  const incoming = trades.filter(t => t.status === 'pending' && t.toUser.id === currentUser.id);
  const outgoing = trades.filter(t => t.status === 'pending' && t.fromUser.id === currentUser.id);
  const history = trades.filter(t => t.status !== 'pending');
  const acceptedUnread = unseenAcceptedTrades(trades, currentUser.id);

  const incomingGroups = useMemo(() => {
    const grouped = new Map<string, Trade[]>();
    for (const trade of incoming) {
      const requestedId = trade.requestedCards[0] ?? 'unknown';
      const list = grouped.get(requestedId) ?? [];
      list.push(trade);
      grouped.set(requestedId, list);
    }
    return [...grouped.entries()].map(([requestedCardId, offers]) => ({
      requestedCardId,
      card: byId.get(requestedCardId) ?? null,
      offers,
      peopleCount: new Set(offers.map(o => o.fromUser.id)).size,
    }));
  }, [incoming, byId]);

  const personRows = useMemo(() => {
    return partners
      .map(partner => {
        const matches = missing
          .map(card => {
            const match = choices.get(card.id)?.matches.find(x => x.partner.id === partner.id);
            return match ? { card, give: match.give } : null;
          })
          .filter((x): x is { card: Card; give: Card[] } => x !== null);
        return {
          partner,
          matches,
          helpCount: new Set(matches.flatMap(m => m.give.map(g => g.id))).size,
        };
      })
      .sort((a, b) => b.matches.length - a.matches.length || a.partner.name.localeCompare(b.partner.name, 'es'));
  }, [partners, missing, choices]);

  const hasPendingProposal = useCallback(
    (partnerId: string, giveCardId: string, getCardId: string) => outgoing.some(
      t => t.toUser.id === partnerId && t.offeredCards[0] === giveCardId && t.requestedCards[0] === getCardId,
    ),
    [outgoing],
  );

  async function mutate(fn: () => PromiseLike<{ error: { message: string } | null; data: unknown }>, after?: () => void): Promise<{ ok: boolean; data: unknown }> {
    if (busy) return { ok: false, data: null };
    setBusy(true);
    setError('');
    try {
      const result = await fn();
      if (result.error) { setError(result.error.message); return { ok: false, data: null }; }
      after?.();
      notifyMetricsChanged();
      window.dispatchEvent(new Event('trade-mvp-updated'));
      await load(true);
      return { ok: true, data: result.data };
    } catch {
      setError('No pudimos completar la acción. Inténtalo de nuevo.');
      return { ok: false, data: null };
    } finally {
      setBusy(false);
    }
  }

  async function closeReveal() {
    const current = reveal;
    setReveal(null);
    if (current?.ackTradeId) {
      await mutate(() => supabase.rpc('ack_trade_mvp_acceptance', { tid: current.ackTradeId! }), onChanged);
    }
  }

  function openSheet(cardId: string, preferredPartnerId: string | null = null) {
    const info = choices.get(cardId);
    if (!info || info.matches.length === 0) return;
    const match = (preferredPartnerId && info.matches.find(m => m.partner.id === preferredPartnerId)) || info.matches[0];
    setSheet({ cardId, partnerId: match.partner.id, giveId: match.give[0]?.id ?? null });
  }

  if (!authenticated) {
    return (
      <section className={s.container}>
        <header className={s.header}><div className={s.headerTitle}><h1>Intercambios</h1></div></header>
        <p className={s.subtitle}>Inicia sesión para ver tus cartas.</p>
      </section>
    );
  }

  if (loading) {
    return (
      <section className={s.container}>
        <header className={s.header}><div className={s.headerTitle}><h1>Intercambios</h1></div></header>
        <p role="status" className={s.subtitle}>Cargando…</p>
      </section>
    );
  }

  const sheetCard = sheet ? byId.get(sheet.cardId) ?? null : null;
  const sheetChoices = sheetCard ? choices.get(sheetCard.id) ?? null : null;
  const activeMatch = sheetChoices && sheet
    ? sheetChoices.matches.find(m => m.partner.id === sheet.partnerId) ?? sheetChoices.matches[0] ?? null
    : null;
  const activeGive = activeMatch && sheet
    ? activeMatch.give.find(g => g.id === sheet.giveId) ?? activeMatch.give[0] ?? null
    : null;
  const duplicatePending = Boolean(
    sheetCard && activeMatch && activeGive && hasPendingProposal(activeMatch.partner.id, activeGive.id, sheetCard.id),
  );

  return (
    <section className={s.container}>
      <header className={s.header}>
        <div className={s.headerTitle}>
          <h1>Intercambios</h1>
          <p className={s.subtitle}>
            {cards.length > 0 && missing.length === 0
              ? `Álbum completo · ${cards.length} / ${cards.length}`
              : `${ownedCount} / ${cards.length} cartas · ${spareCount} ${spareCount === 1 ? 'repetida' : 'repetidas'}`}
          </p>
        </div>
        <button
          type="button"
          className={`${s.statusPill} ${state?.enabled ? '' : s.statusPillOff}`}
          disabled={busy}
          onClick={() => void mutate(() => supabase.rpc('set_trade_mvp_participation', { cid: collectionId, value: !state?.enabled }), () => setSheet(null))}
          aria-label={state?.enabled ? 'Participación activa. Toca para pausar' : 'Participación pausada. Toca para activar'}
        >
          <span className={s.statusDot} aria-hidden="true" />
          {state?.enabled ? 'Activo' : 'Pausado'}
        </button>
      </header>

      {error && <p className={s.error} role="alert">{error}</p>}

      {acceptedUnread.length > 0 && (() => {
        const firstAccepted = acceptedUnread[0];
        const receivedCard = byId.get(firstAccepted.requestedCards[0]);
        return (
          <button
            type="button"
            className={s.bannerGold}
            disabled={busy}
            onClick={() => {
              if (receivedCard) {
                startReveal(receivedCard, shortName(firstAccepted.toUser.name), firstAccepted.id);
              } else {
                void mutate(() => supabase.rpc('ack_trade_mvp_acceptance', { tid: firstAccepted.id }), onChanged);
              }
            }}
          >
            <span className={s.bannerIcon} aria-hidden="true"><Sparkles size={18} /></span>
            <span className={s.bannerBody}>
              <strong>¡Intercambio aceptado!</strong>
            </span>
            <span className={s.bannerCta}>Revelar</span>
          </button>
        );
      })()}

      {!state?.enabled ? (
        <div className={s.panel}>
          <span className={s.panelIcon} aria-hidden="true"><ArrowLeftRight size={22} /></span>
          <h2>Intercambia con tu familia</h2>
          <p>Al activar intercambios, otras cuentas de esta prueba podrán encontrar tus repetidas y enviarte propuestas. Tú eliges con quién cambiar y siempre decides si aceptas. Conservarás una copia de cada carta.</p>
          <button
            type="button"
            className={s.primary}
            disabled={busy}
            onClick={() => void mutate(() => supabase.rpc('set_trade_mvp_participation', { cid: collectionId, value: true }))}
          >
            Activar intercambios
          </button>
        </div>
      ) : (
        <>
          <div className={s.tabs} role="tablist" aria-label="Vistas de intercambios">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'missing'}
              className={`${s.tab} ${tab === 'missing' ? s.tabActive : ''}`}
              onClick={() => setTab('missing')}
            >
              Faltantes
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'people'}
              className={`${s.tab} ${tab === 'people' ? s.tabActive : ''}`}
              onClick={() => setTab('people')}
            >
              Personas
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'requests'}
              className={`${s.tab} ${tab === 'requests' ? s.tabActive : ''}`}
              onClick={() => setTab('requests')}
            >
              Propuestas{incoming.length > 0 && <span className={s.tabBadge}>{incoming.length}</span>}
            </button>
          </div>

          {tab === 'missing' && (
            <>
              {watchedReady.length > 0 && (
                <div className={s.notice} role="status">
                  <Bell size={17} aria-hidden="true" />
                  <span>
                    {watchedReady.length === 1
                      ? `Ya puedes intercambiar la carta N.º ${watchedReady[0].number}`
                      : `Tienes ${watchedReady.length} cartas prioritarias disponibles`}
                  </span>
                </div>
              )}

              {missing.length > 0 ? (
                <>
                  {ready.length > 0 && (
                    <>
                      <div className={s.sectionHeader}>
                        <h2>Elige la carta que te falta</h2>
                      </div>
                      <div className={s.vitrina}>
                        {ready.map(card => {
                          const info = choices.get(card.id);
                          const matches = info?.matches ?? [];
                          return (
                            <article className={s.vitrinaItem} key={card.id}>
                              <button
                                type="button"
                                className={s.vitrinaButton}
                                aria-label={`Ver intercambios para ${card.title}`}
                                onClick={() => openSheet(card.id)}
                              >
                                <VeiledCardFace card={card} partners={matches.map(m => m.partner)} />
                              </button>
                            </article>
                          );
                        })}
                      </div>
                    </>
                  )}

                  {waiting.length > 0 && (
                    <>
                      <div className={s.sectionHeader}>
                        <h2>Aún no puedes intercambiar</h2>
                      </div>
                      <div className={s.openList}>
                        {waiting.map(card => {
                          const info = choices.get(card.id);
                          const watching = state.watchIds.includes(card.id);
                          return (
                            <article className={s.waitRow} key={card.id}>
                              <div className={s.waitThumb} aria-hidden="true">
                                <VeiledCardFace card={card} compact />
                              </div>
                              <div className={s.waitText}>
                                <strong>N.º {card.number} · {card.title}</strong>
                                <span>
                                  {info?.available
                                    ? `Ya tienen tus ${rarityPlural(card.category)}`
                                    : 'Nadie la tiene repetida'}
                                </span>
                              </div>
                              <button
                                type="button"
                                className={`${s.watchInline} ${watching ? s.watchOn : ''}`}
                                disabled={busy}
                                aria-pressed={watching}
                                aria-label={`${watching ? 'Dejar de avisarme por' : 'Avisarme por'} ${card.title}`}
                                onClick={() => void mutate(() => supabase.rpc('set_trade_mvp_watch', { cid: collectionId, card_key: card.id, value: !watching }))}
                              >
                                <Bell size={17} fill={watching ? 'currentColor' : 'none'} />
                              </button>
                            </article>
                          );
                        })}
                      </div>
                    </>
                  )}
                </>
              ) : (
                <div className={s.panel}>
                  <span className={s.panelIcon} aria-hidden="true"><Sparkles size={22} /></span>
                  <h2>¡Colección completa!</h2>
                  <p>Ya tienes todas las cartas de esta colección. La opción de ayudar a otros llegará en una próxima versión.</p>
                </div>
              )}
            </>
          )}

          {tab === 'people' && (
            <>
              {personRows.length > 0 ? (
                <div className={s.peopleList}>
                  {personRows.map(({ partner, matches, helpCount }) => {
                    const hasMatches = matches.length > 0;
                    const expanded = hasMatches && matches.length > 1 && expandedPersonId === partner.id;
                    const handleRowClick = () => {
                      if (!hasMatches) return;
                      if (matches.length === 1) {
                        openSheet(matches[0].card.id, partner.id);
                      } else {
                        setExpandedPersonId(prev => (prev === partner.id ? null : partner.id));
                      }
                    };
                    return (
                      <article className={s.personBlock} key={partner.id}>
                        {hasMatches ? (
                          <button
                            type="button"
                            className={s.personRow}
                            aria-expanded={matches.length > 1 ? expanded : undefined}
                            aria-label={`${matches.length === 1 ? 'Proponer cambio con' : 'Ver cartas compatibles con'} ${partner.name}`}
                            onClick={handleRowClick}
                          >
                            <Avatar user={partner} className={s.avatar} />
                            <span className={s.personMeta}>
                              <strong>{partner.name}</strong>
                              <span className={s.matchText}>
                                {matches.length} {matches.length === 1 ? 'cambio' : 'cambios'} · puedes darle {helpCount}
                              </span>
                              <span className={s.personPreviewStrip} aria-hidden="true">
                                {matches.slice(0, 3).map(({ card }) => (
                                  <span key={card.id} className={s.personPreviewThumb}>
                                    <VeiledCardFace card={card} compact />
                                  </span>
                                ))}
                              </span>
                            </span>
                            <span className={s.proposeChip}>
                              {matches.length === 1 ? 'Proponer' : expanded ? 'Ocultar' : 'Ver cartas'}
                            </span>
                          </button>
                        ) : (
                          <div className={`${s.personRow} ${s.personRowStatic}`}>
                            <Avatar user={partner} className={s.avatar} />
                            <div className={s.personMeta}>
                              <strong>{partner.name}</strong>
                              <span>Al día contigo</span>
                            </div>
                          </div>
                        )}
                        {expanded && (
                          <div className={s.personCardsDrawer}>
                            {matches.map(({ card, give }) => (
                              <button
                                key={card.id}
                                type="button"
                                className={s.personCardPick}
                                onClick={() => openSheet(card.id, partner.id)}
                              >
                                <span className={s.personCardPickThumb} aria-hidden="true">
                                  <VeiledCardFace card={card} compact />
                                </span>
                                <span className={s.personCardPickText}>
                                  <strong>N.º {card.number} · {card.title}</strong>
                                  <span>{card.category} · {give.length} {give.length === 1 ? 'repetida sirve' : 'repetidas sirven'}</span>
                                </span>
                                <span className={s.personCardPickCta}>Elegir</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              ) : (
                <p className={s.emptyLine}>Todavía no hay otras personas participando en esta prueba.</p>
              )}
            </>
          )}

          {tab === 'requests' && (
            <>
              <div className={s.sectionHeader}><h2>Recibidas</h2></div>
              {incomingGroups.length > 0 ? incomingGroups.map(group => {
                const requested = group.card;
                return (
                  <article className={s.groupCard} key={group.requestedCardId}>
                    <div className={s.groupHeader}>
                      {requested?.realisticThumbnailUrl || requested?.imageUrl ? (
                        <ResourceImage className={s.ownedThumb} src={requested.realisticThumbnailUrl || requested.imageUrl} alt="" />
                      ) : (
                        <div className={s.pairThumb} aria-hidden="true">
                          <span className={s.cardBackFrame} data-rarity={requested ? visualRarity(requested.category) : 'common'}><CardBack /></span>
                        </div>
                      )}
                      <div className={s.groupMeta}>
                        <small>Te piden</small>
                        <strong>{requested ? `N.º ${requested.number} · ${requested.title}` : 'Carta'}</strong>
                        <span className={s.groupSummary}>
                          {group.offers.length === 1
                            ? `1 oferta · ${shortName(group.offers[0].fromUser.name)}`
                            : `${group.offers.length} ofertas · ${group.peopleCount} ${group.peopleCount === 1 ? 'persona' : 'personas'}`}
                        </span>
                      </div>
                    </div>
                    <div className={s.optionList}>
                      {group.offers.map((t, index) => {
                        const offered = byId.get(t.offeredCards[0]);
                        const optionLetter = String.fromCharCode(65 + index);
                        const single = group.offers.length === 1;
                        return (
                          <div className={`${s.optionItem} ${single ? s.optionItemSingle : ''}`} key={t.id}>
                            <div className={s.optionTop}>
                              <div className={s.pairThumb} aria-hidden="true">
                                {offered ? (
                                  <VeiledCardFace card={offered} compact />
                                ) : (
                                  <span className={s.cardBackFrame} data-rarity="common"><CardBack /></span>
                                )}
                              </div>
                              <div className={s.optionText}>
                                {single
                                  ? <span className={s.optionEyebrow}>Te ofrecen</span>
                                  : <span className={s.optionBadge}>Opción {optionLetter}</span>}
                                <strong>{offered ? `N.º ${offered.number} · ${offered.title}` : 'Carta'}</strong>
                                <span>{single ? expiryLabel(t.expiresAt) : `De ${shortName(t.fromUser.name)} · ${expiryLabel(t.expiresAt)}`}</span>
                              </div>
                            </div>
                            <div className={s.actions}>
                              <button
                                type="button"
                                className={s.primary}
                                disabled={busy}
                                aria-label={`Aceptar y revelar ${offered ? `N.º ${offered.number}` : 'carta'} de ${shortName(t.fromUser.name)}`}
                                onClick={async () => {
                                  const res = await mutate(() => supabase.rpc('respond_trade', { tid: t.id, accept: true }), onChanged);
                                  const payload = (res.data ?? null) as { status?: string; reason?: string } | null;
                                  if (!res.ok) return;
                                  if (payload?.status === 'accepted' && offered) {
                                    startReveal(offered, shortName(t.fromUser.name));
                                    return;
                                  }
                                  if (payload?.status === 'cancelled') {
                                    setError(
                                      payload.reason === 'expired'
                                        ? 'Esta propuesta venció y no se intercambió ninguna carta.'
                                        : 'No se completó el intercambio: ya tienes esa carta o ya no quedan copias repetidas disponibles.',
                                    );
                                  }
                                }}
                              >
                                <Check size={16} /> Aceptar y revelar
                              </button>
                              <button
                                type="button"
                                className={s.secondary}
                                disabled={busy}
                                aria-label={`Rechazar oferta ${offered ? `N.º ${offered.number}` : ''} de ${shortName(t.fromUser.name)}`}
                                onClick={() => void mutate(() => supabase.rpc('respond_trade', { tid: t.id, accept: false }))}
                              >
                                Rechazar
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </article>
                );
              }) : (
                <div className={s.emptyState}>
                  <span className={s.emptyIcon} aria-hidden="true"><Inbox size={18} /></span>
                  <div className={s.emptyCopy}>
                    <strong>Todo al día</strong>
                    <span>Cuando alguien quiera una repetida tuya, aparecerá aquí.</span>
                  </div>
                </div>
              )}

              <div className={s.sectionHeader}><h2>Enviadas</h2></div>
              {outgoing.length > 0 ? outgoing.map(t => {
                const get = byId.get(t.requestedCards[0]);
                const give = byId.get(t.offeredCards[0]);
                return (
                  <article className={s.outgoingRow} key={t.id}>
                    <Avatar user={t.toUser} className={s.avatar} />
                    <div className={s.personMeta}>
                      <strong>{give ? give.title : 'Carta'} → {get ? get.title : 'Carta'}</strong>
                      <span>Para {shortName(t.toUser.name)} · {expiryLabel(t.expiresAt)}</span>
                    </div>
                    <button
                      type="button"
                      className={s.dangerText}
                      disabled={busy}
                      aria-label={`Cancelar propuesta ${give ? `N.º ${give.number}` : ''} por ${get ? `N.º ${get.number}` : ''} a ${shortName(t.toUser.name)}`}
                      onClick={() => void mutate(() => supabase.rpc('cancel_trade', { tid: t.id }))}
                    >
                      Cancelar
                    </button>
                  </article>
                );
              }) : (
                <div className={s.emptyState}>
                  <span className={s.emptyIcon} aria-hidden="true"><Send size={18} /></span>
                  <div className={s.emptyCopy}>
                    <strong>Sin envíos pendientes</strong>
                    <span>Elige una faltante para proponer un cambio.</span>
                  </div>
                  <button type="button" className={s.emptyAction} onClick={() => setTab('missing')}>
                    Ver faltantes
                  </button>
                </div>
              )}

              {history.length > 0 && (
                <details className={s.historyAccordion}>
                  <summary className={s.historySummary}>
                    <span className={s.historySummaryLeft}>
                      Historial
                      <span className={s.historyCount}>{history.length}</span>
                    </span>
                    <ChevronDown size={18} className={s.historyChevron} aria-hidden="true" />
                  </summary>
                  <div className={`${s.openList} ${s.historyBody}`}>
                    {history.map(t => {
                      const incomingHistory = t.toUser.id === currentUser.id;
                      const other = incomingHistory ? t.fromUser : t.toUser;
                      const get = byId.get(incomingHistory ? t.offeredCards[0] : t.requestedCards[0]);
                      return (
                        <article className={s.historyRow} key={t.id}>
                          <div className={s.historyMain}>
                            <span>
                              <strong>{shortName(other.name)}</strong> · {get ? `N.º ${get.number} (${get.title})` : 'Carta'}
                            </span>
                            <span className={s.historyDate}>{historyDateLabel(t)}</span>
                          </div>
                          <span className={t.status === 'accepted' ? s.statusDone : s.statusMuted}>{statusText(t)}</span>
                        </article>
                      );
                    })}
                  </div>
                </details>
              )}
            </>
          )}
        </>
      )}

      {/* Mesa de intercambio: bottom sheet en capa superior */}
      {sheet && sheetCard && activeMatch && activeGive && (
        <dialog
          ref={sheetDialogRef}
          className={s.sheetDialog}
          aria-label="Mesa de intercambio"
          onCancel={e => { e.preventDefault(); setSheet(null); }}
          onClick={e => { if (e.target === e.currentTarget) setSheet(null); }}
        >
          <div className={s.sheetInner}>
            <div className={s.sheetHandle} aria-hidden="true" />
            <div className={s.sheetHead}>
              <span className={s.sheetEyebrow}>Mesa de intercambio</span>
              <button type="button" className={s.closeBtn} onClick={() => setSheet(null)}>Cerrar</button>
            </div>

            <div className={s.receiveBox}>
              <div className={s.receiveThumb} aria-hidden="true">
                <VeiledCardFace card={sheetCard} compact />
              </div>
              <div className={s.receiveText}>
                <small>Recibes · {sheetCard.category}</small>
                <strong>N.º {sheetCard.number} · {sheetCard.title}</strong>
                <span>Su arte se revela cuando acepten el cambio.</span>
              </div>
            </div>

            <div className={s.fieldBlock}>
              <div className={s.fieldHead}>
                <strong>¿Con quién cambias?</strong>
                <span>{sheetChoices?.matches.length === 1 ? 'Única coincidencia' : `${sheetChoices?.matches.length ?? 0} compatibles`}</span>
              </div>
              <div className={s.chipStrip}>
                {sheetChoices?.matches.map(m => (
                  <button
                    key={m.partner.id}
                    type="button"
                    className={`${s.partnerChip} ${m.partner.id === activeMatch.partner.id ? s.partnerChipActive : ''}`}
                    onClick={() => setSheet({ cardId: sheetCard.id, partnerId: m.partner.id, giveId: m.give[0]?.id ?? null })}
                  >
                    <Avatar user={m.partner} className={s.miniAvatar} />
                    <span>{shortName(m.partner.name)}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className={s.fieldBlock}>
              <div className={s.fieldHead}>
                <strong>Elige tu repetida</strong>
                <span>
                  {activeMatch.give.length === 1
                    ? `1 que le falta a ${shortName(activeMatch.partner.name)}`
                    : `${activeMatch.give.length} que le faltan a ${shortName(activeMatch.partner.name)}`}
                </span>
              </div>
              <div className={s.giveStrip}>
                {activeMatch.give.map(card => {
                  const selected = card.id === activeGive.id;
                  const sent = hasPendingProposal(activeMatch.partner.id, card.id, sheetCard.id);
                  return (
                    <button
                      key={card.id}
                      type="button"
                      className={`${s.giveOption} ${selected ? s.giveOptionActive : ''}`}
                      onClick={() => {
                        setSheet({ cardId: sheetCard.id, partnerId: activeMatch.partner.id, giveId: card.id });
                        const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
                        window.requestAnimationFrame(() => {
                          sheetFooterRef.current?.scrollIntoView?.({
                            behavior: reduced ? 'auto' : 'smooth',
                            block: 'end',
                          });
                        });
                      }}
                    >
                      <span className={s.giveArtWrap}>
                        {card.realisticThumbnailUrl || card.imageUrl
                          ? <ResourceImage src={card.realisticThumbnailUrl || card.imageUrl} alt="" />
                          : <CardBack />}
                        {sent && <span className={s.sentTag}>Enviada</span>}
                        <span className={s.qtyTag}>×{quantities[card.id] ?? 0}</span>
                      </span>
                      <strong>{card.title}</strong>
                      <small className={sent ? s.sentNote : undefined}>
                        {sent ? 'Ya propuesta' : `N.º ${card.number}`}
                      </small>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className={s.sheetFooter} ref={sheetFooterRef}>
              <p className={s.sheetFootnote}>
                {duplicatePending
                  ? `Ya le enviaste esta misma propuesta a ${shortName(activeMatch.partner.name)}. Espera su respuesta o cancélala en Propuestas.`
                  : 'Ninguno tiene la carta que recibe · Conservas 1 copia · Vence en 48 h'}
              </p>
              <button
                type="button"
                className={s.primary}
                disabled={busy || duplicatePending}
                onClick={() => void mutate(
                  () => supabase.rpc('create_trade', {
                    cid: collectionId,
                    to_uid: activeMatch.partner.id,
                    offered: [activeGive.id],
                    requested: [sheetCard.id],
                  }),
                  () => { setSheet(null); setTab('requests'); },
                )}
              >
                {duplicatePending ? 'Propuesta ya enviada' : `Proponer cambio a ${shortName(activeMatch.partner.name)}`}
              </button>
            </div>
          </div>
        </dialog>
      )}

      {/* Escena limpia de intercambio y revelación con volteo */}
      {reveal && (
        <dialog
          ref={revealDialogRef}
          className={s.revealDialog}
          aria-label="Intercambio completado"
          onCancel={e => { e.preventDefault(); if (reveal.phase === 'revealed') void closeReveal(); }}
        >
          <div className={s.revealInner}>
            {reveal.phase === 'exchange' && (
              <>
                <div className={s.revealHead}>
                  <span>Intercambiando con {reveal.partnerName}</span>
                  <h2>¡Cambio en curso!</h2>
                </div>
                <div className={s.swapStage} role="img" aria-label={`Intercambiando una carta con ${reveal.partnerName}`}>
                  <div className={s.swapMidLine} />
                  <span className={`${s.swapCardSlotLeft} ${s.cardBackFrame}`} data-rarity={visualRarity(reveal.card.category)}>
                    <CardBack />
                  </span>
                  <span className={`${s.swapCardSlotRight} ${s.cardBackFrame}`} data-rarity={visualRarity(reveal.card.category)}>
                    <CardBack />
                  </span>
                  <HandSilhouette className={s.swapHandTop} />
                  <HandSilhouette className={s.swapHandBottom} />
                </div>
                <button
                  type="button"
                  className={s.textButton}
                  onClick={() => setReveal(prev => (prev ? { ...prev, phase: 'faceDown' } : prev))}
                >
                  Saltar animación
                </button>
              </>
            )}

            {reveal.phase === 'toast' && (
              <>
                <div className={s.toastStage} role="status" aria-label="¡Feliz 2027!">
                  <div className={s.toastPair}>
                    <div className={s.toastActorLeft}>
                      <ChampagneFlute className={s.toastFlute} />
                      <HandSilhouette className={s.toastHand} />
                    </div>
                    <div className={s.toastActorRight}>
                      <ChampagneFlute className={s.toastFlute} />
                      <HandSilhouette className={s.toastHand} />
                    </div>
                    <Sparkles className={s.toastSpark} aria-hidden="true" />
                  </div>
                  <p className={s.toastMessage}>¡Feliz 2027!</p>
                </div>
                <button
                  type="button"
                  className={s.textButton}
                  onClick={() => setReveal(prev => (prev ? { ...prev, phase: 'faceDown' } : prev))}
                >
                  Saltar animación
                </button>
              </>
            )}

            {(reveal.phase === 'faceDown' || reveal.phase === 'flipping') && (
              <>
                <div className={s.revealHead}>
                  <span>¡Intercambio completado!</span>
                  <h2>{reveal.phase === 'flipping' ? `N.º ${reveal.card.number} · ${reveal.card.title}` : `Recibiste una carta de ${reveal.partnerName}`}</h2>
                </div>
                <div className={s.flipStage}>
                  <button
                    type="button"
                    className={s.flipButton}
                    aria-label="Voltear la carta recibida"
                    onClick={() => {
                      if (reveal.phase !== 'faceDown') return;
                      const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
                      setReveal(prev => (prev ? { ...prev, phase: reduced ? 'revealed' : 'flipping' } : prev));
                    }}
                  >
                    <span className={`${s.flipActor} ${reveal.phase === 'flipping' ? s.flipActorTurning : ''}`}>
                      <span className={`${s.flipFace} ${s.cardBackFrame}`} data-rarity={visualRarity(reveal.card.category)}>
                        <CardBack />
                        {reveal.phase === 'faceDown' && <span className={s.faceDownLabel}>Toca para voltear</span>}
                      </span>
                      <span className={`${s.flipFace} ${s.flipFaceFront}`} data-rarity={visualRarity(reveal.card.category)}>
                        <ResourceImage
                          src={reveal.card.realisticImageUrl || reveal.card.imageUrl}
                          style={{ objectPosition: reveal.card.realisticImagePosition ?? 'center' }}
                          alt={reveal.card.title}
                        />
                        <span className={s.flipSheen} aria-hidden="true" />
                      </span>
                    </span>
                  </button>
                </div>
              </>
            )}

            {reveal.phase === 'revealed' && (
              <>
                <div className={s.revealHead}>
                  <h2>¡Intercambio completado!</h2>
                </div>
                <div className={s.revealCardSlot}>
                  <PhysicalCard card={reveal.card} quantity={1} eager />
                </div>
                <p className={s.revealHint}>Ya está guardada en tu álbum · Desliza para girarla</p>
                <button type="button" className={s.primary} disabled={busy} onClick={() => void closeReveal()}>
                  Continuar
                </button>
              </>
            )}
          </div>
        </dialog>
      )}
    </section>
  );
}
