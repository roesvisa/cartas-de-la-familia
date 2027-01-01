-- Enable card-first, one-for-one trading for real members of familia-2026.
-- Isolated test accounts (pruebas@familia.cl, pruebas2@familia.cl) remain completely
-- separated on private.test_trade_inventories / private.test_trades.

alter table public.trades add column if not exists flow_version integer not null default 1;
alter table public.trades alter column flow_version set default 2;
alter table public.trades add column if not exists expires_at timestamptz;
alter table public.trades add column if not exists resolution_reason text;
alter table public.trades add column if not exists from_seen_at timestamptz;

update public.trades
set status = 'cancelled', resolved_at = clock_timestamp(), resolution_reason = 'legacy'
where status = 'pending' and flow_version = 1;

create table if not exists private.family_trade_participation (
  user_id uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null default false,
  updated_at timestamptz not null default clock_timestamp()
);
alter table private.family_trade_participation enable row level security;
revoke all on private.family_trade_participation from public, anon, authenticated;

create table if not exists private.family_trade_watch (
  user_id uuid not null references auth.users(id) on delete cascade,
  card_id text not null references public.cards(id) on delete cascade,
  primary key(user_id, card_id)
);
alter table private.family_trade_watch enable row level security;
revoke all on private.family_trade_watch from public, anon, authenticated;

-- Helper: true when caller is one of the isolated familia-2026 trade test accounts.
create or replace function private.is_test_trade_account(uid uuid, cid text)
returns boolean language sql stable security definer set search_path = '' as $$
  select cid = 'familia-2026'
    and uid is not null
    and exists (select 1 from private.trade_mvp_accounts a where a.user_id = uid)
    and exists (select 1 from private.collection_test_accounts t where t.user_id = uid and t.collection_id = cid);
$$;
revoke all on function private.is_test_trade_account(uuid, text) from public, anon, authenticated;

-- Helper: true when caller is a real member of familia-2026 (non-test).
create or replace function private.is_family_trade_member(uid uuid, cid text)
returns boolean language sql stable security definer set search_path = '' as $$
  select cid = 'familia-2026'
    and uid is not null
    and not exists (select 1 from private.collection_test_accounts t where t.user_id = uid and t.collection_id = cid)
    and exists (select 1 from public.memberships m where m.user_id = uid and m.collection_id = cid);
$$;
revoke all on function private.is_family_trade_member(uuid, text) from public, anon, authenticated;

create or replace function private.require_trade_access(cid text)
returns text language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  perform private.require_permanent_password();
  if private.is_test_trade_account(uid, cid) then
    return 'test';
  end if;
  if private.is_family_trade_member(uid, cid) then
    return 'family';
  end if;
  raise exception 'Los intercambios no están disponibles para esta cuenta.' using errcode = '42501';
end;
$$;
revoke all on function private.require_trade_access(text) from public, anon, authenticated;

create or replace function private.family_trade_enabled(uid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select p.enabled from private.family_trade_participation p where p.user_id = uid), false)
$$;
revoke all on function private.family_trade_enabled(uuid) from public, anon, authenticated;

-- Expose tradesAccess = true on the real collection snapshot for familia-2026 members.
do $$
begin
  if not exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private' and p.proname = 'collection_snapshot_legacy'
  ) then
    alter function private.collection_snapshot(text) rename to collection_snapshot_legacy;
    revoke all on function private.collection_snapshot_legacy(text) from public, anon, authenticated;
  end if;
end $$;

create or replace function private.collection_snapshot(cid text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare snap jsonb;
begin
  snap := private.collection_snapshot_legacy(cid);
  snap := jsonb_set(snap, '{tradesAccess}', to_jsonb(
    cid = 'familia-2026' and exists (
      select 1 from public.memberships m where m.user_id = auth.uid() and m.collection_id = 'familia-2026'
    )
  ));
  return snap;
end;
$$;
revoke all on function private.collection_snapshot(text) from public, anon, authenticated;
grant execute on function private.collection_snapshot(text) to authenticated;

create or replace function private.trade_mvp_state(cid text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  mode text;
begin
  mode := private.require_trade_access(cid);
  if mode = 'test' then
    update private.test_trades set status='cancelled', resolved_at=clock_timestamp(), resolution_reason='expired'
    where flow_version=2 and status='pending' and expires_at <= clock_timestamp()
      and collection_id=cid and (from_user_id=uid or to_user_id=uid);
    return jsonb_build_object(
      'enabled', private.trade_mvp_enabled(uid),
      'availableCardIds', coalesce((select jsonb_agg(distinct i.card_id) from private.test_trade_inventories i
        join private.trade_mvp_participation p on p.user_id=i.user_id and p.enabled
        join private.collection_test_accounts scope on scope.user_id=i.user_id and scope.collection_id=cid
        where private.trade_mvp_enabled(uid) and i.collection_id=cid and i.user_id<>uid and i.quantity>=2), '[]'::jsonb),
      'watchIds', coalesce((select jsonb_agg(w.card_id) from private.trade_mvp_watch w
        where w.user_id=uid and not exists (select 1 from private.test_trade_inventories i
          where i.user_id=uid and i.collection_id=cid and i.card_id=w.card_id)), '[]'::jsonb)
    );
  end if;

  update public.trades set status='cancelled', resolved_at=clock_timestamp(), resolution_reason='expired'
  where flow_version=2 and status='pending' and expires_at <= clock_timestamp()
    and collection_id=cid and (from_user_id=uid or to_user_id=uid);
  return jsonb_build_object(
    'enabled', private.family_trade_enabled(uid),
    'availableCardIds', coalesce((select jsonb_agg(distinct i.card_id) from public.inventory i
      join private.family_trade_participation p on p.user_id=i.user_id and p.enabled
      join public.memberships m on m.user_id=i.user_id and m.collection_id=cid
      where private.family_trade_enabled(uid) and i.collection_id=cid and i.user_id<>uid and i.quantity>=2), '[]'::jsonb),
    'watchIds', coalesce((select jsonb_agg(w.card_id) from private.family_trade_watch w
      where w.user_id=uid and not exists (select 1 from public.inventory i
        where i.user_id=uid and i.collection_id=cid and i.card_id=w.card_id and i.quantity>0)), '[]'::jsonb)
  );
end;
$$;

create or replace function private.set_trade_mvp_participation(cid text, value boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  mode text;
begin
  mode := private.require_trade_access(cid);
  perform pg_catalog.pg_advisory_xact_lock(2026123101);
  if mode = 'test' then
    insert into private.trade_mvp_participation(user_id,enabled,updated_at)
    values(uid,coalesce(value,false),clock_timestamp())
    on conflict(user_id) do update set enabled=excluded.enabled, updated_at=excluded.updated_at;
    if not coalesce(value,false) then
      update private.test_trades set status='cancelled', resolved_at=clock_timestamp(), resolution_reason='participation_disabled'
      where flow_version=2 and status='pending' and collection_id=cid
        and (from_user_id=uid or to_user_id=uid);
    end if;
  else
    insert into private.family_trade_participation(user_id,enabled,updated_at)
    values(uid,coalesce(value,false),clock_timestamp())
    on conflict(user_id) do update set enabled=excluded.enabled, updated_at=excluded.updated_at;
    if not coalesce(value,false) then
      update public.trades set status='cancelled', resolved_at=clock_timestamp(), resolution_reason='participation_disabled'
      where flow_version=2 and status='pending' and collection_id=cid
        and (from_user_id=uid or to_user_id=uid);
    end if;
  end if;
  return private.trade_mvp_state(cid);
end;
$$;

create or replace function private.set_trade_mvp_watch(cid text, card_key text, value boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  mode text;
begin
  mode := private.require_trade_access(cid);
  if not exists (select 1 from public.cards c where c.id=card_key and c.collection_id=cid) then
    raise exception 'La carta no pertenece a esta colección.' using errcode='22023';
  end if;
  if mode = 'test' then
    if coalesce(value,false) then
      if exists (select 1 from private.test_trade_inventories i where i.user_id=uid and i.collection_id=cid and i.card_id=card_key) then
        raise exception 'Ya tienes esta carta.' using errcode='22023';
      end if;
      insert into private.trade_mvp_watch(user_id,card_id) values(uid,card_key) on conflict do nothing;
    else
      delete from private.trade_mvp_watch where user_id=uid and card_id=card_key;
    end if;
  else
    if coalesce(value,false) then
      if exists (select 1 from public.inventory i where i.user_id=uid and i.collection_id=cid and i.card_id=card_key and i.quantity>0) then
        raise exception 'Ya tienes esta carta.' using errcode='22023';
      end if;
      insert into private.family_trade_watch(user_id,card_id) values(uid,card_key) on conflict do nothing;
    else
      delete from private.family_trade_watch where user_id=uid and card_id=card_key;
    end if;
  end if;
  return private.trade_mvp_state(cid);
end;
$$;

create or replace function private.trade_partners(cid text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  mode text;
begin
  mode := private.require_trade_access(cid);
  if mode = 'test' then
    if not private.trade_mvp_enabled(uid) then return '[]'::jsonb; end if;
    return coalesce((select jsonb_agg(jsonb_build_object(
      'id', a.user_id, 'name', coalesce(nullif(p.name,''),'Pruebas'),
      'initials',coalesce(nullif(p.initials,''),'PR'),'avatarUrl',p.avatar_url,
      'duplicates', coalesce((select jsonb_agg(jsonb_build_object('cardId',i.card_id,'spare',i.quantity-1) order by c.number)
        from private.test_trade_inventories i join public.cards c on c.id=i.card_id and c.collection_id=i.collection_id
        where i.user_id=a.user_id and i.collection_id=cid and i.quantity>=2),'[]'::jsonb),
      'needs', coalesce((select jsonb_agg(c.id order by c.number) from public.cards c where c.collection_id=cid
        and not exists (select 1 from private.test_trade_inventories i where i.user_id=a.user_id and i.collection_id=cid and i.card_id=c.id)),'[]'::jsonb)
    ) order by p.name)
    from private.trade_mvp_accounts a
    join private.collection_test_accounts scope on scope.user_id=a.user_id and scope.collection_id=cid
    join private.trade_mvp_participation tp on tp.user_id=a.user_id and tp.enabled
    left join public.profiles p on p.id=a.user_id
    where a.user_id<>uid and exists (
      select 1 from private.test_trade_inventories theirs
      join public.cards wanted on wanted.id=theirs.card_id and wanted.collection_id=cid
      join private.test_trade_inventories mine on mine.user_id=uid and mine.collection_id=cid and mine.quantity>=2
      join public.cards offered on offered.id=mine.card_id and offered.collection_id=cid and offered.category=wanted.category
      where theirs.user_id=a.user_id and theirs.collection_id=cid and theirs.quantity>=2
        and not exists (select 1 from private.test_trade_inventories x where x.user_id=uid and x.collection_id=cid and x.card_id=theirs.card_id)
        and not exists (select 1 from private.test_trade_inventories x where x.user_id=a.user_id and x.collection_id=cid and x.card_id=mine.card_id)
    )), '[]'::jsonb);
  end if;

  if not private.family_trade_enabled(uid) then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
    'id', m.user_id, 'name', coalesce(nullif(p.name,''),'Familia'),
    'initials',coalesce(nullif(p.initials,''),'FA'),'avatarUrl',p.avatar_url,
    'duplicates', coalesce((select jsonb_agg(jsonb_build_object('cardId',i.card_id,'spare',i.quantity-1) order by c.number)
      from public.inventory i join public.cards c on c.id=i.card_id and c.collection_id=i.collection_id
      where i.user_id=m.user_id and i.collection_id=cid and i.quantity>=2),'[]'::jsonb),
    'needs', coalesce((select jsonb_agg(c.id order by c.number) from public.cards c where c.collection_id=cid
      and not exists (select 1 from public.inventory i where i.user_id=m.user_id and i.collection_id=cid and i.card_id=c.id and i.quantity>0)),'[]'::jsonb)
  ) order by p.name)
  from public.memberships m
  join private.family_trade_participation tp on tp.user_id=m.user_id and tp.enabled
  left join public.profiles p on p.id=m.user_id
  where m.collection_id=cid and m.user_id<>uid
    and not exists (select 1 from private.collection_test_accounts t where t.user_id=m.user_id and t.collection_id=cid)
    and exists (
      select 1 from public.inventory theirs
      join public.cards wanted on wanted.id=theirs.card_id and wanted.collection_id=cid
      join public.inventory mine on mine.user_id=uid and mine.collection_id=cid and mine.quantity>=2
      join public.cards offered on offered.id=mine.card_id and offered.collection_id=cid and offered.category=wanted.category
      where theirs.user_id=m.user_id and theirs.collection_id=cid and theirs.quantity>=2
        and not exists (select 1 from public.inventory x where x.user_id=uid and x.collection_id=cid and x.card_id=theirs.card_id and x.quantity>0)
        and not exists (select 1 from public.inventory x where x.user_id=m.user_id and x.collection_id=cid and x.card_id=mine.card_id and x.quantity>0)
    )), '[]'::jsonb);
end;
$$;

create or replace function private.list_trades(cid text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  mode text;
begin
  mode := private.require_trade_access(cid);
  if mode = 'test' then
    update private.test_trades set status='cancelled',resolved_at=clock_timestamp(),resolution_reason='expired'
    where flow_version=2 and status='pending' and expires_at<=clock_timestamp()
      and collection_id=cid and (from_user_id=uid or to_user_id=uid);
    return coalesce((select jsonb_agg(jsonb_build_object(
      'id',t.id,'collectionId',t.collection_id,
      'fromUser',jsonb_build_object('id',t.from_user_id,'name',coalesce(nullif(pf.name,''),'Pruebas'),'initials',coalesce(nullif(pf.initials,''),'PR'),'avatarUrl',pf.avatar_url),
      'toUser',jsonb_build_object('id',t.to_user_id,'name',coalesce(nullif(pt.name,''),'Pruebas'),'initials',coalesce(nullif(pt.initials,''),'PR'),'avatarUrl',pt.avatar_url),
      'offeredCards',t.offered_cards,'requestedCards',t.requested_cards,
      'offeredPoints',t.offered_points,'requestedPoints',t.requested_points,
      'status',t.status,'createdAt',t.created_at,'resolvedAt',t.resolved_at,'expiresAt',t.expires_at,
      'resolutionReason',t.resolution_reason,'fromSeenAt',case when t.from_user_id=uid then t.from_seen_at else null end
    ) order by (t.status='pending') desc,
      (t.status='accepted' and t.from_user_id=uid and t.from_seen_at is null) desc,t.created_at desc)
    from (select * from private.test_trades where flow_version=2 and collection_id=cid
      and (from_user_id=uid or to_user_id=uid)
      order by (status='pending') desc,
        (status='accepted' and from_user_id=uid and from_seen_at is null) desc,created_at desc limit 50) t
    left join public.profiles pf on pf.id=t.from_user_id
    left join public.profiles pt on pt.id=t.to_user_id), '[]'::jsonb);
  end if;

  update public.trades set status='cancelled',resolved_at=clock_timestamp(),resolution_reason='expired'
  where flow_version=2 and status='pending' and expires_at<=clock_timestamp()
    and collection_id=cid and (from_user_id=uid or to_user_id=uid);
  return coalesce((select jsonb_agg(jsonb_build_object(
    'id',t.id,'collectionId',t.collection_id,
    'fromUser',jsonb_build_object('id',t.from_user_id,'name',coalesce(nullif(pf.name,''),'Familia'),'initials',coalesce(nullif(pf.initials,''),'FA'),'avatarUrl',pf.avatar_url),
    'toUser',jsonb_build_object('id',t.to_user_id,'name',coalesce(nullif(pt.name,''),'Familia'),'initials',coalesce(nullif(pt.initials,''),'FA'),'avatarUrl',pt.avatar_url),
    'offeredCards',t.offered_cards,'requestedCards',t.requested_cards,
    'offeredPoints',t.offered_points,'requestedPoints',t.requested_points,
    'status',t.status,'createdAt',t.created_at,'resolvedAt',t.resolved_at,'expiresAt',t.expires_at,
    'resolutionReason',t.resolution_reason,'fromSeenAt',case when t.from_user_id=uid then t.from_seen_at else null end
  ) order by (t.status='pending') desc,
    (t.status='accepted' and t.from_user_id=uid and t.from_seen_at is null) desc,t.created_at desc)
  from (select * from public.trades where flow_version=2 and collection_id=cid
    and (from_user_id=uid or to_user_id=uid)
    order by (status='pending') desc,
      (status='accepted' and from_user_id=uid and from_seen_at is null) desc,created_at desc limit 50) t
  left join public.profiles pf on pf.id=t.from_user_id
  left join public.profiles pt on pt.id=t.to_user_id), '[]'::jsonb);
end;
$$;

create or replace function private.create_trade(cid text, to_uid uuid, offered text[], requested text[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  mode text;
  give_card text; get_card text; give_category text; get_category text; new_id uuid;
begin
  mode := private.require_trade_access(cid);
  perform pg_catalog.pg_advisory_xact_lock(2026123101);
  if cardinality(offered) <> 1 or cardinality(requested) <> 1 then
    raise exception 'Elige una carta para entregar y una para recibir.' using errcode='22023';
  end if;
  give_card := offered[1]; get_card := requested[1];
  select c.category into give_category from public.cards c where c.id=give_card and c.collection_id=cid;
  select c.category into get_category from public.cards c where c.id=get_card and c.collection_id=cid;
  if give_category is null or get_category is null or give_category<>get_category then
    raise exception 'Las dos cartas deben ser de la misma rareza y colección.' using errcode='22023';
  end if;

  if mode = 'test' then
    if not private.trade_mvp_enabled(uid) or to_uid=uid or not private.trade_mvp_enabled(to_uid)
      or not exists (select 1 from private.trade_mvp_accounts a where a.user_id=to_uid)
      or not exists (select 1 from private.collection_test_accounts t where t.user_id=to_uid and t.collection_id=cid) then
      raise exception 'Esta persona no está disponible para intercambiar.' using errcode='22023';
    end if;
    if not exists (select 1 from private.test_trade_inventories i where i.user_id=uid and i.collection_id=cid and i.card_id=give_card and i.quantity>=2)
      or not exists (select 1 from private.test_trade_inventories i where i.user_id=to_uid and i.collection_id=cid and i.card_id=get_card and i.quantity>=2)
      or exists (select 1 from private.test_trade_inventories i where i.user_id=uid and i.collection_id=cid and i.card_id=get_card)
      or exists (select 1 from private.test_trade_inventories i where i.user_id=to_uid and i.collection_id=cid and i.card_id=give_card) then
      raise exception 'Ya no hay una coincidencia recíproca disponible.' using errcode='22023';
    end if;
    update private.test_trades set status='cancelled',resolved_at=clock_timestamp(),resolution_reason='expired'
      where flow_version=2 and status='pending' and expires_at<=clock_timestamp() and from_user_id=uid;
    if (select count(*) from private.test_trades where flow_version=2 and status='pending' and from_user_id=uid) >= 5 then
      raise exception 'Ya tienes cinco propuestas pendientes. Espera una respuesta o cancela alguna.' using errcode='22023';
    end if;
    if exists (select 1 from private.test_trades where flow_version=2 and status='pending'
      and from_user_id=uid and to_user_id=to_uid and offered_cards=offered and requested_cards=requested) then
      raise exception 'Ya enviaste esta misma propuesta.' using errcode='22023';
    end if;
    insert into private.test_trades(collection_id,from_user_id,to_user_id,offered_cards,requested_cards,offered_points,requested_points,flow_version,expires_at)
    values(cid,uid,to_uid,offered,requested,private.card_trade_points(give_category),private.card_trade_points(get_category),2,clock_timestamp()+interval '48 hours')
    returning id into new_id;
    return jsonb_build_object('id',new_id);
  end if;

  if not private.family_trade_enabled(uid) or to_uid=uid or not private.family_trade_enabled(to_uid)
    or not private.is_family_trade_member(to_uid, cid) then
    raise exception 'Esta persona no está disponible para intercambiar.' using errcode='22023';
  end if;
  if not exists (select 1 from public.inventory i where i.user_id=uid and i.collection_id=cid and i.card_id=give_card and i.quantity>=2)
    or not exists (select 1 from public.inventory i where i.user_id=to_uid and i.collection_id=cid and i.card_id=get_card and i.quantity>=2)
    or exists (select 1 from public.inventory i where i.user_id=uid and i.collection_id=cid and i.card_id=get_card and i.quantity>0)
    or exists (select 1 from public.inventory i where i.user_id=to_uid and i.collection_id=cid and i.card_id=give_card and i.quantity>0) then
    raise exception 'Ya no hay una coincidencia recíproca disponible.' using errcode='22023';
  end if;
  update public.trades set status='cancelled',resolved_at=clock_timestamp(),resolution_reason='expired'
    where flow_version=2 and status='pending' and expires_at<=clock_timestamp() and from_user_id=uid;
  if (select count(*) from public.trades where flow_version=2 and status='pending' and from_user_id=uid) >= 5 then
    raise exception 'Ya tienes cinco propuestas pendientes. Espera una respuesta o cancela alguna.' using errcode='22023';
  end if;
  if exists (select 1 from public.trades where flow_version=2 and status='pending'
    and from_user_id=uid and to_user_id=to_uid and offered_cards=offered and requested_cards=requested) then
    raise exception 'Ya enviaste esta misma propuesta.' using errcode='22023';
  end if;
  insert into public.trades(collection_id,from_user_id,to_user_id,offered_cards,requested_cards,offered_points,requested_points,flow_version,expires_at)
  values(cid,uid,to_uid,offered,requested,private.card_trade_points(give_category),private.card_trade_points(get_category),2,clock_timestamp()+interval '48 hours')
  returning id into new_id;
  return jsonb_build_object('id',new_id);
end;
$$;

create or replace function private.respond_trade(tid uuid, accept boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  mode text;
  tr_test private.test_trades;
  tr public.trades;
  give_card text; get_card text; giver_qty integer; receiver_qty integer;
begin
  mode := private.require_trade_access('familia-2026');
  perform pg_catalog.pg_advisory_xact_lock(2026123101);
  if mode = 'test' then
    select * into tr_test from private.test_trades where id=tid and flow_version=2 for update;
    if not found or tr_test.to_user_id<>uid then
      raise exception 'Propuesta no encontrada o sin permiso.' using errcode='42501';
    end if;
    if tr_test.status<>'pending' then
      raise exception 'Esta propuesta ya no está pendiente.' using errcode='22023';
    end if;
    if tr_test.expires_at<=clock_timestamp() then
      update private.test_trades set status='cancelled',resolved_at=clock_timestamp(),resolution_reason='expired' where id=tid;
      return jsonb_build_object('status','cancelled','reason','expired');
    end if;
    if not coalesce(accept,false) then
      update private.test_trades set status='rejected',resolved_at=clock_timestamp() where id=tid;
      return jsonb_build_object('status','rejected');
    end if;
    perform 1 from private.collection_test_accounts where user_id=least(tr_test.from_user_id,tr_test.to_user_id) and collection_id=tr_test.collection_id for update;
    perform 1 from private.collection_test_accounts where user_id=greatest(tr_test.from_user_id,tr_test.to_user_id) and collection_id=tr_test.collection_id for update;
    give_card:=tr_test.offered_cards[1]; get_card:=tr_test.requested_cards[1];
    select quantity into giver_qty from private.test_trade_inventories
      where user_id=tr_test.from_user_id and collection_id=tr_test.collection_id and card_id=give_card;
    select quantity into receiver_qty from private.test_trade_inventories
      where user_id=tr_test.to_user_id and collection_id=tr_test.collection_id and card_id=get_card;
    if not private.trade_mvp_enabled(tr_test.from_user_id) or not private.trade_mvp_enabled(tr_test.to_user_id)
      or not exists (select 1 from private.collection_test_accounts t where t.user_id=tr_test.from_user_id and t.collection_id=tr_test.collection_id)
      or not exists (select 1 from private.collection_test_accounts t where t.user_id=tr_test.to_user_id and t.collection_id=tr_test.collection_id)
      or coalesce(giver_qty,0)<2 or coalesce(receiver_qty,0)<2
      or exists (select 1 from private.test_trade_inventories where user_id=tr_test.from_user_id and collection_id=tr_test.collection_id and card_id=get_card)
      or exists (select 1 from private.test_trade_inventories where user_id=tr_test.to_user_id and collection_id=tr_test.collection_id and card_id=give_card)
      or cardinality(tr_test.offered_cards)<>1 or cardinality(tr_test.requested_cards)<>1
      or (select category from public.cards where id=give_card and collection_id=tr_test.collection_id)
         is distinct from (select category from public.cards where id=get_card and collection_id=tr_test.collection_id) then
      update private.test_trades set status='cancelled',resolved_at=clock_timestamp(),resolution_reason='unavailable' where id=tid;
      return jsonb_build_object('status','cancelled','reason','unavailable');
    end if;
    update private.test_trade_inventories set quantity=quantity-1
      where user_id=tr_test.from_user_id and collection_id=tr_test.collection_id and card_id=give_card;
    update private.test_trade_inventories set quantity=quantity-1
      where user_id=tr_test.to_user_id and collection_id=tr_test.collection_id and card_id=get_card;
    insert into private.test_trade_inventories(user_id,collection_id,card_id,quantity)
      values(tr_test.to_user_id,tr_test.collection_id,give_card,1),(tr_test.from_user_id,tr_test.collection_id,get_card,1);
    delete from private.trade_mvp_watch where (user_id=tr_test.to_user_id and card_id=give_card)
      or (user_id=tr_test.from_user_id and card_id=get_card);
    update private.test_trades set status='accepted',resolved_at=clock_timestamp() where id=tid;
    return jsonb_build_object('status','accepted');
  end if;

  select * into tr from public.trades where id=tid and flow_version=2 for update;
  if not found or tr.to_user_id<>uid then
    raise exception 'Propuesta no encontrada o sin permiso.' using errcode='42501';
  end if;
  if tr.status<>'pending' then
    raise exception 'Esta propuesta ya no está pendiente.' using errcode='22023';
  end if;
  if tr.expires_at<=clock_timestamp() then
    update public.trades set status='cancelled',resolved_at=clock_timestamp(),resolution_reason='expired' where id=tid;
    return jsonb_build_object('status','cancelled','reason','expired');
  end if;
  if not coalesce(accept,false) then
    update public.trades set status='rejected',resolved_at=clock_timestamp() where id=tid;
    return jsonb_build_object('status','rejected');
  end if;
  perform 1 from public.memberships where user_id=least(tr.from_user_id,tr.to_user_id) and collection_id=tr.collection_id for update;
  perform 1 from public.memberships where user_id=greatest(tr.from_user_id,tr.to_user_id) and collection_id=tr.collection_id for update;
  give_card:=tr.offered_cards[1]; get_card:=tr.requested_cards[1];
  select quantity into giver_qty from public.inventory
    where user_id=tr.from_user_id and collection_id=tr.collection_id and card_id=give_card;
  select quantity into receiver_qty from public.inventory
    where user_id=tr.to_user_id and collection_id=tr.collection_id and card_id=get_card;
  if not private.family_trade_enabled(tr.from_user_id) or not private.family_trade_enabled(tr.to_user_id)
    or not private.is_family_trade_member(tr.from_user_id, tr.collection_id)
    or not private.is_family_trade_member(tr.to_user_id, tr.collection_id)
    or coalesce(giver_qty,0)<2 or coalesce(receiver_qty,0)<2
    or exists (select 1 from public.inventory where user_id=tr.from_user_id and collection_id=tr.collection_id and card_id=get_card and quantity>0)
    or exists (select 1 from public.inventory where user_id=tr.to_user_id and collection_id=tr.collection_id and card_id=give_card and quantity>0)
    or cardinality(tr.offered_cards)<>1 or cardinality(tr.requested_cards)<>1
    or (select category from public.cards where id=give_card and collection_id=tr.collection_id)
       is distinct from (select category from public.cards where id=get_card and collection_id=tr.collection_id) then
    update public.trades set status='cancelled',resolved_at=clock_timestamp(),resolution_reason='unavailable' where id=tid;
    return jsonb_build_object('status','cancelled','reason','unavailable');
  end if;
  update public.inventory set quantity=quantity-1
    where user_id=tr.from_user_id and collection_id=tr.collection_id and card_id=give_card;
  update public.inventory set quantity=quantity-1
    where user_id=tr.to_user_id and collection_id=tr.collection_id and card_id=get_card;
  insert into public.inventory(user_id,collection_id,card_id,quantity)
    values(tr.to_user_id,tr.collection_id,give_card,1),(tr.from_user_id,tr.collection_id,get_card,1)
    on conflict (user_id,collection_id,card_id) do update set quantity = public.inventory.quantity + 1;
  delete from private.family_trade_watch where (user_id=tr.to_user_id and card_id=give_card)
    or (user_id=tr.from_user_id and card_id=get_card);
  update public.trades set status='accepted',resolved_at=clock_timestamp() where id=tid;
  return jsonb_build_object('status','accepted');
end;
$$;

create or replace function private.cancel_trade(tid uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  mode text;
  tr_test private.test_trades;
  tr public.trades;
begin
  mode := private.require_trade_access('familia-2026');
  perform pg_catalog.pg_advisory_xact_lock(2026123101);
  if mode = 'test' then
    select * into tr_test from private.test_trades where id=tid and flow_version=2 for update;
    if not found or tr_test.from_user_id<>uid then raise exception 'Propuesta no encontrada o sin permiso.' using errcode='42501'; end if;
    if tr_test.status<>'pending' then raise exception 'Esta propuesta ya no está pendiente.' using errcode='22023'; end if;
    update private.test_trades set status='cancelled',resolved_at=clock_timestamp() where id=tid;
    return jsonb_build_object('status','cancelled');
  end if;

  select * into tr from public.trades where id=tid and flow_version=2 for update;
  if not found or tr.from_user_id<>uid then raise exception 'Propuesta no encontrada o sin permiso.' using errcode='42501'; end if;
  if tr.status<>'pending' then raise exception 'Esta propuesta ya no está pendiente.' using errcode='22023'; end if;
  update public.trades set status='cancelled',resolved_at=clock_timestamp() where id=tid;
  return jsonb_build_object('status','cancelled');
end;
$$;

create or replace function private.ack_trade_mvp_acceptance(tid uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  mode text;
  seen timestamptz;
begin
  mode := private.require_trade_access('familia-2026');
  if mode = 'test' then
    update private.test_trades
    set from_seen_at=coalesce(from_seen_at,clock_timestamp())
    where id=tid and collection_id='familia-2026' and flow_version=2
      and status='accepted' and from_user_id=uid
    returning from_seen_at into seen;
  else
    update public.trades
    set from_seen_at=coalesce(from_seen_at,clock_timestamp())
    where id=tid and collection_id='familia-2026' and flow_version=2
      and status='accepted' and from_user_id=uid
    returning from_seen_at into seen;
  end if;
  if not found then
    raise exception 'Aviso no disponible para esta cuenta.' using errcode='42501';
  end if;
  return jsonb_build_object('seenAt',seen);
end;
$$;
