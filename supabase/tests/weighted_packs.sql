-- Run only in a disposable local database. Every test mutation rolls back.
begin;
create function pg_temp.assert_true(ok boolean, message text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'FAIL: %',message;end if;end $$;
create or replace function private.pack_random() returns double precision language sql volatile set search_path='' as $$select 0.0::double precision$$;
do $$
declare cat jsonb:='[{"id":"a","category":"Común","available":true},{"id":"b","category":"Común","available":true},{"id":"s","category":"Especial","available":true},{"id":"off","category":"Rara","available":false}]'; d jsonb; missing_special jsonb;
begin
 d:=private.draw_pack(cat,'{}',0);
 perform pg_temp.assert_true(d->'cards'='["a","b","s"]','Three distinct cards required, never duplicate within one pack');
 perform pg_temp.assert_true((d->>'next_streak')::int=0,'New card resets counter');
 d:=private.draw_pack(cat,array['a','b','s'],0);
 perform pg_temp.assert_true(not (d->>'guaranteed')::boolean and (d->>'next_streak')::int=0,'Complete enabled catalog clears banked guarantee');
 d:=private.draw_pack(cat||'[{"id":"new","category":"Rara","available":true}]',array['a','b'],0);
 perform pg_temp.assert_true((d->>'next_streak')::int=0,'Drawing missing card resets streak');
 d:=private.draw_pack(cat||'[{"id":"new","category":"Rara","available":true}]',array['a','b','s'],0);
 perform pg_temp.assert_true(not (d->>'guaranteed')::boolean and (d->>'next_streak')::int=1,'One duplicate pack reaches threshold one');
 d:=private.draw_pack(cat||'[{"id":"new","category":"Rara","available":true}]',array['a','b','s'],1);
 perform pg_temp.assert_true(d->'cards' ? 'new' and jsonb_array_length(d->'cards')=3,'Next pack guarantees missing card within three slots');
 perform pg_temp.assert_true((d->>'next_streak')::int=0 and (d->>'guaranteed')::boolean,'Guarantee resets streak');
 perform pg_temp.assert_true(not (d->'cards' ? 'off'),'Disabled rarity excluded including guarantee');
 begin perform private.draw_pack('[{"id":"a","category":"Común","available":true}]','{}',0);raise exception 'Accepted impossible catalog';exception when invalid_parameter_value then null;end;
 begin perform private.draw_pack('[]','{}',0);raise exception 'Accepted empty catalog';exception when invalid_parameter_value then null;end;
end $$;
-- Existing inventory is manually assigned and must be treated as owned.
insert into auth.users(id,email) values('00000000-0000-4000-8000-000000000077','draw-test@example.invalid');
insert into public.collections values('draw-test','Draw test','','2026');
insert into public.cards(id,collection_id,number,title,category,image_url,available_in_packs) values
 ('draw-a','draw-test',1,'A','Común','',true),('draw-b','draw-test',2,'B','Común','',true),('draw-c','draw-test',3,'C','Común','',true),('draw-s','draw-test',4,'S','Especial','',true);
select private.enroll_user('00000000-0000-4000-8000-000000000077','draw-test','Draw');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000077',true);
insert into public.inventory values('00000000-0000-4000-8000-000000000077','draw-test','draw-a',10),('00000000-0000-4000-8000-000000000077','draw-test','draw-b',4),('00000000-0000-4000-8000-000000000077','draw-test','draw-c',2);
do $$
declare uid uuid:=auth.uid(); pid uuid; first_draw jsonb; second_draw jsonb; n integer; q integer;
begin
 perform pg_temp.assert_true((select consecutive_duplicate_packs=0 from public.memberships where user_id=uid and collection_id='draw-test'),'Manual inventory does not change streak');
 for n in 1..2 loop
  select id into pid from public.packs where user_id=uid and collection_id='draw-test' and status='available' limit 1;
  first_draw:=public.open_pack('draw-test',pid);
  second_draw:=public.open_pack('draw-test',pid);
  perform pg_temp.assert_true(first_draw->'revealed'=second_draw->'revealed','Retry returns original cards');
  select sum(quantity) into q from public.inventory where user_id=uid and collection_id='draw-test';
  perform pg_temp.assert_true(q=16+3*n,'Retry never adds rewards and manual quantities preserved');
  perform pg_temp.assert_true((select consecutive_duplicate_packs=case when n<2 then n else 0 end from public.memberships where user_id=uid and collection_id='draw-test'),'Persisted counter changes once per pack');
 end loop;
 perform pg_temp.assert_true((select count(*)=1 from public.pack_cards where pack_id=pid and not duplicate),'Only guaranteed new card records a first discovery');
 perform pg_temp.assert_true((select count(*)=4 from public.inventory where user_id=uid and collection_id='draw-test'),'New inventory row created');
end $$;
-- Impossible catalogs and failures after inventory writes must roll back pack, cards, counter and refill.
insert into public.packs(user_id,collection_id) values(auth.uid(),'draw-test');
update public.cards set available_in_packs=false where collection_id='draw-test' and id<>'draw-a';
do $$
declare pid uuid; before_inventory jsonb; before_membership jsonb;
begin
 select id into pid from public.packs where user_id=auth.uid() and collection_id='draw-test' and status='available' limit 1;
 select jsonb_agg(to_jsonb(i) order by card_id) into before_inventory from public.inventory i where collection_id='draw-test';
 select to_jsonb(m) into before_membership from public.memberships m where user_id=auth.uid() and collection_id='draw-test';
 begin perform public.open_pack('draw-test',pid);raise exception 'Should fail impossible pack';exception when invalid_parameter_value then null;end;
 perform pg_temp.assert_true((select status='available' from public.packs where id=pid),'Failed pack not consumed');
 perform pg_temp.assert_true((select count(*)=0 from public.pack_cards where pack_id=pid),'Failed pack has no draws');
 perform pg_temp.assert_true(before_inventory=(select jsonb_agg(to_jsonb(i) order by card_id) from public.inventory i where collection_id='draw-test'),'Failed pack leaves inventory unchanged');
 perform pg_temp.assert_true(before_membership=(select to_jsonb(m) from public.memberships m where user_id=auth.uid() and collection_id='draw-test'),'Failed pack leaves timer and streak unchanged');
end $$;
update public.cards set available_in_packs=true where collection_id='draw-test';
create function pg_temp.fail_pack() returns trigger language plpgsql as $$begin raise exception 'Injected failure' using errcode='P0002';end$$;
create trigger fail_pack before update on public.packs for each row execute function pg_temp.fail_pack();
do $$
declare pid uuid; before_inventory jsonb;
begin
 select id into pid from public.packs where user_id=auth.uid() and collection_id='draw-test' and status='available' limit 1;
 select jsonb_agg(to_jsonb(i) order by card_id) into before_inventory from public.inventory i where collection_id='draw-test';
 begin perform public.open_pack('draw-test',pid);raise exception 'Expected injected failure';exception when no_data_found then null;end;
 perform pg_temp.assert_true(before_inventory=(select jsonb_agg(to_jsonb(i) order by card_id) from public.inventory i where collection_id='draw-test'),'Error after rewards rolls back inventory');
 perform pg_temp.assert_true((select status='available' from public.packs where id=pid),'Error after rewards rolls back consumption');
 perform pg_temp.assert_true((select count(*)=0 from public.pack_cards where pack_id=pid),'Error after rewards rolls back draws');
end $$;
drop trigger fail_pack on public.packs;
set local role authenticated;
do $$ begin
 begin update public.memberships set consecutive_duplicate_packs=0;raise exception 'Writable counter';exception when insufficient_privilege then null;end;
 begin perform private.draw_pack('[]','{}',2);raise exception 'Callable engine';exception when insufficient_privilege then null;end;
 begin perform private.pack_random();raise exception 'Callable random';exception when insufficient_privilege then null;end;
 begin perform private.pack_draw_config();raise exception 'Callable config';exception when insufficient_privilege then null;end;
end $$;
reset role;
select 'PASS: weighted rules, duplicates, missing-only guarantee, persistence, retry, rollback, denied manipulation' as result;
rollback;
