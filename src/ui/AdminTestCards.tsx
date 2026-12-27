import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Card } from '../domain/models';
import { supabase } from '../data/supabaseClient';
import { signPrivateArtwork } from '../data/privateArtwork';
import { PhysicalCard } from './PhysicalCard';
import { ResourceImage } from './ResourceImage';
import { useDialogBackdrop } from './useDialogBackdrop';
import styles from './AdminDashboard.module.css';

function TestCardDialog({ card, onClose }: { card: Card; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const backdrop = useDialogBackdrop(onClose);
  useLayoutEffect(() => {
    const element = dialog.current;
    const trigger = document.activeElement;
    element?.showModal();
    return () => { element?.close(); if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus(); };
  }, []);
  return <dialog ref={dialog} className={styles.cardPreview} aria-label={`Carta privada de prueba: ${card.title}`} {...backdrop}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <div className={styles.previewHeader}><button type="button" onClick={onClose}>Cerrar carta</button></div>
    <div className={styles.cardStage}><PhysicalCard card={card}/></div>
    <p className={styles.previewHint}>Prueba privada · Gira la carta para ver la animación</p>
  </dialog>;
}

export default function AdminTestCards({ collectionId }: { collectionId: string }) {
  const [cards, setCards] = useState<Card[]>([]);
  const [selected, setSelected] = useState<Card>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setCards([]); setSelected(undefined); setError(false);
    async function load() {
      try {
        const { data, error } = await supabase.rpc('admin_test_cards', { collection_key: collectionId }).abortSignal(controller.signal);
        if (controller.signal.aborted) return;
        if (error || !Array.isArray(data)) throw new Error('Unavailable');
        const raw = data as Card[];
        const urls = await signPrivateArtwork(supabase, raw.flatMap(card => [card.realisticImageUrl, card.realisticThumbnailUrl, card.imageUrl, card.backVideoUrl, card.backVideoPosterUrl]));
        if (!controller.signal.aborted) setCards(raw.map(card => ({ ...card,
          realisticImageUrl: urls.get(card.realisticImageUrl ?? '') ?? card.realisticImageUrl,
          realisticThumbnailUrl: urls.get(card.realisticThumbnailUrl ?? '') ?? card.realisticThumbnailUrl,
          imageUrl: urls.get(card.imageUrl) ?? card.imageUrl,
          backVideoUrl: urls.get(card.backVideoUrl ?? '') ?? card.backVideoUrl,
          backVideoPosterUrl: urls.get(card.backVideoPosterUrl ?? '') ?? card.backVideoPosterUrl,
        })));
      } catch { if (!controller.signal.aborted) setError(true); }
    }
    void load();
    return () => controller.abort();
  }, [collectionId, attempt]);
  if (error) return <section><p>No pudimos cargar las pruebas privadas.</p><button onClick={() => setAttempt(value => value + 1)}>Reintentar pruebas</button></section>;
  if (!cards.length) return null;
  return <section className={styles.testCards} aria-label="Cartas privadas de prueba">
    <h2>Cartas en prueba</h2><p>Solo administración y la cuenta de pruebas. No aparecen en los sobres ni en el ranking de los jugadores.</p>
    <div>{cards.map(card => <button key={card.id} type="button" className={styles.testCardTrigger} onClick={() => setSelected(card)}>
      <span><ResourceImage src={card.realisticImageUrl} thumbnailSrc={card.realisticThumbnailUrl} alt="" loading="lazy"/></span>
      <strong>{card.title}</strong><small>Ver carta animada</small>
    </button>)}</div>
    {selected && <TestCardDialog key={selected.id} card={selected} onClose={() => setSelected(undefined)}/>}
  </section>;
}
