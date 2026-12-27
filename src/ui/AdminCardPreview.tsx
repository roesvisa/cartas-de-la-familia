import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Card } from '../domain/models';
import { supabase } from '../data/supabaseClient';
import { signPrivateArtwork } from '../data/privateArtwork';
import { PhysicalCard } from './PhysicalCard';
import { useDialogBackdrop } from './useDialogBackdrop';
import styles from './AdminDashboard.module.css';

export function AdminCardPreview({ userId, collectionId, cardId, title, quantity, onClose }: {
  userId: string; collectionId: string; cardId: string; title: string; quantity: number; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const backdrop = useDialogBackdrop(onClose);
  const [card, setCard] = useState<Card>();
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
    setCard(undefined);
    setError(false);
    async function load() {
      try {
        const { data, error } = await supabase.rpc('admin_member_card_detail', {
          target: userId, collection_key: collectionId, card_key: cardId,
        }).abortSignal(controller.signal);
        if (controller.signal.aborted) return;
        if (error || !data || data.id !== cardId || data.collectionId !== collectionId) throw new Error('Unavailable');
        const selected = data as Card;
        const urls = collectionId === 'naviweed'
          ? await signPrivateArtwork(supabase, [selected.imageUrl, selected.realisticImageUrl])
          : new Map<string, string>();
        if (!controller.signal.aborted) setCard({ ...selected,
          imageUrl: urls.get(selected.imageUrl) ?? selected.imageUrl,
          realisticImageUrl: urls.get(selected.realisticImageUrl ?? '') ?? selected.realisticImageUrl,
        });
      } catch { if (!controller.signal.aborted) setError(true); }
    }
    void load();
    return () => controller.abort();
  }, [userId, collectionId, cardId, attempt]);
  return <dialog ref={dialog} className={styles.cardPreview} aria-label={`Vista ampliada de ${title}`}
    {...backdrop} onCancel={event => { event.preventDefault(); event.stopPropagation(); onClose(); }}>
    <div className={styles.previewHeader}><button type="button" onClick={onClose}>Cerrar carta</button></div>
    {error ? <div role="alert"><p>No pudimos cargar esta carta.</p><button type="button" onClick={() => setAttempt(value => value + 1)}>Reintentar</button></div>
      : card ? <><div className={styles.cardStage}><PhysicalCard key={card.id} card={card} quantity={quantity}/></div>
        <p className={styles.previewHint}>Arrastra para girar · Toca fuera para cerrar</p></>
        : <p role="status">Cargando carta…</p>}
  </dialog>;
}
