begin;
insert into auth.users(id,email) values
 ('00000000-0000-4000-8000-000000000111','birthday-test@example.invalid'),
 ('00000000-0000-4000-8000-000000000112','birthday-other-test@example.invalid'),
 ('00000000-0000-4000-8000-000000000113','birthday-player@example.invalid');
insert into private.collection_test_accounts(user_id,collection_id) values
 ('00000000-0000-4000-8000-000000000111','familia-2026'),
 ('00000000-0000-4000-8000-000000000112','naviweed');
select private.enroll_user('00000000-0000-4000-8000-000000000113','familia-2026','Player');
insert into private.test_cards(id,collection_id,available_on,card) values
 ('birthday-today','familia-2026',(clock_timestamp() at time zone 'America/Santiago')::date,
  '{"id":"birthday-today","collectionId":"familia-2026","number":46,"title":"Secret birthday person","category":"Especial","realisticImageUrl":"admin-card-previews/front.webp","imageUrl":"admin-card-previews/poster.webp","backVideoUrl":"admin-card-previews/back.mp4"}'),
 ('birthday-expired','familia-2026',(clock_timestamp() at time zone 'America/Santiago')::date-1,
  '{"id":"birthday-expired","collectionId":"familia-2026","title":"Expired secret","category":"Especial"}');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000111',true);
set local role authenticated;
do $$ declare state jsonb; opened jsonb; retry jsonb; begin
 state := public.test_birthday_state();
 if state#>>'{event,id}'<>'birthday-today' or jsonb_array_length(state->'cards')<>0 or state::text like '%Secret birthday person%' then
  raise exception 'Invitation must not reveal identity or unclaimed artwork'; end if;
 if (state#>>'{event,expiresAt}')::timestamptz is distinct from (((clock_timestamp() at time zone 'America/Santiago')::date+1)::timestamp at time zone 'America/Santiago') then
  raise exception 'Birthday expiry must be Chile midnight'; end if;
 begin perform public.open_test_birthday_pack('birthday-missing');raise exception 'Missing gift opened';exception when invalid_parameter_value then null;end;
 opened := public.open_test_birthday_pack('birthday-today');
 if jsonb_array_length(opened->'revealed')<>1 or opened#>>'{revealed,0,card,id}'<>'birthday-today'
  or jsonb_array_length(opened#>'{state,cards}')<>1 or opened#>>'{state,event,id}'<>'birthday-today' then
  raise exception 'One card must be delivered, enter birthday album, and remain openable for testing'; end if;
 retry := public.open_test_birthday_pack('birthday-today');
 if jsonb_array_length(retry#>'{state,cards}')<>1 then raise exception 'Retry duplicated gift';end if;
 if jsonb_array_length(public.collection_snapshot(null)->'cards')<>45 then raise exception 'Seasonal collection count changed';end if;
end $$;
reset role;
do $$ begin
 if (select count(*) from private.test_birthday_claims where user_id='00000000-0000-4000-8000-000000000111')<>1
  or exists(select 1 from public.inventory where card_id='birthday-today')
  or exists(select 1 from public.cards where id='birthday-today') then raise exception 'Birthday isolation or claim uniqueness broken';end if;
end $$;
-- The saved album survives the birthday ending; an exact retry still returns the saved card.
update private.test_cards set available_on=available_on-1 where id='birthday-today';
set local role authenticated;
do $$ begin
 if jsonb_array_length(public.test_birthday_state()->'cards')<>1 or jsonb_array_length(public.open_test_birthday_pack('birthday-today')#>'{state,cards}')<>1 then
  raise exception 'Claimed memory disappeared after expiry';end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000112',true);
do $$ begin
 begin perform public.test_birthday_state();raise exception 'Other test account accessed birthdays';exception when insufficient_privilege then null;end;
 begin perform public.open_test_birthday_pack('birthday-today');raise exception 'Other test account claimed gift';exception when insufficient_privilege then null;end;
end $$;
reset role;
update private.test_cards set available_on=(clock_timestamp() at time zone 'America/Santiago')::date where id='birthday-today';
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000113',true);
set local role authenticated;
do $$ declare state jsonb; opened jsonb; retry jsonb; begin
 if (public.collection_snapshot(null)->>'birthdayAccess')::boolean is distinct from true then
  raise exception 'Familia-2026 member must receive birthdayAccess'; end if;
 state := public.test_birthday_state();
 if state#>>'{event,id}'<>'birthday-today' or jsonb_array_length(state->'cards')<>0 then
  raise exception 'Familia-2026 member must see birthday invitation on event day'; end if;
 if private.can_read_test_artwork('front.webp') then
  raise exception 'Member must not read birthday artwork before opening pack'; end if;
 begin perform public.open_test_birthday_pack('birthday-expired');
  raise exception 'Member opened expired birthday card'; exception when invalid_parameter_value then null; end;
 opened := public.open_test_birthday_pack('birthday-today');
 if jsonb_array_length(opened->'revealed')<>1 or opened#>'{state,event}'<>'null'::jsonb
  or jsonb_array_length(opened#>'{state,cards}')<>1 then
  raise exception 'Member opening must claim card once and hide invitation'; end if;
 if not private.can_read_test_artwork('front.webp') then
  raise exception 'Member must be able to read birthday artwork after claiming'; end if;
 retry := public.open_test_birthday_pack('birthday-today');
 if jsonb_array_length(retry#>'{state,cards}')<>1 then
  raise exception 'Member retry duplicated birthday card'; end if;
 if has_function_privilege('anon','public.test_birthday_state()','execute') or has_function_privilege('anon','public.open_test_birthday_pack(text)','execute') then
  raise exception 'Anonymous gift access exposed';end if;
end $$;
rollback;
