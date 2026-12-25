create function private.can_reset_family_password(target uuid, collection_key text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from private.analytics_admins a join auth.users u on u.id = a.user_id
    where a.user_id = auth.uid()
      and coalesce(u.raw_app_meta_data->>'family_password_pending', 'false') <> 'true'
  )
  and exists (select 1 from public.memberships m where m.user_id = target and m.collection_id = collection_key)
  and not exists (select 1 from private.analytics_admins a where a.user_id = target);
$$;

create function public.can_reset_family_password(target uuid, collection_key text)
returns boolean language sql stable security invoker set search_path = ''
as $$ select private.can_reset_family_password(target, collection_key) $$;

create function private.require_permanent_password()
returns void language plpgsql stable security definer set search_path = ''
as $$
begin
  if exists (
    select 1 from auth.users
    where id = auth.uid() and raw_app_meta_data->>'family_password_pending' = 'true'
  ) then
    raise exception 'Cambia la contraseña temporal para continuar.' using errcode = 'PT428';
  end if;
end;
$$;

revoke all on function private.can_reset_family_password(uuid, text),
  public.can_reset_family_password(uuid, text), private.require_permanent_password()
from public, anon, authenticated;
grant execute on function private.can_reset_family_password(uuid, text),
  public.can_reset_family_password(uuid, text), private.require_permanent_password()
to authenticated;

create or replace function public.collection_snapshot(cid text)
returns jsonb language plpgsql security invoker set search_path = ''
as $$
begin
  perform private.require_permanent_password();
  return private.collection_snapshot(cid);
end;
$$;

create or replace function public.open_pack(cid text, pid uuid)
returns jsonb language plpgsql security invoker set search_path = ''
as $$
begin
  perform private.require_permanent_password();
  return private.open_pack(cid, pid);
end;
$$;

create or replace function public.admin_metrics(collection_key text default null, report_days integer default 7, include_test boolean default false)
returns jsonb language plpgsql stable security invoker set search_path = ''
as $$
begin
  perform private.require_permanent_password();
  return private.admin_metrics(collection_key, report_days, include_test);
end;
$$;
