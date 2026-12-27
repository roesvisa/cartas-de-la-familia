-- Roll out birthday surprise packs exclusively to Cartas de la Familia (familia-2026).
-- Naviweed members and test accounts remain completely excluded.
create or replace function private.require_family_birthday_access()
returns void language plpgsql stable security definer set search_path=''
as $$ begin
 perform private.require_permanent_password();
 if private.test_account_collection() is distinct from 'familia-2026'
  and not exists(
    select 1 from public.memberships
    where user_id=auth.uid() and collection_id='familia-2026'
  ) then
  raise exception 'Esta sorpresa está reservada a Cartas de la Familia.' using errcode='42501';
 end if;
end $$;
revoke all on function private.require_family_birthday_access() from public,anon,authenticated;
grant execute on function private.require_family_birthday_access() to authenticated;

create or replace function private.test_birthday_state()
returns jsonb language plpgsql security definer set search_path=''
as $$ declare
 result jsonb;
 is_test boolean := private.test_account_collection() is not distinct from 'familia-2026';
begin
 perform private.require_family_birthday_access();
 select jsonb_build_object('serverNow',clock_timestamp(),
  'event',case when is_test then
   (select jsonb_build_object('id',t.id,'expiresAt',((greatest(t.available_on,(clock_timestamp() at time zone 'America/Santiago')::date)+1)::timestamp at time zone 'America/Santiago'))
    from private.test_cards t where t.collection_id='familia-2026' and t.available_on is not null
    order by (t.available_on=(clock_timestamp() at time zone 'America/Santiago')::date) desc, t.id limit 1)
   else
   (select jsonb_build_object('id',t.id,'expiresAt',((t.available_on+1)::timestamp at time zone 'America/Santiago'))
    from private.test_cards t where t.collection_id='familia-2026'
     and t.available_on=(clock_timestamp() at time zone 'America/Santiago')::date
     and not exists(select 1 from private.test_birthday_claims c where c.user_id=auth.uid() and c.card_id=t.id)
    order by t.id limit 1)
   end,
  'cards',coalesce((select jsonb_agg(t.card order by c.claimed_at,t.id)
   from private.test_birthday_claims c join private.test_cards t on t.id=c.card_id
   where c.user_id=auth.uid() and t.collection_id='familia-2026'),'[]'::jsonb)) into result;
 return result;
end $$;

create or replace function private.open_test_birthday_pack(event_key text)
returns jsonb language plpgsql security definer set search_path=''
as $$ declare
 selected private.test_cards;
 is_test boolean := private.test_account_collection() is not distinct from 'familia-2026';
begin
 perform private.require_family_birthday_access();
 select * into selected from private.test_cards where id=event_key and collection_id='familia-2026' for update;
 if not found or selected.available_on is null then
  raise exception 'Esta sorpresa no está disponible.' using errcode='22023';
 end if;
 if not exists(select 1 from private.test_birthday_claims where user_id=auth.uid() and card_id=event_key) then
  if not is_test and selected.available_on is distinct from (clock_timestamp() at time zone 'America/Santiago')::date then
   raise exception 'Este regalo solo está disponible durante su día de celebración.' using errcode='22023';
  end if;
  insert into private.test_birthday_claims(user_id,card_id) values(auth.uid(),event_key)
   on conflict(user_id,card_id) do nothing;
 end if;
 return jsonb_build_object('state',private.test_birthday_state(),
  'revealed',jsonb_build_array(jsonb_build_object('card',selected.card,'duplicate',false)));
end $$;

-- Members of familia-2026 can read birthday artwork ONLY after claiming that card.
create or replace function private.can_read_test_artwork(object_name text)
returns boolean language sql stable security definer set search_path=''
as $$
 select exists(select 1 from private.test_cards t
   where (
     exists(select 1 from private.analytics_admins where user_id=auth.uid())
     or t.collection_id=private.test_account_collection()
     or (
       t.collection_id='familia-2026'
       and t.available_on is not null
       and exists(select 1 from private.test_birthday_claims c where c.user_id=auth.uid() and c.card_id=t.id)
     )
   )
   and exists(select 1 from jsonb_each_text(t.card) v
     where v.key in ('realisticImageUrl','realisticThumbnailUrl','imageUrl','backVideoUrl','backVideoPosterUrl')
       and v.value='admin-card-previews/' || object_name))
$$;

-- Include birthdayAccess in real member collection snapshots for familia-2026 only.
create or replace function private.collection_snapshot(cid text) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid := auth.uid(); result jsonb;
begin
 if uid is null or not exists(select 1 from public.memberships where user_id=uid and collection_id=cid) then raise exception 'No tienes acceso a esta colección.' using errcode='42501'; end if;
 perform private.replenish_packs(cid);
 select jsonb_build_object(
 'serverNow',clock_timestamp(),
 'nextPackAt',(select next_pack_at from public.memberships where user_id=uid and collection_id=cid),
 'user',(select jsonb_build_object('id',id,'name',name,'initials',initials,'avatarUrl',avatar_url) from public.profiles where id=uid),
 'collection',(select to_jsonb(c) from public.collections c where id=cid),
 'birthdayAccess',cid='familia-2026' and exists(select 1 from private.test_cards where collection_id=cid and available_on is not null),
 'cards',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'collectionId',collection_id,'number',number,'title',title,'category',category,'imageUrl',image_url,'realisticImageUrl',realistic_image_url,
     'realisticThumbnailUrl',realistic_thumbnail_url,'illustratedThumbnailUrl',illustrated_thumbnail_url,
     'realisticImagePosition',realistic_image_position,'availableInPacks',available_in_packs) order by number),'[]') from public.cards where collection_id=cid),
 'packs',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'userId',user_id,'collectionId',collection_id,'status',status) order by id),'[]') from public.packs where user_id=uid and collection_id=cid),
 'inventories',jsonb_build_array(jsonb_build_object('userId',uid,'collectionId',cid,'quantities',(select coalesce(jsonb_object_agg(card_id,quantity),'{}') from public.inventory where user_id=uid and collection_id=cid))),
 'users','[]'::jsonb,
 'leaderboard',(
   with scores as (
     select p.id,p.name,p.initials,p.avatar_url,
       (select count(*) from public.inventory i where i.user_id=p.id and i.collection_id=cid) as unique_count,
       (select max(pk.opened_at) from public.packs pk join public.pack_cards pc on pc.pack_id=pk.id
         where pk.user_id=p.id and pk.collection_id=cid and pk.status='opened' and not pc.duplicate) as reached_at
     from public.profiles p join public.memberships m on m.user_id=p.id where m.collection_id=cid
   ), ordered as (
     select *,row_number() over(order by unique_count desc,reached_at asc nulls last,id) as position from scores
   )
   select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'initials',initials,'avatarUrl',avatar_url,
     'unique',unique_count,'position',position) order by position),'[]') from ordered
 )
 ) into result;
 return result;
end $$;

-- Expose birthday pack claim metrics exclusively for collections that have birthday cards.
create or replace function private.admin_metrics(collection_key text, report_days integer, include_test boolean)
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
  birthday_cards as (
    select t.* from private.test_cards t join selected s on s.id = t.collection_id where t.available_on is not null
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
  birthday_claims as (
    select c.user_id, m.name, c.card_id, c.claimed_at
    from private.test_birthday_claims c
    join birthday_cards bc on bc.id = c.card_id
    join members m on m.id = c.user_id
  ),
  scores as (
    select m.id, m.name, m.email,
      coalesce(i.unique_cards, 0) as unique_cards, coalesce(i.total_cards, 0) as total_cards,
      (select max(p.opened_at) from opened p join public.pack_cards pc on pc.pack_id = p.id
        where p.user_id = m.id and not pc.duplicate) as reached_at,
      (select max(p.opened_at) from opened p where p.user_id = m.id) as last_opened,
      (select max(v.entered_at) from private.member_visits v
        join selected s on s.id = v.collection_id where v.user_id = m.id) as last_entered,
      (select max(bc.claimed_at) from birthday_claims bc where bc.user_id = m.id) as birthday_opened_at,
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
  ),
  birthday_summary as (
    select case when exists(select 1 from birthday_cards) then jsonb_build_object(
      'total_cards', (select count(*) from birthday_cards),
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
