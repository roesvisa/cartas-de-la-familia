-- Restrict card trading strictly to isolated test accounts while validating UX.
-- Real users receive tradesAccess = false and are rejected by all trade RPCs.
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
    'birthdayAccess', cid='familia-2026' and exists(select 1 from private.test_cards where collection_id=cid and available_on is not null),
    'tradesAccess', true,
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

create or replace function private.trade_partners(cid text)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_permanent_password();
  if not private.is_collection_test_account() or cid is distinct from private.test_account_collection() then
    raise exception 'Los intercambios aún no están habilitados para jugadores.' using errcode = '42501';
  end if;
  return '[]'::jsonb;
end;
$$;

create or replace function private.list_trades(cid text)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_permanent_password();
  if not private.is_collection_test_account() or cid is distinct from private.test_account_collection() then
    raise exception 'Los intercambios aún no están habilitados para jugadores.' using errcode = '42501';
  end if;
  return '[]'::jsonb;
end;
$$;

create or replace function private.create_trade(cid text, to_uid uuid, offered text[], requested text[])
returns jsonb language plpgsql security definer set search_path = ''
as $$
begin
  perform private.require_permanent_password();
  raise exception 'Los intercambios aún no están habilitados para jugadores.' using errcode = '42501';
end;
$$;

create or replace function private.respond_trade(tid uuid, accept boolean)
returns jsonb language plpgsql security definer set search_path = ''
as $$
begin
  perform private.require_permanent_password();
  raise exception 'Los intercambios aún no están habilitados para jugadores.' using errcode = '42501';
end;
$$;

create or replace function private.cancel_trade(tid uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
begin
  perform private.require_permanent_password();
  raise exception 'Los intercambios aún no están habilitados para jugadores.' using errcode = '42501';
end;
$$;
