import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowLeftRight, Bell, Check, ChevronRight } from 'lucide-react';
import { supabase } from '../data/supabaseClient';
import type { Card, Trade, TradePartner, User } from '../domain/models';
import { notifyMetricsChanged, useMetricsUpdates } from './useMemberPresence';
import s from './TradeMvpView.module.css';

type Partner = TradePartner & { needs: string[] };
type State = { enabled: boolean; watchIds: string[]; availableCardIds: string[] };
type Step = 'list' | 'people' | 'give' | 'review' | 'requests';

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
    matches: available.map(p => ({ partner: p, give: mine.filter(c => p.needs.includes(c.id)) }))
      .filter(x => x.give.length > 0),
  };
}

export function unseenAcceptedTrades(trades: Trade[], userId: string): Trade[] {
  return trades.filter(t => t.status === 'accepted' && t.fromUser.id === userId && !t.fromSeenAt);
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

export function TradeMvpView({ collectionId, currentUser, cards, quantities, authenticated, onChanged, onPendingCount }: Props) {
  const [state, setState] = useState<State | null>(null);
  const [partners, setPartners] = useState<Partner[]>([]);
  const [trades, setTrades] = useState<Trade[]>([]);
  const [step, setStep] = useState<Step>('list');
  const [cardId, setCardId] = useState<string | null>(null);
  const [partnerId, setPartnerId] = useState<string | null>(null);
  const [giveId, setGiveId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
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
    } finally { if (!quiet) setLoading(false); }
  }, [authenticated, collectionId, currentUser.id, onPendingCount]);

  useEffect(() => { void load(); }, [load]);
  useMetricsUpdates(authenticated, () => { void load(true); });

  const missing = useMemo(() => cards.filter(c => (quantities[c.id] ?? 0) === 0), [cards, quantities]);
  const choices = useMemo(() => new Map(missing.map(c => [c.id, tradeChoices(c, partners, cards, quantities, state?.availableCardIds ?? [])])), [missing, partners, cards, quantities, state?.availableCardIds]);
  const ready = missing.filter(c => (choices.get(c.id)?.matches.length ?? 0) > 0);
  const waiting = missing.filter(c => (choices.get(c.id)?.matches.length ?? 0) === 0);
  const selectedCard = cardId ? byId.get(cardId) : null;
  const selectedChoices = selectedCard ? choices.get(selectedCard.id) : null;
  const selectedMatch = selectedChoices?.matches.find(x => x.partner.id === partnerId);
  const selectedGive = giveId ? byId.get(giveId) : null;
  const watchedReady = ready.filter(c => state?.watchIds.includes(c.id));
  const incoming = trades.filter(t => t.status === 'pending' && t.toUser.id === currentUser.id);
  const outgoing = trades.filter(t => t.status === 'pending' && t.fromUser.id === currentUser.id);
  const history = trades.filter(t => t.status !== 'pending');
  const acceptedUnread = unseenAcceptedTrades(trades, currentUser.id);

  async function mutate(fn: () => PromiseLike<{ error: { message: string } | null; data: unknown }>, after?: () => void) {
    if (busy) return;
    setBusy(true); setError('');
    try {
      const result = await fn();
      if (result.error) { setError(result.error.message); return; }
      after?.();
      notifyMetricsChanged();
      window.dispatchEvent(new Event('trade-mvp-updated'));
      await load(true);
    } catch { setError('No pudimos completar la acción. Inténtalo de nuevo.'); }
    finally { setBusy(false); }
  }

  function cardRow(card: Card, actionable: boolean) {
    const info = choices.get(card.id);
    const watching = state?.watchIds.includes(card.id) ?? false;
    return <article className={s.row} key={card.id}>
      <div className={s.unknown} aria-hidden="true">?</div>
      <div className={s.rowText}><strong>N.º {card.number} · {card.title}</strong><span>{card.category} · {actionable ? `${info?.matches.length} ${info?.matches.length === 1 ? 'persona compatible' : 'personas compatibles'}` : info?.available ? 'Aún no tienes una carta compatible' : 'Nadie participante tiene una repetida'}</span></div>
      {actionable ? <button type="button" className={s.iconButton} aria-label={`Ver intercambios para ${card.title}`} onClick={() => { setCardId(card.id); setStep('people'); }}><ChevronRight size={22}/></button> : null}
      <button type="button" className={`${s.watch} ${watching ? s.watchOn : ''}`} disabled={busy} aria-pressed={watching} aria-label={`${watching ? 'Dejar de avisarme por' : 'Avisarme por'} ${card.title}`} onClick={() => void mutate(() => supabase.rpc('set_trade_mvp_watch', { cid: collectionId, card_key: card.id, value: !watching }))}><Bell size={17}/></button>
    </article>;
  }

  if (!authenticated) return <section className={s.container}><h1>Intercambios</h1><p>Inicia sesión para ver tus cartas.</p></section>;
  if (loading) return <section className={s.container}><h1>Intercambios</h1><p role="status">Cargando…</p></section>;

  const title = step === 'list' ? 'Intercambios' : step === 'people' ? `Carta N.º ${selectedCard?.number ?? ''}` : step === 'give' ? 'Elige qué darás' : step === 'review' ? 'Revisa la propuesta' : 'Propuestas';
  return <section className={s.container}>
    <header className={s.header}>{step !== 'list' && <button type="button" className={s.iconButton} aria-label="Volver" onClick={() => setStep(step === 'review' ? 'give' : step === 'give' ? 'people' : 'list')}><ArrowLeft size={22}/></button>}<h1>{title}</h1></header>
    {error && <p className={s.error} role="alert">{error}</p>}
    {acceptedUnread.length > 0 && <div className={s.notice} role="status"><Check size={19}/><span>¡Intercambio aceptado! Ya tienes la carta {byId.get(acceptedUnread[0].requestedCards[0])?.title ?? 'nueva'}{acceptedUnread.length > 1 ? ` y ${acceptedUnread.length - 1} más` : ''}.</span><button type="button" disabled={busy} onClick={() => void mutate(() => supabase.rpc('ack_trade_mvp_acceptance', { tid: acceptedUnread[0].id }), onChanged)}>Entendido</button></div>}
    {!state?.enabled ? <div className={s.panel}>
      <h2>Intercambia con tu familia</h2>
      <p>Al activar intercambios, otras cuentas de esta prueba podrán encontrar tus cartas repetidas y enviarte propuestas. Tú eliges con quién cambiar y siempre decides si aceptas. Conservarás una copia de cada carta.</p>
      <button type="button" className={s.primary} disabled={busy} onClick={() => void mutate(() => supabase.rpc('set_trade_mvp_participation', { cid: collectionId, value: true }))}>Activar intercambios</button>
    </div> : <>
      {step === 'list' && <>
        <div className={s.tabs}><button type="button" className={s.tabActive}>Cartas que me faltan</button><button type="button" onClick={() => setStep('requests')}>Propuestas {incoming.length ? `(${incoming.length})` : ''}</button></div>
        {watchedReady.length > 0 && <div className={s.notice}><Bell size={19}/><span>{watchedReady.length === 1 ? `Ya puedes intercambiar la carta N.º ${watchedReady[0].number}` : `Tienes ${watchedReady.length} cartas prioritarias disponibles para intercambiar`}</span></div>}
        {missing.length ? <><p className={s.explainer}>Te faltan {missing.length} cartas. {ready.length} {ready.length === 1 ? 'tiene' : 'tienen'} una oportunidad de intercambio ahora.</p>
          {ready.length > 0 && <><h2 className={s.sectionTitle}>Puedes intercambiar ahora</h2>{ready.map(c => cardRow(c, true))}</>}
          {waiting.length > 0 && <><h2 className={s.sectionTitle}>Aún no puedes intercambiar</h2>{waiting.map(c => cardRow(c, false))}</>}
        </> : <div className={s.panel}><h2>¡Colección completa!</h2><p>Ya tienes todas las cartas de esta colección. La opción de ayudar a otros llegará en una próxima versión.</p></div>}
        <button type="button" className={s.textButton} onClick={() => void mutate(() => supabase.rpc('set_trade_mvp_participation', { cid: collectionId, value: false }), () => setStep('list'))}>Desactivar intercambios</button>
      </>}
      {step === 'people' && selectedCard && <>
        <div className={s.panel}><div className={s.unknownLarge} aria-hidden="true">?</div><h2>N.º {selectedCard.number} · {selectedCard.title}</h2><p>{selectedCard.category} · Su imagen será una sorpresa hasta que la consigas.</p></div>
        <h2 className={s.sectionTitle}>¿Con quién quieres intercambiar?</h2>
        {selectedChoices?.matches.map(({ partner, give }) => <button type="button" key={partner.id} className={s.person} onClick={() => { setPartnerId(partner.id); setGiveId(null); setStep('give'); }}><span className={s.avatar}>{partner.initials}</span><span><strong>{partner.name}</strong><small>Necesita {give.length} {give.length === 1 ? 'repetida tuya' : 'repetidas tuyas'}</small></span><ChevronRight size={20}/></button>)}
      </>}
      {step === 'give' && selectedCard && selectedMatch && <>
        <p className={s.explainer}>{selectedMatch.partner.name} te dará la carta N.º {selectedCard.number}. Elige una repetida tuya de la misma rareza que le falte.</p>
        {selectedMatch.give.map(card => <button type="button" key={card.id} className={s.giveRow} onClick={() => { setGiveId(card.id); setStep('review'); }}>{card.imageUrl ? <img className={s.ownedImage} src={card.imageUrl} alt="" /> : <span className={s.miniOwned}>✦</span>}<span><strong>N.º {card.number} · {card.title}</strong><small>{card.category} · Tienes {quantities[card.id]} copias</small></span><ChevronRight size={20}/></button>)}
      </>}
      {step === 'review' && selectedCard && selectedMatch && selectedGive && <>
        <div className={s.panel}><p>Recibes de {selectedMatch.partner.name}</p><div className={s.summaryCard}><span className={s.unknown} aria-hidden="true">?</span><strong>N.º {selectedCard.number} · {selectedCard.title}</strong></div><ArrowLeftRight className={s.swap}/><p>Entregas a {selectedMatch.partner.name}</p><div className={s.summaryCard}>{selectedGive.imageUrl ? <img className={s.ownedImage} src={selectedGive.imageUrl} alt="" /> : <span className={s.miniOwned}>✦</span>}<strong>N.º {selectedGive.number} · {selectedGive.title}</strong></div><small>Ambos recibirán una carta nueva y conservarán su copia original. La otra persona debe aceptar. La propuesta vence en 48 horas.</small></div>
        <button type="button" className={s.primary} disabled={busy} onClick={() => void mutate(() => supabase.rpc('create_trade', { cid: collectionId, to_uid: selectedMatch.partner.id, offered: [selectedGive.id], requested: [selectedCard.id] }), () => setStep('requests'))}>Enviar propuesta</button>
      </>}
      {step === 'requests' && <>
        <div className={s.tabs}><button type="button" onClick={() => setStep('list')}>Cartas que me faltan</button><button type="button" className={s.tabActive}>Propuestas {incoming.length ? `(${incoming.length})` : ''}</button></div>
        <h2 className={s.sectionTitle}>Recibidas</h2>{incoming.length ? incoming.map(t => tradePanel(t, true)) : <p className={s.empty}>No tienes propuestas recibidas.</p>}
        <h2 className={s.sectionTitle}>Enviadas</h2>{outgoing.length ? outgoing.map(t => tradePanel(t, false)) : <p className={s.empty}>No tienes propuestas pendientes.</p>}
        {history.length > 0 && <><h2 className={s.sectionTitle}>Historial</h2>{history.map(t => tradePanel(t, t.toUser.id === currentUser.id, true))}</>}
      </>}
    </>}
  </section>;

  function tradePanel(t: Trade, isIncoming: boolean, past = false) {
    const get = byId.get(isIncoming ? t.offeredCards[0] : t.requestedCards[0]);
    const give = byId.get(isIncoming ? t.requestedCards[0] : t.offeredCards[0]);
    const other = isIncoming ? t.fromUser : t.toUser;
    return <article className={s.panel} key={t.id}>
      <div className={s.person}><span className={s.avatar}>{other.initials}</span><span><strong>{other.name}</strong><small>{statusText(t)}</small></span></div>
      <p>Recibes: {get ? `N.º ${get.number} · ${get.title}` : 'Carta'}<br/>Entregas: {give ? `N.º ${give.number} · ${give.title}` : 'Carta'}</p>
      {!past && t.expiresAt && <small>Vence el {new Date(t.expiresAt).toLocaleString('es-CL', { dateStyle: 'medium', timeStyle: 'short' })}</small>}
      {!past && <div className={s.actions}>{isIncoming ? <><button type="button" className={s.primary} disabled={busy} onClick={() => void mutate(() => supabase.rpc('respond_trade', { tid: t.id, accept: true }), onChanged)}><Check size={17}/> Aceptar</button><button type="button" className={s.secondary} disabled={busy} onClick={() => void mutate(() => supabase.rpc('respond_trade', { tid: t.id, accept: false }))}>Rechazar</button></> : <button type="button" className={s.secondary} disabled={busy} onClick={() => void mutate(() => supabase.rpc('cancel_trade', { tid: t.id }))}>Cancelar propuesta</button>}</div>}
    </article>;
  }
}
