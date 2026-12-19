create table private.analytics_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table private.analytics_admins enable row level security;
revoke all on private.analytics_admins from public, anon, authenticated;

create function private.admin_metrics(collection_key text, report_days integer, include_test boolean)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  today date := (now() at time zone 'America/Santiago')::date;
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
  cards as (
    select c.* from public.cards c join selected s on s.id = c.collection_id
  ),
  members as (
    select p.id, p.name, u.email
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
  scores as (
    select m.id, m.name, m.email,
      coalesce(i.unique_cards, 0) as unique_cards, coalesce(i.total_cards, 0) as total_cards,
      (select max(p.opened_at) from opened p join public.pack_cards pc on pc.pack_id = p.id
        where p.user_id = m.id and not pc.duplicate) as reached_at,
      (select max(p.opened_at) from opened p where p.user_id = m.id) as last_opened,
      (select count(*) from in_period p where p.user_id = m.id) as packs_opened,
      (select count(distinct day) from opened p where p.user_id = m.id and day between today - 6 and today) as active_days,
      m.id = '07ee9584-aab0-4589-aa21-e4e9505f28c7'::uuid as test_account
    from members m left join inventory i on i.user_id = m.id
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
      coalesce(avg(unique_cards), 0) as avg_unique
    from population
  )
  select jsonb_build_object(
    'collections', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name) order by name), '[]') from public.collections),
    'collection', (select id from selected),
    'cards', (select count(*) from cards),
    'summary', (select to_jsonb(totals) from totals),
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

revoke all on function private.admin_metrics(text, integer, boolean) from public, anon, authenticated;
grant execute on function private.admin_metrics(text, integer, boolean) to authenticated;

create function public.admin_metrics(collection_key text default null, report_days integer default 7, include_test boolean default false)
returns jsonb language sql stable security invoker set search_path = ''
as $$ select private.admin_metrics(collection_key, report_days, include_test) $$;

revoke all on function public.admin_metrics(text, integer, boolean) from public, anon, authenticated;
grant execute on function public.admin_metrics(text, integer, boolean) to authenticated;
