import type { SupabaseClient } from '@supabase/supabase-js';
import type { CollectionRepository } from './repository';
import type { Snapshot, OpenPackResult } from '../domain/models';

const INFINITE_TEST_PACK_USER_IDS = new Set([
  '07ee9584-aab0-4589-aa21-e4e9505f28c7', // Camila (cuenta de pruebas)
]);

function normalizeRarity(category: string): 'common' | 'rare' | 'special' {
  const value = category.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (value === 'especial' || value === 'special') return 'special';
  if (value === 'rara' || value === 'rare') return 'rare';
  return 'common';
}

function withInfiniteTestPacks(snapshot: Snapshot, openedCount: number): Snapshot {
  const userId = snapshot.user.id;
  const collectionId = snapshot.collection.id;
  const baseOpened = snapshot.packs.filter((p) => p.status !== 'available');
  const syntheticOpened = Array.from({ length: openedCount }, (_, i) => ({
    id: `test-opened-${i + 1}`,
    userId,
    collectionId,
    status: 'opened' as const,
  }));
  const syntheticAvailable = Array.from({ length: 3 }, (_, i) => ({
    id: `test-available-${i + 1}`,
    userId,
    collectionId,
    status: 'available' as const,
  }));
  return {
    ...snapshot,
    packs: [...baseOpened, ...syntheticOpened, ...syntheticAvailable],
  };
}

export class SupabaseCollectionRepository implements CollectionRepository {
  private testSnapshots = new Map<string, Snapshot>();
  private testOpenedCounts = new Map<string, number>();
  private testSeenCards = new Map<string, Set<string>>();

  constructor(private client: SupabaseClient) {}

  async load(collectionId: string): Promise<Snapshot> {
    const { data, error } = await this.client.rpc('collection_snapshot', { cid: collectionId });
    if (error) throw new Error(error.code === '42501' ? 'Tu cuenta aún no tiene acceso a esta colección. Contacta a quien te invitó.' : 'No pudimos cargar tu colección. Comprueba tu conexión e inténtalo de nuevo.');
    const snapshot = data as Snapshot;
    if (INFINITE_TEST_PACK_USER_IDS.has(snapshot.user.id)) {
      this.testSnapshots.set(collectionId, snapshot);
      return withInfiniteTestPacks(snapshot, this.testOpenedCounts.get(collectionId) ?? 0);
    }
    this.testSnapshots.delete(collectionId);
    this.testOpenedCounts.delete(collectionId);
    this.testSeenCards.delete(collectionId);
    return snapshot;
  }

  async open(collectionId: string, packId: string): Promise<OpenPackResult> {
    const testSnapshot = this.testSnapshots.get(collectionId);
    if (testSnapshot && INFINITE_TEST_PACK_USER_IDS.has(testSnapshot.user.id)) {
      const pool = testSnapshot.cards.filter((c) => c.collectionId === collectionId);
      if (!pool.length) throw new Error('Esta colección todavía no tiene cartas.');
      let seen = this.testSeenCards.get(collectionId);
      if (!seen) {
        seen = new Set<string>();
        this.testSeenCards.set(collectionId, seen);
      }
      const rarities = ['common', 'rare', 'special'] as const;
      const revealed = rarities.map((targetRarity) => {
        const bucket = pool.filter((c) => normalizeRarity(c.category) === targetRarity);
        const withPhoto = bucket.filter((c) => Boolean(c.realisticImageUrl));
        const candidates = withPhoto.length ? withPhoto : bucket.length ? bucket : pool;
        const card = candidates[Math.floor(Math.random() * candidates.length)];
        const duplicate = seen!.has(card.id);
        seen!.add(card.id);
        return { card, duplicate };
      });
      const nextOpened = (this.testOpenedCounts.get(collectionId) ?? 0) + 1;
      this.testOpenedCounts.set(collectionId, nextOpened);
      return {
        snapshot: withInfiniteTestPacks(testSnapshot, nextOpened),
        revealed,
      };
    }
    const { data, error } = await this.client.rpc('open_pack', { cid: collectionId, pid: packId });
    if (error) throw new Error('No pudimos confirmar la apertura. Reintenta: tus cartas se guardan sin gastar el sobre dos veces.');
    return data as OpenPackResult;
  }
}
