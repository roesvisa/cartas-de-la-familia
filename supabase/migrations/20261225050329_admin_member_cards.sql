create function private.admin_member_cards(target uuid, collection_key text)
returns table (
  id text, number integer, title text, category text, quantity integer,
  image_url text, thumbnail_url text
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_permanent_password();
  if not exists (select 1 from private.analytics_admins where user_id = auth.uid())
    or not exists (
      select 1 from public.memberships m
      where m.user_id = target and m.collection_id = collection_key
    ) then
    raise exception 'No tienes acceso a este inventario.' using errcode = '42501';
  end if;

  return query
    select c.id, c.number, c.title, c.category, i.quantity,
      coalesce(nullif(c.image_url, ''), c.realistic_image_url),
      case when nullif(c.image_url, '') is not null then c.illustrated_thumbnail_url
        else c.realistic_thumbnail_url end
    from public.inventory i
    join public.cards c on c.id = i.card_id and c.collection_id = i.collection_id
    where i.user_id = target and i.collection_id = collection_key
    order by c.number;
end;
$$;

create function public.admin_member_cards(target uuid, collection_key text)
returns table (
  id text, number integer, title text, category text, quantity integer,
  image_url text, thumbnail_url text
)
language sql stable security invoker set search_path = ''
as $$ select * from private.admin_member_cards(target, collection_key) $$;

revoke all on function private.admin_member_cards(uuid, text),
  public.admin_member_cards(uuid, text) from public, anon, authenticated;
grant execute on function private.admin_member_cards(uuid, text),
  public.admin_member_cards(uuid, text) to authenticated;
