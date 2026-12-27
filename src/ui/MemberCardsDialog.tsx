import { AdminCardPreview } from "./AdminCardPreview";
import { useDialogBackdrop } from "./useDialogBackdrop";
import { signPrivateArtwork } from '../data/privateArtwork';
import MemberActivity from './MemberActivity';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { supabase } from '../data/supabaseClient';
import { ResourceImage } from './ResourceImage';
import styles from './AdminDashboard.module.css';

interface MemberCard {
  id: string;
  number: number;
  title: string;
  category: string;
  quantity: number;
  image_url: string | null;
  thumbnail_url: string | null;
}

interface MemberDevice {
  platform: string;
  is_pwa: boolean;
  updated_at: string;
}

const deviceDate = new Intl.DateTimeFormat('es-CL', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Santiago',
});

export default function MemberCardsDialog({ userId, name, collectionId, onClose }: {
  userId: string; name: string; collectionId: string; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const backdrop = useDialogBackdrop(onClose);
  const [selected, setSelected] = useState<MemberCard>();
  const [section, setSection] = useState<'cards' | 'packs' | 'visits'>('cards');
  const [cards, setCards] = useState<MemberCard[] | null>(null);
  const [device, setDevice] = useState<MemberDevice | null | undefined>(undefined);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useLayoutEffect(() => {
    const element = dialog.current;
    const trigger = document.activeElement;
    element?.showModal();
    return () => {
      element?.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setDevice(undefined);
    void (async () => {
      try {
        const { data, error } = await supabase.rpc('admin_member_device', {
          target: userId, collection_key: collectionId,
        }).abortSignal(controller.signal);
        if (controller.signal.aborted) return;
        const candidate = data as MemberDevice | null;
        const valid = !error && candidate && !Array.isArray(candidate)
          && typeof candidate.platform === 'string'
          && typeof candidate.updated_at === 'string'
          && !Number.isNaN(Date.parse(candidate.updated_at));
        setDevice(valid ? candidate : null);
      } catch {
        if (!controller.signal.aborted) setDevice(null);
      }
    })();
    return () => controller.abort();
  }, [userId, collectionId]);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setSelected(undefined);
      setError(false);
      setCards(null);
      try {
        const { data, error } = await supabase.rpc('admin_member_cards', {
          target: userId, collection_key: collectionId,
        }).abortSignal(controller.signal);
        if (controller.signal.aborted) return;
        if (error || !Array.isArray(data)) setError(true);
        else {
          const cards = data as MemberCard[];
          const urls = collectionId === 'naviweed'
            ? await signPrivateArtwork(supabase, cards.flatMap(card => [card.image_url, card.thumbnail_url]))
            : new Map<string, string>();
          if (!controller.signal.aborted) setCards(cards.map(card => ({
            ...card,
            image_url: urls.get(card.image_url ?? '') ?? card.image_url,
            thumbnail_url: urls.get(card.thumbnail_url ?? '') ?? card.thumbnail_url,
          })));
        }
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    }
    void load();
    return () => controller.abort();
  }, [userId, collectionId, attempt]);

  return <><dialog ref={dialog} {...backdrop} className={styles.cardsDialog} aria-labelledby="member-cards-title"
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <div className={styles.cardsDialogHeader}>
      <h2 id="member-cards-title">Actividad de {name}</h2>
      <button type="button" onClick={onClose}>Cerrar</button>
    </div>
    <section className={styles.deviceInfo} aria-label="Dispositivo">
      <strong>Dispositivo</strong>
      {device === undefined ? (
        <span>Cargando…</span>
      ) : device ? (
        <span>
          {device.platform} · {device.is_pwa ? 'App instalada (PWA)' : 'Navegador'}
          <small>Actualizado: {deviceDate.format(new Date(device.updated_at))}</small>
        </span>
      ) : (
        <span>Sin registro aún</span>
      )}
    </section>
    <div className={styles.activityPagination} role="group" aria-label="Detalle de la persona">
      <button type="button" aria-pressed={section === 'cards'} onClick={() => setSection('cards')}>Cartas</button>
      <button type="button" aria-pressed={section === 'packs'} onClick={() => setSection('packs')}>Sobres</button>
      <button type="button" aria-pressed={section === 'visits'} onClick={() => setSection('visits')}>Entradas</button>
    </div>
    {section !== 'cards' ? <MemberActivity key={section} userId={userId} collectionId={collectionId} section={section} />
      : error ? <>
      <p role="alert">No pudimos cargar las cartas de esta persona.</p>
      <button type="button" onClick={() => setAttempt(value => value + 1)}>Reintentar</button>
    </> : cards === null ? <p role="status">Cargando cartas…</p>
      : cards.length === 0 ? <p>Esta persona aún no ha descubierto cartas.</p>
        : <>
          <p>{cards.length} cartas distintas · {cards.reduce((total, card) => total + card.quantity, 0)} en total</p>
          <ul className={styles.memberCards}>
            {cards.map(card => <li key={card.id}>
              <button type="button" className={styles.memberThumbnail} aria-label={`Ampliar carta ${card.number}: ${card.title}`} onClick={() => setSelected(card)}>
                <ResourceImage src={card.image_url ?? undefined} thumbnailSrc={card.thumbnail_url} alt="" loading="lazy" />
              </button>
              <div>
                <strong>N.º {card.number} · {card.title}</strong>
                <small>{card.category}</small>
              </div>
              <span>{card.quantity} {card.quantity === 1 ? 'copia' : 'copias'}</span>
            </li>)}
          </ul>
        </>}
  </dialog>
    {selected && <AdminCardPreview userId={userId} collectionId={collectionId} cardId={selected.id}
      title={selected.title} quantity={selected.quantity} onClose={() => setSelected(undefined)}/> }
  </>;
}
