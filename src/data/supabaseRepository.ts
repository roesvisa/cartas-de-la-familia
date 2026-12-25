import type { SupabaseClient } from '@supabase/supabase-js';
import type { CollectionRepository } from './repository';
import { signPrivateArtwork } from './privateArtwork';
import type { Card, Snapshot, OpenPackResult } from '../domain/models';

const imageFields = ['imageUrl', 'realisticImageUrl', 'realisticThumbnailUrl', 'illustratedThumbnailUrl'] as const;

export class SupabaseCollectionRepository implements CollectionRepository {
  constructor(private client: SupabaseClient, private useAssignedCollection = false) {}

  private async hydrateArtwork(collectionId: string, cards: Card[]) {
    if (collectionId !== 'naviweed') return;
    const urls = await signPrivateArtwork(this.client, cards.flatMap(card => imageFields.map(field => card[field])));
    for (const card of cards) {
      for (const field of imageFields) {
        const signed = urls.get(card[field] ?? '');
        if (signed) card[field] = signed;
      }
    }
  }

  async load(collectionId: string): Promise<Snapshot> {
    const { data, error } = await this.client.rpc('collection_snapshot', { cid: this.useAssignedCollection ? null : collectionId });
    if (error) throw new Error(error.code === '42501' ? 'Tu cuenta aún no tiene acceso a esta colección. Contacta a quien te invitó.' : 'No pudimos cargar tu colección. Comprueba tu conexión e inténtalo de nuevo.');
    const snapshot = data as Snapshot;
    await this.hydrateArtwork(snapshot.collection.id, snapshot.cards);
    return snapshot;
  }

  async open(collectionId: string, packId: string): Promise<OpenPackResult> {
    const { data, error } = await this.client.rpc('open_pack', { cid: collectionId, pid: packId });
    if (error) throw new Error('No pudimos confirmar la apertura. Reintenta: tus cartas se guardan sin gastar el sobre dos veces.');
    const result = data as OpenPackResult;
    await this.hydrateArtwork(collectionId, [...result.snapshot.cards, ...result.revealed.map(result => result.card)]);
    return result;
  }
}
