-- Load only the selected owned card, with the same faces used by the collection.
create function private.admin_member_card_detail(target uuid, collection_key text, card_key text)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare result jsonb;
begin
  perform private.require_permanent_password();
  if not exists (select 1 from private.analytics_admins where user_id=auth.uid())
    or not exists (select 1 from public.memberships where user_id=target and collection_id=collection_key) then
    raise exception 'No tienes acceso a este inventario.' using errcode='42501';
  end if;
  select jsonb_build_object('id',c.id,'collectionId',c.collection_id,'number',c.number,
    'title',c.title,'category',c.category,'imageUrl',c.image_url,
    'realisticImageUrl',c.realistic_image_url,'realisticImagePosition',c.realistic_image_position)
  into result from public.cards c join public.inventory i
    on i.card_id=c.id and i.collection_id=c.collection_id
  where i.user_id=target and i.collection_id=collection_key and c.id=card_key and i.quantity>0;
  if result is null then
    raise exception 'La carta no pertenece a este inventario.' using errcode='42501';
  end if;
  return result;
end;
$$;

create function public.admin_member_card_detail(target uuid, collection_key text, card_key text)
returns jsonb language sql stable security invoker set search_path = ''
as $$ select private.admin_member_card_detail(target,collection_key,card_key) $$;
revoke all on function private.admin_member_card_detail(uuid,text,text),
  public.admin_member_card_detail(uuid,text,text) from public,anon,authenticated;
grant execute on function private.admin_member_card_detail(uuid,text,text),
  public.admin_member_card_detail(uuid,text,text) to authenticated;
