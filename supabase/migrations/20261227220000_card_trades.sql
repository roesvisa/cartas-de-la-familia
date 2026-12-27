-- Point-based duplicate card trading between members of the same collection.
-- Scale: Común = 1 pt, Rara = 3 pts, Especial = 6 pts. Max 6 cards per side.
-- Exact point equality required. Members can only trade spare copies (quantity >= 2).
create function private.card_trade_points(category text)
returns integer language sql immutable set search_path = ''
as $$
  select case category
    when 'Común' then 1
    when 'Rara' then 3
    when 'Especial' then 6
    else 0
  end;
$$;
revoke all on function private.card_trade_points(text) from public, anon, authenticated;

create table public.trades (
  id uuid primary key default gen_random_uuid(),
  collection_id text not null references public.collections(id),
  from_user_id uuid not null references public.profiles(id) on delete cascade,
  to_user_id uuid not null references public.profiles(id) on delete cascade,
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
create index trades_collection_status on public.trades(collection_id, status, created_at desc);
create index trades_from_user on public.trades(from_user_id, collection_id);
create index trades_to_user on public.trades(to_user_id, collection_id);

alter table public.trades enable row level security;
revoke all on public.trades from public, anon, authenticated;
grant select on public.trades to authenticated;
create policy own_trades on public.trades for select to authenticated
using (from_user_id = (select auth.uid()) or to_user_id = (select auth.uid()));

create function private.validate_trade_side(uid uuid, cid text, card_ids text[])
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
    from public.inventory i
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
revoke all on function private.validate_trade_side(uuid, text, text[]) from public, anon, authenticated;

create function private.trade_partners(cid text)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare uid uuid := auth.uid();
begin
  perform private.require_permanent_password();
  if uid is null or private.is_collection_test_account()
    or not exists (select 1 from public.memberships where user_id = uid and collection_id = cid) then
    raise exception 'No tienes acceso a los intercambios de esta colección.' using errcode = '42501';
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', p.id,
      'name', p.name,
      'initials', p.initials,
      'avatarUrl', p.avatar_url,
      'duplicates', coalesce((
        select jsonb_agg(jsonb_build_object('cardId', i.card_id, 'spare', i.quantity - 1) order by c.number)
        from public.inventory i
        join public.cards c on c.id = i.card_id and c.collection_id = i.collection_id
        where i.user_id = p.id and i.collection_id = cid and i.quantity >= 2
      ), '[]'::jsonb)
    ) order by p.name)
    from public.memberships m
    join public.profiles p on p.id = m.user_id
    where m.collection_id = cid and m.user_id <> uid
  ), '[]'::jsonb);
end;
$$;

create function private.list_trades(cid text)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare uid uuid := auth.uid();
begin
  perform private.require_permanent_password();
  if uid is null or private.is_collection_test_account()
    or not exists (select 1 from public.memberships where user_id = uid and collection_id = cid) then
    raise exception 'No tienes acceso a los intercambios de esta colección.' using errcode = '42501';
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', t.id,
      'collectionId', t.collection_id,
      'fromUser', jsonb_build_object('id', pf.id, 'name', pf.name, 'initials', pf.initials, 'avatarUrl', pf.avatar_url),
      'toUser', jsonb_build_object('id', pt.id, 'name', pt.name, 'initials', pt.initials, 'avatarUrl', pt.avatar_url),
      'offeredCards', t.offered_cards,
      'requestedCards', t.requested_cards,
      'offeredPoints', t.offered_points,
      'requestedPoints', t.requested_points,
      'status', t.status,
      'createdAt', t.created_at,
      'resolvedAt', t.resolved_at
    ) order by (t.status = 'pending') desc, t.created_at desc)
    from (
      select * from public.trades
      where collection_id = cid and (from_user_id = uid or to_user_id = uid)
      order by (status = 'pending') desc, created_at desc
      limit 50
    ) t
    join public.profiles pf on pf.id = t.from_user_id
    join public.profiles pt on pt.id = t.to_user_id
  ), '[]'::jsonb);
end;
$$;

create function private.create_trade(cid text, to_uid uuid, offered text[], requested text[])
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  off_pts integer;
  req_pts integer;
  trade_id uuid;
begin
  perform private.require_permanent_password();
  if uid is null or private.is_collection_test_account()
    or not exists (select 1 from public.memberships where user_id = uid and collection_id = cid) then
    raise exception 'No tienes acceso a los intercambios de esta colección.' using errcode = '42501';
  end if;
  if to_uid is null or to_uid = uid
    or not exists (select 1 from public.memberships where user_id = to_uid and collection_id = cid) then
    raise exception 'El destinatario no pertenece a esta colección.' using errcode = '22023';
  end if;

  off_pts := private.validate_trade_side(uid, cid, offered);
  req_pts := private.validate_trade_side(to_uid, cid, requested);
  if off_pts <= 0 or off_pts <> req_pts then
    raise exception 'El intercambio debe estar equilibrado en puntos (actual: % vs %).', off_pts, req_pts using errcode = '22023';
  end if;

  insert into public.trades(collection_id, from_user_id, to_user_id, offered_cards, requested_cards, offered_points, requested_points)
  values (cid, uid, to_uid, offered, requested, off_pts, req_pts)
  returning id into trade_id;

  return jsonb_build_object('id', trade_id, 'trades', private.list_trades(cid));
end;
$$;

create function private.respond_trade(tid uuid, accept boolean)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  tr public.trades;
  off_pts integer;
  req_pts integer;
  cid_item text;
begin
  perform private.require_permanent_password();
  if uid is null or private.is_collection_test_account() then
    raise exception 'No tienes acceso a este intercambio.' using errcode = '42501';
  end if;

  select * into tr from public.trades where id = tid for update;
  if not found or tr.to_user_id <> uid then
    raise exception 'Intercambio no encontrado o no autorizado.' using errcode = '42501';
  end if;
  if tr.status <> 'pending' then
    raise exception 'Este intercambio ya fue respondido.' using errcode = '22023';
  end if;

  if not coalesce(accept, false) then
    update public.trades set status = 'rejected', resolved_at = clock_timestamp() where id = tid;
    return jsonb_build_object('status', 'rejected', 'trades', private.list_trades(tr.collection_id));
  end if;

  -- Lock both memberships in canonical UUID order to avoid deadlocks.
  perform 1 from public.memberships
  where collection_id = tr.collection_id and user_id in (tr.from_user_id, tr.to_user_id)
  order by user_id for update;

  off_pts := private.validate_trade_side(tr.from_user_id, tr.collection_id, tr.offered_cards);
  req_pts := private.validate_trade_side(tr.to_user_id, tr.collection_id, tr.requested_cards);
  if off_pts <> req_pts then
    raise exception 'Los puntajes del intercambio ya no coinciden.' using errcode = '22023';
  end if;

  foreach cid_item in array tr.offered_cards loop
    update public.inventory set quantity = quantity - 1
    where user_id = tr.from_user_id and collection_id = tr.collection_id and card_id = cid_item and quantity >= 2;
    if not found then
      raise exception 'Una de las cartas ofrecidas ya no está disponible.' using errcode = '22023';
    end if;
    insert into public.inventory(user_id, collection_id, card_id, quantity)
    values (tr.to_user_id, tr.collection_id, cid_item, 1)
    on conflict (user_id, collection_id, card_id) do update set quantity = public.inventory.quantity + 1;
  end loop;

  foreach cid_item in array tr.requested_cards loop
    update public.inventory set quantity = quantity - 1
    where user_id = tr.to_user_id and collection_id = tr.collection_id and card_id = cid_item and quantity >= 2;
    if not found then
      raise exception 'Una de tus cartas ya no tiene copias repetidas disponibles.' using errcode = '22023';
    end if;
    insert into public.inventory(user_id, collection_id, card_id, quantity)
    values (tr.from_user_id, tr.collection_id, cid_item, 1)
    on conflict (user_id, collection_id, card_id) do update set quantity = public.inventory.quantity + 1;
  end loop;

  update public.trades set status = 'accepted', resolved_at = clock_timestamp() where id = tid;
  return jsonb_build_object('status', 'accepted', 'trades', private.list_trades(tr.collection_id));
end;
$$;

create function private.cancel_trade(tid uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  tr public.trades;
begin
  perform private.require_permanent_password();
  if uid is null or private.is_collection_test_account() then
    raise exception 'No tienes acceso a este intercambio.' using errcode = '42501';
  end if;
  select * into tr from public.trades where id = tid for update;
  if not found or tr.from_user_id <> uid then
    raise exception 'Intercambio no encontrado o no autorizado.' using errcode = '42501';
  end if;
  if tr.status <> 'pending' then
    raise exception 'Este intercambio ya fue resuelto.' using errcode = '22023';
  end if;
  update public.trades set status = 'cancelled', resolved_at = clock_timestamp() where id = tid;
  return jsonb_build_object('status', 'cancelled', 'trades', private.list_trades(tr.collection_id));
end;
$$;

create function public.trade_partners(cid text) returns jsonb language sql stable security invoker set search_path = '' as $$ select private.trade_partners(cid) $$;
create function public.list_trades(cid text) returns jsonb language sql stable security invoker set search_path = '' as $$ select private.list_trades(cid) $$;
create function public.create_trade(cid text, to_uid uuid, offered text[], requested text[]) returns jsonb language sql security invoker set search_path = '' as $$ select private.create_trade(cid, to_uid, offered, requested) $$;
create function public.respond_trade(tid uuid, accept boolean) returns jsonb language sql security invoker set search_path = '' as $$ select private.respond_trade(tid, accept) $$;
create function public.cancel_trade(tid uuid) returns jsonb language sql security invoker set search_path = '' as $$ select private.cancel_trade(tid) $$;

revoke all on function
  private.trade_partners(text), public.trade_partners(text),
  private.list_trades(text), public.list_trades(text),
  private.create_trade(text, uuid, text[], text[]), public.create_trade(text, uuid, text[], text[]),
  private.respond_trade(uuid, boolean), public.respond_trade(uuid, boolean),
  private.cancel_trade(uuid), public.cancel_trade(uuid)
from public, anon, authenticated;

grant execute on function
  private.trade_partners(text), public.trade_partners(text),
  private.list_trades(text), public.list_trades(text),
  private.create_trade(text, uuid, text[], text[]), public.create_trade(text, uuid, text[], text[]),
  private.respond_trade(uuid, boolean), public.respond_trade(uuid, boolean),
  private.cancel_trade(uuid), public.cancel_trade(uuid)
to authenticated;
