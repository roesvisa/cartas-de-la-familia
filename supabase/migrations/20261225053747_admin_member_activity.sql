create table private.member_visits (
  user_id uuid not null references auth.users on delete cascade,
  entered_at timestamptz not null,
  session_id text,
  primary key (user_id, entered_at)
);
alter table private.member_visits enable row level security;
revoke all on private.member_visits from public, anon, authenticated;

create function private.record_member_visit()
returns void language plpgsql security definer set search_path = ''
as $$
declare
  member_id uuid := auth.uid();
  login_session text := auth.jwt()->>'session_id';
  entered timestamptz;
begin
  perform private.require_permanent_password();
  if not exists (select 1 from public.memberships where user_id = member_id) then
    return;
  end if;
  -- Serialize reports from different tabs and devices for the same member.
  perform pg_advisory_xact_lock(hashtextextended(member_id::text, 851270));
  entered := clock_timestamp();
  if not exists (
    select 1 from private.member_visits
    where user_id = member_id and session_id is not distinct from login_session
      and entered_at >= entered - interval '30 minutes'
  ) then
    insert into private.member_visits(user_id, entered_at, session_id) values (member_id, entered, login_session);
  end if;
end;
$$;

create function public.record_member_visit()
returns void language sql security invoker set search_path = ''
as $$ select private.record_member_visit() $$;

create function private.admin_member_activity(target uuid, collection_key text, section text, page_offset integer)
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
        (select count(*) from private.member_visits where user_id = target),
        'visits', coalesce(jsonb_agg(v.entered_at order by v.entered_at desc), '[]'))
      from (
        select entered_at from private.member_visits where user_id = target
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

create function public.admin_member_activity(target uuid, collection_key text, section text, page_offset integer)
returns jsonb language sql stable security invoker set search_path = ''
as $$ select private.admin_member_activity(target, collection_key, section, page_offset) $$;

revoke all on function private.record_member_visit(), public.record_member_visit(),
  private.admin_member_activity(uuid,text,text,integer), public.admin_member_activity(uuid,text,text,integer)
from public, anon, authenticated;
grant execute on function private.record_member_visit(), public.record_member_visit(),
  private.admin_member_activity(uuid,text,text,integer), public.admin_member_activity(uuid,text,text,integer)
to authenticated;
