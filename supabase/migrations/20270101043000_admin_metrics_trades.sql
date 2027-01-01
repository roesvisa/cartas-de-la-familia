-- Include family trade participation status (enabled + updated_at) in admin_metrics.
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
      (m.collection_id = 'familia-2026' and coalesce(ftp.enabled, false)) as trades_enabled,
      case
        when m.collection_id = 'familia-2026' and coalesce(ftp.enabled, false) then ftp.updated_at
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
