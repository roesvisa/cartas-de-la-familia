-- Store each member's latest detected OS / PWA mode privately for admin diagnostics.
create table private.member_devices (
  user_id uuid primary key references auth.users(id) on delete cascade,
  platform text not null check (length(btrim(platform)) between 1 and 80),
  is_pwa boolean not null default false,
  updated_at timestamptz not null default clock_timestamp()
);
alter table private.member_devices enable row level security;
revoke all on private.member_devices from public, anon, authenticated;

create function private.record_member_device(device_platform text, pwa_installed boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  member_id uuid := auth.uid();
  cleaned text := left(nullif(btrim(coalesce(device_platform, '')), ''), 80);
begin
  perform private.require_permanent_password();
  if member_id is null or cleaned is null then
    return;
  end if;
  insert into private.member_devices(user_id, platform, is_pwa, updated_at)
  values (member_id, cleaned, coalesce(pwa_installed, false), clock_timestamp())
  on conflict (user_id) do update set
    platform = excluded.platform,
    is_pwa = excluded.is_pwa,
    updated_at = excluded.updated_at;
end;
$$;

create function public.record_member_device(device_platform text, pwa_installed boolean)
returns void language sql security invoker set search_path = ''
as $$ select private.record_member_device(device_platform, pwa_installed) $$;

create function private.admin_member_device(target uuid, collection_key text)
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
    raise exception 'No tienes acceso a este dispositivo.' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'platform', d.platform,
    'is_pwa', d.is_pwa,
    'updated_at', d.updated_at
  ) into result
  from private.member_devices d
  where d.user_id = target;

  return result;
end;
$$;

create function public.admin_member_device(target uuid, collection_key text)
returns jsonb language sql stable security invoker set search_path = ''
as $$ select private.admin_member_device(target, collection_key) $$;

revoke all on function private.record_member_device(text, boolean),
  public.record_member_device(text, boolean),
  private.admin_member_device(uuid, text),
  public.admin_member_device(uuid, text)
  from public, anon, authenticated;

grant execute on function private.record_member_device(text, boolean),
  public.record_member_device(text, boolean),
  private.admin_member_device(uuid, text),
  public.admin_member_device(uuid, text)
  to authenticated;
