create table private.collection_test_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table private.collection_test_accounts enable row level security;
revoke all on private.collection_test_accounts from public, anon, authenticated;

create function private.is_collection_test_account()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from private.collection_test_accounts t
    where t.user_id = auth.uid()
      and not exists (select 1 from public.memberships m where m.user_id = t.user_id)
  );
$$;

create function private.test_collection_snapshot(cid text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  catalog jsonb;
  quantities jsonb;
begin
  if not private.is_collection_test_account() or cid is distinct from 'familia-2026' then
    raise exception 'No tienes acceso a esta colección de pruebas.' using errcode = '42501';
  end if;
  select
    coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id, 'collectionId', c.collection_id, 'number', c.number,
      'title', c.title, 'category', c.category, 'imageUrl', c.image_url,
      'realisticImageUrl', c.realistic_image_url, 'realisticImagePosition', c.realistic_image_position,
      'realisticThumbnailUrl', c.realistic_thumbnail_url, 'illustratedThumbnailUrl', c.illustrated_thumbnail_url,
      'availableInPacks', c.available_in_packs
    ) order by c.number), '[]'),
    coalesce(jsonb_object_agg(c.id, 1), '{}')
  into catalog, quantities
  from public.cards c where c.collection_id = cid;

  return jsonb_build_object(
    'serverNow', clock_timestamp(), 'nextPackAt', null,
    'user', jsonb_build_object('id', uid, 'name', 'Cuenta de pruebas', 'initials', 'CP'),
    'collection', (select to_jsonb(c) from public.collections c where c.id = cid),
    'cards', catalog,
    'packs', (select jsonb_agg(jsonb_build_object(
      'id', id, 'userId', uid, 'collectionId', cid, 'status', 'available'
    )) from (select gen_random_uuid() as id from generate_series(1, 3)) generated),
    'inventories', jsonb_build_array(jsonb_build_object(
      'userId', uid, 'collectionId', cid, 'quantities', quantities
    )),
    'users', '[]'::jsonb, 'leaderboard', '[]'::jsonb
  );
end;
$$;

create function private.open_test_pack(cid text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  snapshot jsonb := private.test_collection_snapshot(cid);
  catalog jsonb;
  draw jsonb;
  revealed jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object('id', c->>'id', 'category', c->>'category',
    'available', (c->>'availableInPacks')::boolean)), '[]')
  into catalog from jsonb_array_elements(snapshot->'cards') c;

  select private.draw_pack(catalog, array(select jsonb_object_keys(snapshot#>'{inventories,0,quantities}')), 0)
  into draw;

  select jsonb_agg(jsonb_build_object('card', c, 'duplicate', true) order by picked.position)
  into revealed
  from jsonb_array_elements_text(draw->'cards') with ordinality as picked(id, position)
  join jsonb_array_elements(snapshot->'cards') c on c->>'id' = picked.id;

  return jsonb_build_object('snapshot', snapshot, 'revealed', revealed);
end;
$$;

revoke all on function private.is_collection_test_account(), private.test_collection_snapshot(text),
  private.open_test_pack(text) from public, anon, authenticated;
grant execute on function private.is_collection_test_account(), private.open_test_pack(text),
  private.test_collection_snapshot(text) to authenticated;

create or replace function public.collection_snapshot(cid text)
returns jsonb language plpgsql security invoker set search_path = ''
as $$
begin
  perform private.require_permanent_password();
  if private.is_collection_test_account() then
    return private.test_collection_snapshot(cid);
  end if;
  return private.collection_snapshot(cid);
end;
$$;

create or replace function public.open_pack(cid text, pid uuid)
returns jsonb language plpgsql security invoker set search_path = ''
as $$
begin
  perform private.require_permanent_password();
  if private.is_collection_test_account() then
    return private.open_test_pack(cid);
  end if;
  return private.open_pack(cid, pid);
end;
$$;
