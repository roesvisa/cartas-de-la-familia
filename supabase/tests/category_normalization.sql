-- Disposable database only. Test dashboard spelling variants and the real RPC.
begin;
create function pg_temp.assert_true(ok boolean, message text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'FAIL: %',message;end if;end $$;

insert into public.collections values('category-test','Category test','','2026');
insert into public.cards(id,collection_id,number,title,category,image_url,available_in_packs) values
 ('category-a','category-test',1,'A',' comun ','',true),
 ('category-b','category-test',2,'B','rara','',true),
 ('category-c','category-test',3,'C',' ESPECIAL ','',true);
select pg_temp.assert_true(
 (select array_agg(category order by number)=array['Común','Rara','Especial'] from public.cards where collection_id='category-test'),
 'Insert normalizes spaces, accent omission and lowercase');
update public.cards set category=' RARA ' where id='category-b';
update public.cards set category='COMÚN' where id='category-a';
select pg_temp.assert_true((select category='Rara' from public.cards where id='category-b'),'Updates normalize rarity');
select pg_temp.assert_true((select category='Común' from public.cards where id='category-a'),'Accented uppercase common normalizes');
do $$ begin
 begin
  update public.cards set category='Unknown' where id='category-b';
  raise exception 'Accepted an unsupported rarity';
 exception when check_violation then null;end;
 begin
  insert into public.cards(id,collection_id,number,title,category,image_url,available_in_packs)
  values('category-invalid','category-test',4,'Invalid','Unknown','',true);
  raise exception 'Inserted an unsupported rarity';
 exception when check_violation then null;end;
end $$;

insert into auth.users(id,email) values('00000000-0000-4000-8000-000000000099','category-test@example.invalid');
select private.enroll_user('00000000-0000-4000-8000-000000000099','category-test','Categories');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000099',true);
set local role authenticated;
do $$
declare pid uuid; result jsonb; retry jsonb;
begin
 select id into pid from public.packs where user_id=auth.uid() and collection_id='category-test' and status='available' limit 1;
 result:=public.open_pack('category-test',pid);
 retry:=public.open_pack('category-test',pid);
 perform pg_temp.assert_true(jsonb_array_length(result->'revealed')=3,'Authenticated RPC reveals three cards after lowercase rarity edits');
 perform pg_temp.assert_true(result->'revealed'=retry->'revealed','Retry returns the same three cards');
 perform pg_temp.assert_true((select sum(quantity)=3 from public.inventory where user_id=auth.uid() and collection_id='category-test'),'Retry credits only three copies');
 perform pg_temp.assert_true((select status='opened' from public.packs where id=pid),'Pack remains opened');
 begin
  update public.cards set category='Especial' where id='category-b';
  raise exception 'Player can modify catalog';
 exception when insufficient_privilege then null;end;
end $$;
reset role;
rollback;
