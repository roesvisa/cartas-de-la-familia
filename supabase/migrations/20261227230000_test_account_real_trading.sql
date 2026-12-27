-- Isolated real trading between test accounts (pruebas@familia.cl and pruebas2@familia.cl).
-- Real players remain completely blocked (42501) and no real tables are modified.
create table private.test_trade_inventories (
  user_id uuid not null references auth.users(id) on delete cascade,
  collection_id text not null references public.collections(id),
  card_id text not null references public.cards(id) on delete cascade,
  quantity integer not null check (quantity > 0),
  primary key (user_id, collection_id, card_id)
);
alter table private.test_trade_inventories enable row level security;
revoke all on private.test_trade_inventories from public, anon, authenticated;

create table private.test_trades (
  id uuid primary key default gen_random_uuid(),
  collection_id text not null references public.collections(id),
  from_user_id uuid not null references auth.users(id) on delete cascade,
  to_user_id uuid not null references auth.users(id) on delete cascade,
  offered_cards text[] not null,
  requested_cards text[] not null,
  offered_points integer not null check (offered_points > 0),
  requested_points integer not null check (requested_points > 0),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected', 'cancelled')),
  created_at timestamptz not null default clock_timestamp(),
  resolved_at timestamptz,
  check (from_user_id <> to_user_id),
  check (offered_points = requested_points),
  check (cardinality(offered_cards) between 1 and 6),
  check (cardinality(requested_cards) between 1 and 6)
);
alter table private.test_trades enable row level security;
revoke all on private.test_trades from public, anon, authenticated;

create function private.validate_test_trade_side(uid uuid, cid text, card_ids text[])
returns integer language plpgsql stable security definer set search_path = ''
as $$
declare
  total_pts integer := 0;
  rec record;
  qty integer;
begin
  if card_ids is null or cardinality(card_ids) < 1 or cardinality(card_ids) > 6 then
    raise exception 'Debes elegir entre 1 y 6 cartas por lado.' using errcode = '22023';
  end if;
  for rec in
    select x as card_id, count(*)::integer as needed
    from unnest(card_ids) as x
    group by x
  loop
    perform 1 from public.cards c where c.id = rec.card_id and c.collection_id = cid;
    if not found then
      raise exception 'Una de las cartas no pertenece a esta colección.' using errcode = '22023';
    end if;
    select i.quantity into qty
    from private.test_trade_inventories i
    where i.user_id = uid and i.collection_id = cid and i.card_id = rec.card_id;
    if coalesce(qty, 0) - rec.needed < 1 then
      raise exception 'Solo puedes intercambiar cartas repetidas (mínimo 1 copia debe conservarse).' using errcode = '22023';
    end if;
    select total_pts + private.card_trade_points(c.category) * rec.needed into total_pts
    from public.cards c where c.id = rec.card_id and c.collection_id = cid;
  end loop;
  return total_pts;
end;
$$;
revoke all on function private.validate_test_trade_side(uuid, text, text[]) from public, anon, authenticated;

create or replace function private.test_collection_snapshot(cid text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  catalog jsonb;
  quantities jsonb;
  has_custom_inv boolean;
  prof record;
begin
  if not private.is_collection_test_account() or cid is distinct from private.test_account_collection() then
    raise exception 'No tienes acceso a esta colección de pruebas.' using errcode = '42501';
  end if;

  select name, initials, avatar_url into prof from public.profiles where id = uid;
  select exists(
    select 1 from private.test_trade_inventories where user_id = uid and collection_id = cid
  ) into has_custom_inv;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'collectionId', c.collection_id, 'number', c.number,
    'title', c.title, 'category', c.category, 'imageUrl', c.image_url,
    'realisticImageUrl', c.realistic_image_url, 'realisticImagePosition', c.realistic_image_position,
    'realisticThumbnailUrl', c.realistic_thumbnail_url, 'illustratedThumbnailUrl', c.illustrated_thumbnail_url,
    'availableInPacks', c.available_in_packs
  ) order by c.number), '[]') into catalog
  from public.cards c where c.collection_id = cid;

  if has_custom_inv then
    select coalesce(jsonb_object_agg(card_id, quantity), '{}') into quantities
    from private.test_trade_inventories where user_id = uid and collection_id = cid;
  else
    select coalesce(jsonb_object_agg(c.id, 1), '{}') into quantities
    from public.cards c where c.collection_id = cid;
  end if;

  return jsonb_build_object(
    'serverNow', clock_timestamp(), 'nextPackAt', null,
    'user', jsonb_build_object(
      'id', uid,
      'name', coalesce(nullif(prof.name, ''), 'Cuenta de pruebas'),
      'initials', coalesce(nullif(prof.initials, ''), 'CP'),
      'avatarUrl', prof.avatar_url
    ),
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
declare uid uuid := auth.uid();
begin
  perform private.require_permanent_password();
  if not private.is_collection_test_account() or cid is distinct from private.test_account_collection() then
    raise exception 'Los intercambios aún no están habilitados para jugadores.' using errcode = '42501';
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', t.user_id,
      'name', coalesce(nullif(p.name, ''), 'Pruebas'),
      'initials', coalesce(nullif(p.initials, ''), 'PR'),
      'avatarUrl', p.avatar_url,
      'duplicates', coalesce((
        select jsonb_agg(jsonb_build_object('cardId', i.card_id, 'spare', i.quantity - 1) order by c.number)
        from private.test_trade_inventories i
        join public.cards c on c.id = i.card_id and c.collection_id = i.collection_id
        where i.user_id = t.user_id and i.collection_id = cid and i.quantity >= 2
      ), '[]'::jsonb)
    ) order by p.name)
    from private.collection_test_accounts t
    left join public.profiles p on p.id = t.user_id
    where t.collection_id = cid and t.user_id <> uid
  ), '[]'::jsonb);
end;
$$;

create or replace function private.list_trades(cid text)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare uid uuid := auth.uid();
begin
  perform private.require_permanent_password();
  if not private.is_collection_test_account() or cid is distinct from private.test_account_collection() then
    raise exception 'Los intercambios aún no están habilitados para jugadores.' using errcode = '42501';
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', t.id,
      'collectionId', t.collection_id,
      'fromUser', jsonb_build_object('id', t.from_user_id, 'name', coalesce(nullif(pf.name, ''), 'Pruebas'), 'initials', coalesce(nullif(pf.initials, ''), 'PR'), 'avatarUrl', pf.avatar_url),
      'toUser', jsonb_build_object('id', t.to_user_id, 'name', coalesce(nullif(pt.name, ''), 'Pruebas'), 'initials', coalesce(nullif(pt.initials, ''), 'PR'), 'avatarUrl', pt.avatar_url),
      'offeredCards', t.offered_cards,
      'requestedCards', t.requested_cards,
      'offeredPoints', t.offered_points,
      'requestedPoints', t.requested_points,
      'status', t.status,
      'createdAt', t.created_at,
      'resolvedAt', t.resolved_at
    ) order by (t.status = 'pending') desc, t.created_at desc)
    from (
      select * from private.test_trades
      where collection_id = cid and (from_user_id = uid or to_user_id = uid)
      order by (status = 'pending') desc, created_at desc
      limit 50
    ) t
    left join public.profiles pf on pf.id = t.from_user_id
    left join public.profiles pt on pt.id = t.to_user_id
  ), '[]'::jsonb);
end;
$$;

create or replace function private.create_trade(cid text, to_uid uuid, offered text[], requested text[])
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  off_pts integer;
  req_pts integer;
  trade_id uuid;
begin
  perform private.require_permanent_password();
  if not private.is_collection_test_account() or cid is distinct from private.test_account_collection() then
    raise exception 'Los intercambios aún no están habilitados para jugadores.' using errcode = '42501';
  end if;
  if to_uid is null or to_uid = uid
    or not exists (select 1 from private.collection_test_accounts where user_id = to_uid and collection_id = cid) then
    raise exception 'El destinatario de prueba no pertenece a esta colección.' using errcode = '22023';
  end if;

  off_pts := private.validate_test_trade_side(uid, cid, offered);
  req_pts := private.validate_test_trade_side(to_uid, cid, requested);
  if off_pts <= 0 or off_pts <> req_pts then
    raise exception 'El intercambio debe estar equilibrado en puntos (% vs %).', off_pts, req_pts using errcode = '22023';
  end if;

  insert into private.test_trades(collection_id, from_user_id, to_user_id, offered_cards, requested_cards, offered_points, requested_points)
  values (cid, uid, to_uid, offered, requested, off_pts, req_pts)
  returning id into trade_id;

  return jsonb_build_object('id', trade_id, 'trades', private.list_trades(cid));
end;
$$;

create or replace function private.respond_trade(tid uuid, accept boolean)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  tr private.test_trades;
  off_pts integer;
  req_pts integer;
  cid_item text;
begin
  perform private.require_permanent_password();
  if not private.is_collection_test_account() then
    raise exception 'Los intercambios aún no están habilitados para jugadores.' using errcode = '42501';
  end if;

  select * into tr from private.test_trades where id = tid for update;
  if not found or tr.to_user_id <> uid then
    raise exception 'Intercambio no encontrado o no autorizado.' using errcode = '42501';
  end if;
  if tr.status <> 'pending' then
    raise exception 'Este intercambio ya fue respondido.' using errcode = '22023';
  end if;

  if not coalesce(accept, false) then
    update private.test_trades set status = 'rejected', resolved_at = clock_timestamp() where id = tid;
    return jsonb_build_object('status', 'rejected', 'trades', private.list_trades(tr.collection_id));
  end if;

  off_pts := private.validate_test_trade_side(tr.from_user_id, tr.collection_id, tr.offered_cards);
  req_pts := private.validate_test_trade_side(tr.to_user_id, tr.collection_id, tr.requested_cards);
  if off_pts <> req_pts then
    raise exception 'Los puntajes del intercambio ya no coinciden.' using errcode = '22023';
  end if;

  foreach cid_item in array tr.offered_cards loop
    update private.test_trade_inventories set quantity = quantity - 1
    where user_id = tr.from_user_id and collection_id = tr.collection_id and card_id = cid_item and quantity >= 2;
    if not found then
      raise exception 'Una de las cartas ofrecidas ya no está disponible.' using errcode = '22023';
    end if;
    insert into private.test_trade_inventories(user_id, collection_id, card_id, quantity)
    values (tr.to_user_id, tr.collection_id, cid_item, 1)
    on conflict (user_id, collection_id, card_id) do update set quantity = private.test_trade_inventories.quantity + 1;
  end loop;

  foreach cid_item in array tr.requested_cards loop
    update private.test_trade_inventories set quantity = quantity - 1
    where user_id = tr.to_user_id and collection_id = tr.collection_id and card_id = cid_item and quantity >= 2;
    if not found then
      raise exception 'Una de tus cartas ya no tiene copias repetidas disponibles.' using errcode = '22023';
    end if;
    insert into private.test_trade_inventories(user_id, collection_id, card_id, quantity)
    values (tr.from_user_id, tr.collection_id, cid_item, 1)
    on conflict (user_id, collection_id, card_id) do update set quantity = private.test_trade_inventories.quantity + 1;
  end loop;

  update private.test_trades set status = 'accepted', resolved_at = clock_timestamp() where id = tid;
  return jsonb_build_object('status', 'accepted', 'trades', private.list_trades(tr.collection_id));
end;
$$;

create or replace function private.cancel_trade(tid uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  tr private.test_trades;
begin
  perform private.require_permanent_password();
  if not private.is_collection_test_account() then
    raise exception 'Los intercambios aún no están habilitados para jugadores.' using errcode = '42501';
  end if;
  select * into tr from private.test_trades where id = tid for update;
  if not found or tr.from_user_id <> uid then
    raise exception 'Intercambio no encontrado o no autorizado.' using errcode = '42501';
  end if;
  if tr.status <> 'pending' then
    raise exception 'Este intercambio ya fue resuelto.' using errcode = '22023';
  end if;
  update private.test_trades set status = 'cancelled', resolved_at = clock_timestamp() where id = tid;
  return jsonb_build_object('status', 'cancelled', 'trades', private.list_trades(tr.collection_id));
end;
$$;
