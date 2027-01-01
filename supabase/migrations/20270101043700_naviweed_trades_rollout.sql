-- Enable card-first, one-for-one trading for naviweed members (isolated from familia-2026
-- and isolated from the two test accounts on private.test_trade_inventories / private.test_trades).

create or replace function private.is_family_trade_member(uid uuid, cid text)
returns boolean language sql stable security definer set search_path = '' as $$
  select cid in ('familia-2026', 'naviweed')
    and uid is not null
    and not exists (select 1 from private.collection_test_accounts t where t.user_id = uid and t.collection_id = cid)
    and exists (select 1 from public.memberships m where m.user_id = uid and m.collection_id = cid);
$$;
revoke all on function private.is_family_trade_member(uuid, text) from public, anon, authenticated;

-- Expose tradesAccess = true on the real collection snapshot for both familia-2026 and naviweed members.
create or replace function private.collection_snapshot(cid text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare snap jsonb;
begin
  snap := private.collection_snapshot_legacy(cid);
  snap := jsonb_set(snap, '{tradesAccess}', to_jsonb(
    cid in ('familia-2026', 'naviweed') and exists (
      select 1 from public.memberships m where m.user_id = auth.uid() and m.collection_id = cid
    )
  ));
  return snap;
end;
$$;
revoke all on function private.collection_snapshot(text) from public, anon, authenticated;
grant execute on function private.collection_snapshot(text) to authenticated;

-- Helper: resolve trade collection id for the caller (test account -> familia-2026, real member -> membership collection).
create or replace function private.caller_trade_collection(uid uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when private.is_test_trade_account(uid, 'familia-2026') then 'familia-2026'
    else (
      select m.collection_id from public.memberships m
      where m.user_id = uid and m.collection_id in ('familia-2026', 'naviweed')
      order by m.collection_id
      limit 1
    )
  end;
$$;
revoke all on function private.caller_trade_collection(uuid) from public, anon, authenticated;

create or replace function private.respond_trade(tid uuid, accept boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  cid text;
  mode text;
  tr_test private.test_trades;
  tr public.trades;
  give_card text; get_card text; giver_qty integer; receiver_qty integer;
begin
  cid := private.caller_trade_collection(uid);
  mode := private.require_trade_access(cid);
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

  select * into tr from public.trades where id=tid and flow_version=2 and collection_id=cid for update;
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
  cid text;
  mode text;
  tr_test private.test_trades;
  tr public.trades;
begin
  cid := private.caller_trade_collection(uid);
  mode := private.require_trade_access(cid);
  perform pg_catalog.pg_advisory_xact_lock(2026123101);
  if mode = 'test' then
    select * into tr_test from private.test_trades where id=tid and flow_version=2 for update;
    if not found or tr_test.from_user_id<>uid then raise exception 'Propuesta no encontrada o sin permiso.' using errcode='42501'; end if;
    if tr_test.status<>'pending' then raise exception 'Esta propuesta ya no está pendiente.' using errcode='22023'; end if;
    update private.test_trades set status='cancelled',resolved_at=clock_timestamp() where id=tid;
    return jsonb_build_object('status','cancelled');
  end if;

  select * into tr from public.trades where id=tid and flow_version=2 and collection_id=cid for update;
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
  cid text;
  mode text;
  seen timestamptz;
begin
  cid := private.caller_trade_collection(uid);
  mode := private.require_trade_access(cid);
  if mode = 'test' then
    update private.test_trades
    set from_seen_at=coalesce(from_seen_at,clock_timestamp())
    where id=tid and collection_id='familia-2026' and flow_version=2
      and status='accepted' and from_user_id=uid
    returning from_seen_at into seen;
  else
    update public.trades
    set from_seen_at=coalesce(from_seen_at,clock_timestamp())
    where id=tid and collection_id=cid and flow_version=2
      and status='accepted' and from_user_id=uid
    returning from_seen_at into seen;
  end if;
  if not found then
    raise exception 'Aviso no disponible para esta cuenta.' using errcode='42501';
  end if;
  return jsonb_build_object('seenAt',seen);
end;
$$;

-- Include naviweed in admin_metrics trade participation reporting.
create or replace function private.admin_metrics(collection_key text, report_days integer, include_test boolean)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  now_at timestamptz := clock_timestamp();
  today date := (now_at at time zone 'America/Santiago')::date;
  first_day date;
  result jsonb;
begin
  if not exists (select 1 from private.analytics_admins where user_id = auth.uid()) then
    raise exception 'Acceso de administrador requerido' using errcode = '42501';
  end if;
  if report_days is null or report_days not in (7, 30, 90) then
    raise exception 'Período inválido' using errcode = '22023';
  end if;
  first_day := today - (report_days - 1);

  with
  selected as (
    select id from public.collections where id = coalesce(collection_key, (select min(id) from public.collections))
  ),
  interval_cfg as (
    select case when s.id = 'naviweed' then 28800 else 43200 end as refill_seconds
    from selected s
  ),
  cards as (
    select c.* from public.cards c join selected s on s.id = c.collection_id
  ),
  birthday_cards as (
    select t.* from private.test_cards t join selected s on s.id = t.collection_id where t.available_on is not null
  ),
  members as (
    select p.id, p.name, p.initials, p.avatar_url, u.email, m.next_pack_at as raw_next_pack_at,
      s.id as collection_id,
      (select count(*) from public.packs pk
        where pk.user_id = p.id and pk.collection_id = s.id and pk.status = 'available') as stored_available
    from public.memberships m
    join selected s on s.id = m.collection_id
    join public.profiles p on p.id = m.user_id
    join auth.users u on u.id = p.id
  ),
  opened as (
    select p.id, p.user_id, p.opened_at, (p.opened_at at time zone 'America/Santiago')::date as day
    from public.packs p join selected s on s.id = p.collection_id join members m on m.id = p.user_id
    where p.status = 'opened' and p.opened_at is not null
  ),
  in_period as (
    select * from opened where day between first_day and today
  ),
  draws as (
    select p.id, c.category, pc.duplicate
    from in_period p join public.pack_cards pc on pc.pack_id = p.id join cards c on c.id = pc.card_id
  ),
  inventory as (
    select i.user_id, count(*) as unique_cards, sum(i.quantity) as total_cards
    from public.inventory i join cards c on c.id = i.card_id group by i.user_id
  ),
  birthday_claims as (
    select c.user_id, m.name, c.card_id, c.claimed_at
    from private.test_birthday_claims c
    join birthday_cards bc on bc.id = c.card_id
    join members m on m.id = c.user_id
  ),
  pack_state as (
    select m.*,
      (select refill_seconds from interval_cfg) as refill_seconds,
      case
        when m.stored_available < 3 and m.raw_next_pack_at is not null and m.raw_next_pack_at <= now_at
        then floor(extract(epoch from (now_at - m.raw_next_pack_at)) / (select refill_seconds from interval_cfg))::integer + 1
        else 0
      end as matured_earned
    from members m
  ),
  scores as (
    select m.id, m.name, m.initials, m.avatar_url, m.email,
      coalesce(i.unique_cards, 0) as unique_cards, coalesce(i.total_cards, 0) as total_cards,
      (select max(p.opened_at) from opened p join public.pack_cards pc on pc.pack_id = p.id
        where p.user_id = m.id and not pc.duplicate) as reached_at,
      (select max(p.opened_at) from opened p where p.user_id = m.id) as last_opened,
      (select max(v.entered_at) from private.member_visits v
        join selected s on s.id = v.collection_id where v.user_id = m.id) as last_entered,
      (select max(bc.claimed_at) from birthday_claims bc where bc.user_id = m.id) as birthday_opened_at,
      (select count(*) from in_period p where p.user_id = m.id) as packs_opened,
      least(3, m.stored_available + m.matured_earned) as packs_available,
      case
        when least(3, m.stored_available + m.matured_earned) >= 3 or m.raw_next_pack_at is null then null
        else m.raw_next_pack_at + make_interval(secs => m.matured_earned * m.refill_seconds)
      end as next_pack_at,
      (select count(distinct day) from opened p where p.user_id = m.id and day between today - 6 and today) as active_days,
      (m.collection_id in ('familia-2026', 'naviweed') and coalesce(ftp.enabled, false)) as trades_enabled,
      case
        when m.collection_id in ('familia-2026', 'naviweed') and coalesce(ftp.enabled, false) then ftp.updated_at
        else null
      end as trades_updated_at,
      m.id = '07ee9584-aab0-4589-aa21-e4e9505f28c7'::uuid as test_account
    from pack_state m
    left join inventory i on i.user_id = m.id
    left join private.family_trade_participation ftp on ftp.user_id = m.id
  ),
  ranking as (
    select id, row_number() over (order by unique_cards desc, reached_at asc nulls last, id) as position
    from scores where unique_cards > 0
  ),
  population as (
    select s.*, r.position from scores s left join ranking r using (id)
    where coalesce(include_test, false) or not s.test_account
  ),
  filtered_packs as (
    select p.* from in_period p join population u on u.id = p.user_id
  ),
  filtered_draws as (
    select d.* from draws d join filtered_packs p on p.id = d.id
  ),
  totals as (
    select count(*) as members, count(*) filter (where packs_opened > 0) as active,
      count(*) filter (where active_days >= 3) as regular,
      count(*) filter (where unique_cards > 0) as started,
      count(*) filter (where unique_cards > 0 and unique_cards = (select count(*) from cards)) as completed,
      count(*) filter (where active_days > 0) as active_week,
      count(*) filter (where trades_enabled) as trades_enabled,
      coalesce(avg(unique_cards), 0) as avg_unique
    from population
  ),
  birthday_summary as (
    select case when exists(select 1 from birthday_cards) then jsonb_build_object(
      'total_cards', (select count(*) from birthday_cards),
      'active_today', exists(select 1 from birthday_cards where available_on = today),
      'members_total', (select count(*) from population),
      'members_opened', (select count(*) from population where birthday_opened_at is not null),
      'claims', coalesce((
        select jsonb_agg(jsonb_build_object('user_id', bc.user_id, 'name', bc.name, 'card_id', bc.card_id, 'claimed_at', bc.claimed_at)
          order by bc.claimed_at desc, bc.name)
        from birthday_claims bc join population u on u.id = bc.user_id
      ), '[]'::jsonb)
    ) else null end as data
  )
  select jsonb_build_object(
    'collections', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name) order by name), '[]') from public.collections),
    'collection', (select id from selected),
    'cards', (select count(*) from cards),
    'summary', (select to_jsonb(totals) from totals),
    'birthday', (select data from birthday_summary),
    'packs', (select count(*) from filtered_packs),
    'packs_with_results', (select count(distinct id) from filtered_draws),
    'packs_with_discovery', (select count(distinct id) from filtered_draws where not duplicate),
    'draws', (select count(*) from filtered_draws),
    'duplicates', (select count(*) from filtered_draws where duplicate),
    'rarities', (select coalesce(jsonb_agg(to_jsonb(r) order by r.category), '[]')
      from (select category, count(*) as copies from filtered_draws group by category) r),
    'daily', (select jsonb_agg(jsonb_build_object('day', d.day, 'packs', coalesce(p.n, 0)) order by d.day)
      from (select first_day + offset_day as day from generate_series(0, report_days - 1) offset_day) d
      left join (select day, count(*) n from filtered_packs group by day) p using (day)),
    'users', (select coalesce(jsonb_agg(to_jsonb(u) - 'reached_at' order by position nulls last, name), '[]') from population u)
  ) into result;
  return result;
end;
$$;
