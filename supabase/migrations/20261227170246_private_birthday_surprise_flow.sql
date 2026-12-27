-- A one-card birthday gift, exclusively for the existing family test account.
alter table private.test_cards add column available_on date;
create table private.test_birthday_claims (
 user_id uuid not null references auth.users(id) on delete cascade,
 card_id text not null references private.test_cards(id) on delete cascade,
 claimed_at timestamptz not null default clock_timestamp(),
 primary key(user_id,card_id)
);
alter table private.test_birthday_claims enable row level security;
revoke all on private.test_birthday_claims from public,anon,authenticated;

create function private.require_family_birthday_test()
returns void language plpgsql stable security definer set search_path=''
as $$ begin
 perform private.require_permanent_password();
 if private.test_account_collection() is distinct from 'familia-2026' then
  raise exception 'Esta sorpresa está reservada a la cuenta de pruebas.' using errcode='42501';
 end if;
end $$;

create function private.test_birthday_state()
returns jsonb language plpgsql security definer set search_path=''
as $$ declare result jsonb; begin
 perform private.require_family_birthday_test();
 select jsonb_build_object('serverNow',clock_timestamp(),
  'event',(select jsonb_build_object('id',t.id,'expiresAt',((t.available_on+1)::timestamp at time zone 'America/Santiago'))
   from private.test_cards t where t.collection_id='familia-2026'
    and t.available_on=(clock_timestamp() at time zone 'America/Santiago')::date
    and not exists(select 1 from private.test_birthday_claims c where c.user_id=auth.uid() and c.card_id=t.id)
   order by t.id limit 1),
  'cards',coalesce((select jsonb_agg(t.card order by c.claimed_at,t.id)
   from private.test_birthday_claims c join private.test_cards t on t.id=c.card_id
   where c.user_id=auth.uid() and t.collection_id='familia-2026'),'[]'::jsonb)) into result;
 return result;
end $$;

create function private.open_test_birthday_pack(event_key text)
returns jsonb language plpgsql security definer set search_path=''
as $$ declare selected private.test_cards; begin
 perform private.require_family_birthday_test();
 select * into selected from private.test_cards where id=event_key and collection_id='familia-2026' for update;
 if not found or selected.available_on is null then
  raise exception 'Esta sorpresa no está disponible.' using errcode='22023';
 end if;
 -- An exact retry returns the same card, even if the day ended after the first request.
 if not exists(select 1 from private.test_birthday_claims where user_id=auth.uid() and card_id=event_key) then
  if selected.available_on is distinct from (clock_timestamp() at time zone 'America/Santiago')::date then
   raise exception 'Este regalo solo está disponible durante su día de celebración.' using errcode='22023';
  end if;
  insert into private.test_birthday_claims(user_id,card_id) values(auth.uid(),event_key)
   on conflict(user_id,card_id) do nothing;
 end if;
 return jsonb_build_object('state',private.test_birthday_state(),
  'revealed',jsonb_build_array(jsonb_build_object('card',selected.card,'duplicate',false)));
end $$;

create function public.test_birthday_state()
returns jsonb language sql security invoker set search_path=''
as $$ select private.test_birthday_state() $$;
create function public.open_test_birthday_pack(event_key text)
returns jsonb language sql security invoker set search_path=''
as $$ select private.open_test_birthday_pack(event_key) $$;
revoke all on function private.require_family_birthday_test(),private.test_birthday_state(),
 private.open_test_birthday_pack(text),public.test_birthday_state(),public.open_test_birthday_pack(text)
 from public,anon,authenticated;
grant execute on function private.test_birthday_state(),private.open_test_birthday_pack(text),
 public.test_birthday_state(),public.open_test_birthday_pack(text) to authenticated;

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

  return jsonb_build_object(
    'serverNow', clock_timestamp(), 'nextPackAt', null,
    'user', jsonb_build_object('id', uid, 'name', 'Cuenta de pruebas', 'initials', 'CP'),
    'collection', (select to_jsonb(c) from public.collections c where c.id = cid),
    'birthdayAccess', cid='familia-2026' and exists(select 1 from private.test_cards where collection_id=cid and available_on is not null),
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

