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
 it('uses server packs and persists openings for Camila', async () => {
  const base = createFixture();
  const snapshot = {
   ...base,
   user: { ...base.user, id: '07ee9584-aab0-4589-aa21-e4e9505f28c7', name: 'Camila' },
  };
  const pack = snapshot.packs[0];
  const result = { snapshot: { ...snapshot, packs: snapshot.packs.slice(1) }, revealed: [] };
  const rpc = vi.fn()
   .mockResolvedValueOnce({ data: snapshot, error: null })
   .mockResolvedValueOnce({ data: result, error: null });
  const repo = new SupabaseCollectionRepository({ rpc } as unknown as SupabaseClient);
  expect(await repo.load(base.collection.id)).toEqual(snapshot);
  expect(await repo.open(base.collection.id, pack.id)).toEqual(result);
  expect(rpc.mock.calls).toEqual([
   ['collection_snapshot', { cid: base.collection.id }],
   ['open_pack', { cid: base.collection.id, pid: pack.id }],
  ]);
 });
});

it('hydrates private motion assets only when returned by the authorized test snapshot', async () => {
 const snapshot = createFixture();
 snapshot.cards.push({...snapshot.cards[0],id:'test-motion',
  realisticImageUrl:'admin-card-previews/family/front.webp',imageUrl:'admin-card-previews/family/poster.webp',
  backVideoUrl:'admin-card-previews/family/back.mp4',backVideoPosterUrl:'admin-card-previews/family/poster.webp'});
 const sign=vi.fn(async (keys:string[])=>({data:keys.map(path=>({path,signedUrl:'https://signed.invalid/'+path})),error:null}));
 const from=vi.fn(()=>({createSignedUrls:sign}));
 const repo=new SupabaseCollectionRepository({rpc:vi.fn().mockResolvedValue({data:snapshot,error:null}),storage:{from}} as unknown as SupabaseClient);
 const loaded=await repo.load('familia-2026');
 expect(from).toHaveBeenCalledWith('admin-card-previews');
 expect(sign).toHaveBeenCalledWith(expect.arrayContaining(['family/front.webp','family/poster.webp','family/back.mp4']),1800);
 expect(sign.mock.calls[0][0]).toHaveLength(3);
 expect(loaded.cards.at(-1)?.backVideoUrl).toBe('https://signed.invalid/family/back.mp4');
 expect(loaded.cards.at(-1)?.backVideoPosterUrl).toBe('https://signed.invalid/family/poster.webp');
});
