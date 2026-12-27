-- Prototypes stay outside the live catalogue, inventory, draws and rankings.
create table private.test_cards (
  id text primary key,
  collection_id text not null references public.collections(id),
  card jsonb not null,
  check (card->>'id'=id and card->>'collectionId'=collection_id)
);
alter table private.test_cards enable row level security;
revoke all on private.test_cards from public,anon,authenticated;

create function private.admin_test_cards(collection_key text)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
begin
  perform private.require_permanent_password();
  if not exists(select 1 from private.analytics_admins where user_id=auth.uid()) then
    raise exception 'Solo los administradores pueden ver estas pruebas.' using errcode='42501';
  end if;
  return coalesce((select jsonb_agg(card order by id) from private.test_cards where collection_id=collection_key),'[]');
end;
$$;
create function public.admin_test_cards(collection_key text)
returns jsonb language sql stable security invoker set search_path=''
as $$ select private.admin_test_cards(collection_key) $$;
revoke all on function private.admin_test_cards(text),public.admin_test_cards(text) from public,anon,authenticated;
grant execute on function private.admin_test_cards(text),public.admin_test_cards(text) to authenticated;

insert into storage.buckets(id,name,public) values ('admin-card-previews','admin-card-previews',false);
create function private.can_read_test_artwork(object_name text)
returns boolean language sql stable security definer set search_path=''
as $$
 select exists(select 1 from private.test_cards t
   where (exists(select 1 from private.analytics_admins where user_id=auth.uid())
     or t.collection_id=private.test_account_collection())
   and exists(select 1 from jsonb_each_text(t.card) v
     where v.key in ('realisticImageUrl','realisticThumbnailUrl','imageUrl','backVideoUrl','backVideoPosterUrl')
       and v.value='admin-card-previews/' || object_name))
$$;
revoke all on function private.can_read_test_artwork(text) from public,anon,authenticated;
grant execute on function private.can_read_test_artwork(text) to authenticated;
create policy read_isolated_test_artwork on storage.objects for select to authenticated
using (bucket_id='admin-card-previews' and (select private.can_read_test_artwork(name)));

create or replace function private.test_collection_snapshot(cid text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  catalog jsonb;
  quantities jsonb;
begin
  if not private.is_collection_test_account() or cid is distinct from private.test_account_collection() then
    raise exception 'No tienes acceso a esta colección de pruebas.' using errcode = '42501';
  end if;
  select
    coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id, 'collectionId', c.collection_id, 'number', c.number,
      'title', c.title, 'category', c.category, 'imageUrl', c.image_url,
      'realisticImageUrl', c.realistic_image_url, 'realisticImagePosition', c.realistic_image_position,
      'realisticThumbnailUrl', c.realistic_thumbnail_url, 'illustratedThumbnailUrl', c.illustrated_thumbnail_url,
      'availableInPacks', c.available_in_packs
    ) order by c.number), '[]'),
    coalesce(jsonb_object_agg(c.id, 1), '{}')
  into catalog, quantities
  from public.cards c where c.collection_id = cid;

  catalog := catalog || coalesce((select jsonb_agg(t.card || jsonb_build_object(
    'number',coalesce((select max(number) from public.cards where collection_id=cid),0)+t.position,
    'availableInPacks',false) order by t.position)
    from (select card,row_number() over(order by id) as position from private.test_cards where collection_id=cid) t),'[]');
  quantities := quantities || coalesce((select jsonb_object_agg(id,1) from private.test_cards where collection_id=cid),'{}');

  return jsonb_build_object(
    'serverNow', clock_timestamp(), 'nextPackAt', null,
    'user', jsonb_build_object('id', uid, 'name', 'Cuenta de pruebas', 'initials', 'CP'),
    'collection', (select to_jsonb(c) from public.collections c where c.id = cid),
    'cards', catalog,
    'packs', (select jsonb_agg(jsonb_build_object(
      'id', id, 'userId', uid, 'collectionId', cid, 'status', 'available'
    )) from (select gen_random_uuid() as id from generate_series(1, 3)) generated),
    'inventories', jsonb_build_array(jsonb_build_object(
      'userId', uid, 'collectionId', cid, 'quantities', quantities
    )),
    'users', '[]'::jsonb, 'leaderboard', '[]'::jsonb
  );
end;
$$;

