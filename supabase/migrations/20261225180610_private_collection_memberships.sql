insert into public.collections(id,name,description,year)
values ('naviweed','Naviweed','Colección familiar privada','2026');

create table private.collection_access_assignments (
  email text primary key check (email = lower(email)),
  collection_id text not null references public.collections(id),
  display_name text not null
);
alter table private.collection_access_assignments enable row level security;
revoke all on private.collection_access_assignments from public, anon, authenticated;

create or replace function private.enroll_invited_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare assigned record;
begin
  if exists (select 1 from public.memberships where user_id = new.id)
     or exists (select 1 from private.collection_test_accounts where user_id = new.id) then
    return new;
  end if;
  select collection_id, display_name into assigned
  from private.collection_access_assignments where email = lower(new.email);
  if found then
    perform private.enroll_user(new.id, assigned.collection_id, assigned.display_name);
  else
    perform private.enroll_user(new.id, 'familia-2026',
      coalesce(nullif(btrim(new.raw_user_meta_data->>'name'), ''),
      nullif(split_part(new.email, '@', 1), ''), 'Familiar'));
  end if;
  return new;
end;
$$;

create function private.member_collection()
returns text language sql stable security definer set search_path = ''
as $$
  select collection_id from public.memberships where user_id = auth.uid()
  order by collection_id limit 1
$$;
revoke all on function private.member_collection() from public, anon, authenticated;
grant execute on function private.member_collection() to authenticated;

create or replace function public.collection_snapshot(cid text)
returns jsonb language plpgsql security invoker set search_path = ''
as $$
begin
  perform private.require_permanent_password();
  if private.is_collection_test_account() then
    return private.test_collection_snapshot(coalesce(cid, 'familia-2026'));
  end if;
  return private.collection_snapshot(coalesce(cid, private.member_collection()));
end;
$$;

alter table private.member_visits add column collection_id text references public.collections(id);
update private.member_visits v set collection_id = (
  select min(m.collection_id) from public.memberships m where m.user_id = v.user_id having count(*) = 1
);
create index member_visits_collection_time on private.member_visits(user_id,collection_id,entered_at desc);

create or replace function private.record_member_visit()
returns void language plpgsql security definer set search_path = ''
as $$
declare
  member_id uuid := auth.uid();
  login_session text := auth.jwt()->>'session_id';
  collection_key text := private.member_collection();
  entered timestamptz;
begin
  perform private.require_permanent_password();
  if collection_key is null then
    return;
  end if;
  -- Serialize reports from different tabs and devices for the same member.
  perform pg_advisory_xact_lock(hashtextextended(member_id::text, 851270));
  entered := clock_timestamp();
  if not exists (
    select 1 from private.member_visits
    where user_id = member_id and collection_id = collection_key and session_id is not distinct from login_session
      and entered_at >= entered - interval '30 minutes'
  ) then
    insert into private.member_visits(user_id, entered_at, session_id, collection_id)
    values (member_id, entered, login_session, collection_key) on conflict do nothing;
  end if;
end;
$$;

create or replace function private.admin_member_activity(target uuid, collection_key text, section text, page_offset integer)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare result jsonb;
begin
  perform private.require_permanent_password();
  if not exists (select 1 from private.analytics_admins where user_id = auth.uid())
    or not exists (
      select 1 from public.memberships m
      where m.user_id = target and m.collection_id = collection_key
    ) then
    raise exception 'No tienes acceso a esta actividad.' using errcode = '42501';
  end if;
  if page_offset is null or page_offset < 0 or page_offset > 100000
    or section is null or section not in ('visits', 'packs') then
    raise exception 'Consulta de actividad inválida.' using errcode = '22023';
  end if;

  if section = 'visits' then
    return (
      select jsonb_build_object('total',
        (select count(*) from private.member_visits where user_id = target and collection_id = collection_key),
        'visits', coalesce(jsonb_agg(v.entered_at order by v.entered_at desc), '[]'))
      from (
        select entered_at from private.member_visits where user_id = target and collection_id = collection_key
        order by entered_at desc limit 25 offset page_offset
      ) v
    );
  end if;

  with opened as (
    select p.id, p.opened_at,
      count(pc.position) as results,
      count(pc.position) filter (where pc.duplicate) as duplicates
    from public.packs p left join public.pack_cards pc on pc.pack_id = p.id
    where p.user_id = target and p.collection_id = collection_key
      and p.status = 'opened' and p.opened_at is not null
    group by p.id
  ),
  streaks as (
    select *,
      count(*) filter (where results <> 3 or duplicates <> 3)
        over (order by opened_at desc, id desc) as streak_group
    from opened
  ),
  batch as (
    select o.*, (
      select coalesce(jsonb_agg(jsonb_build_object(
        'number', c.number, 'title', c.title, 'category', c.category, 'duplicate', pc.duplicate
      ) order by pc.position), '[]')
      from public.pack_cards pc join public.cards c on c.id = pc.card_id
      where pc.pack_id = o.id
    ) as cards
    from opened o order by opened_at desc, id desc limit 25 offset page_offset
  )
  select jsonb_build_object(
    'total', (select count(*) from opened),
    'currentStreak', (select count(*) from streaks where streak_group = 0),
    'longestStreak', (select coalesce(max(n), 0) from (
      select count(*) n from streaks where results = 3 and duplicates = 3 group by streak_group
    ) lengths),
    'packs', (select coalesce(jsonb_agg(to_jsonb(b) order by b.opened_at desc, b.id desc), '[]') from batch b)
  ) into result;
  return result;
end;
$$;


insert into storage.buckets(id,name,public) values ('naviweed-cards','naviweed-cards',false);
create function private.can_read_naviweed_artwork()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.memberships where user_id=auth.uid() and collection_id='naviweed'
  ) or exists (
    select 1 from private.analytics_admins where user_id=auth.uid()
  );
$$;
revoke all on function private.can_read_naviweed_artwork() from public, anon, authenticated;
grant execute on function private.can_read_naviweed_artwork() to authenticated;
create policy naviweed_members_read_artwork on storage.objects for select to authenticated
using (bucket_id = 'naviweed-cards' and (select private.can_read_naviweed_artwork()));
