import { describe, it, expect, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { SupabaseCollectionRepository } from './supabaseRepository';
import { createFixture } from './fixtures';
describe('remote repository', () => {
 it('uses the same pack id on retries and never draws locally', async () => {
  const response = {snapshot:createFixture(), revealed:[]};
  const rpc = vi.fn().mockResolvedValue({data:response,error:null});
  const repo = new SupabaseCollectionRepository({rpc} as unknown as SupabaseClient);
  expect(await repo.open('family','pack')).toEqual(response);
  await repo.open('family','pack');
  expect(rpc.mock.calls).toEqual([['open_pack',{cid:'family',pid:'pack'}],['open_pack',{cid:'family',pid:'pack'}]]);
 });
 it('does not fall back to demo data when access is denied', async () => {
  const rpc=vi.fn().mockResolvedValue({data:null,error:{code:'42501'}});
  await expect(new SupabaseCollectionRepository({rpc} as unknown as SupabaseClient).load('family')).rejects.toThrow('no tiene acceso');
 });
 it('grants infinite local test packs to Camila without persisting opened cards', async () => {
  const base = createFixture();
  const camilaId = '07ee9584-aab0-4589-aa21-e4e9505f28c7';
  const camilaSnapshot = {
   ...base,
   user: { id: camilaId, name: 'Camila' },
   packs: [],
  };
  const rpc = vi.fn().mockResolvedValue({ data: camilaSnapshot, error: null });
  const repo = new SupabaseCollectionRepository({ rpc } as unknown as SupabaseClient);
  const loaded = await repo.load(base.collection.id);
  expect(loaded.packs.filter((p) => p.status === 'available')).toHaveLength(3);

  const first = await repo.open(base.collection.id, loaded.packs[0].id);
  const second = await repo.open(base.collection.id, first.snapshot.packs.find((p) => p.status === 'available')!.id);
  expect(first.revealed).toHaveLength(3);
  expect(first.revealed.map((r) => r.card.category)).toEqual(['Común', 'Rara', 'Especial']);
  expect(second.revealed).toHaveLength(3);
  expect(second.revealed.map((r) => r.card.category)).toEqual(['Común', 'Rara', 'Especial']);
  expect(second.snapshot.packs.filter((p) => p.status === 'available')).toHaveLength(3);
  expect(second.snapshot.packs.filter((p) => p.status === 'opened')).toHaveLength(2);
  expect(second.snapshot.inventories).toEqual(camilaSnapshot.inventories);
  // Never calls open_pack RPC for Camila's infinite test packs
  expect(rpc.mock.calls).toEqual([['collection_snapshot', { cid: base.collection.id }]]);
 });
});
