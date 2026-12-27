-- Keep the birthday surprise pack always openable for the family test account.
create or replace function private.test_birthday_state()
returns jsonb language plpgsql security definer set search_path=''
as $$ declare result jsonb; begin
 perform private.require_family_birthday_test();
 select jsonb_build_object('serverNow',clock_timestamp(),
  'event',(select jsonb_build_object('id',t.id,'expiresAt',((greatest(t.available_on,(clock_timestamp() at time zone 'America/Santiago')::date)+1)::timestamp at time zone 'America/Santiago'))
   from private.test_cards t where t.collection_id='familia-2026'
    and t.available_on is not null
   order by (t.available_on=(clock_timestamp() at time zone 'America/Santiago')::date) desc, t.id limit 1),
  'cards',coalesce((select jsonb_agg(t.card order by c.claimed_at,t.id)
   from private.test_birthday_claims c join private.test_cards t on t.id=c.card_id
   where c.user_id=auth.uid() and t.collection_id='familia-2026'),'[]'::jsonb)) into result;
 return result;
end $$;

create or replace function private.open_test_birthday_pack(event_key text)
returns jsonb language plpgsql security definer set search_path=''
as $$ declare selected private.test_cards; begin
 perform private.require_family_birthday_test();
 select * into selected from private.test_cards where id=event_key and collection_id='familia-2026' for update;
 if not found or selected.available_on is null then
  raise exception 'Esta sorpresa no está disponible.' using errcode='22023';
 end if;
 if not exists(select 1 from private.test_birthday_claims where user_id=auth.uid() and card_id=event_key) then
  insert into private.test_birthday_claims(user_id,card_id) values(auth.uid(),event_key)
   on conflict(user_id,card_id) do nothing;
 end if;
 return jsonb_build_object('state',private.test_birthday_state(),
  'revealed',jsonb_build_array(jsonb_build_object('card',selected.card,'duplicate',false)));
end $$;
