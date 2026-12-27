-- Reduce duplicate frustration: never repeat the same card inside one pack (max_same_card=1)
-- and guarantee at least one new card on the very next pack after an all-duplicate pack (max_without_new=1).
create or replace function private.pack_draw_config() returns jsonb language sql immutable set search_path='' as $$
 select '{"pack_size":3,"weights":{"Común":70,"Rara":25,"Especial":5},"max_same_card":1,"max_without_new":1,"guaranteed_new":1}'::jsonb
$$;
revoke all on function private.pack_draw_config() from public, anon, authenticated;
