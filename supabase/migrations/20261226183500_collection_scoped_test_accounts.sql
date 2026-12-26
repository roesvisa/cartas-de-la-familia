-- Test accounts are scoped to one collection. Existing accounts keep familia-2026.
alter table private.collection_test_accounts
  add column collection_id text not null default 'familia-2026' references public.collections(id);

create function private.test_account_collection()
returns text language sql stable security definer set search_path = ''
as $$
  select t.collection_id from private.collection_test_accounts t
  where t.user_id = auth.uid()
    and not exists (select 1 from public.memberships m where m.user_id = t.user_id)
$$;
revoke all on function private.test_account_collection() from public, anon, authenticated;
grant execute on function private.test_account_collection() to authenticated;

create or replace function private.test_collection_snapshot(cid text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  catalog jsonb;
  quantities jsonb;
begin
  if not private.is_collection_test_account() or cid is distinct from private.test_account_collection() then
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

create or replace function public.collection_snapshot(cid text)
returns jsonb language plpgsql security invoker set search_path = ''
as $$
begin
  perform private.require_permanent_password();
  if private.is_collection_test_account() then
    return private.test_collection_snapshot(coalesce(cid, private.test_account_collection()));
  end if;
  return private.collection_snapshot(coalesce(cid, private.member_collection()));
end;
$$;

-- Naviweed test accounts can sign the private artwork, nothing else changes.
create or replace function private.can_read_naviweed_artwork()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.memberships where user_id=auth.uid() and collection_id='naviweed'
  ) or exists (
    select 1 from private.analytics_admins where user_id=auth.uid()
  ) or private.test_account_collection() is not distinct from 'naviweed';
$$;
