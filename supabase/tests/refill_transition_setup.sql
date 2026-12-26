insert into public.collections values ('refill-transition','Transition','','2026');
insert into auth.users(id,email) select ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'transition-'||n||'@example.invalid' from generate_series(201,204) n;
select private.enroll_user(('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'refill-transition','Transition') from generate_series(201,204) n;
-- 201 has two packs and 15h29 left. 202 has none and 2h left.
-- 203 is full with no clock. 204 has none and was already overdue by 20h.
delete from public.packs where collection_id='refill-transition' and user_id in ('00000000-0000-4000-8000-000000000202','00000000-0000-4000-8000-000000000204');
delete from public.packs where id=(select id from public.packs where collection_id='refill-transition' and user_id='00000000-0000-4000-8000-000000000201' limit 1);
update public.memberships set next_pack_at=case user_id
 when '00000000-0000-4000-8000-000000000201' then now()+interval '15 hours 29 minutes'
 when '00000000-0000-4000-8000-000000000202' then now()+interval '2 hours'
 when '00000000-0000-4000-8000-000000000204' then now()-interval '20 hours'
 else null end where collection_id='refill-transition';
create temporary table transition_clocks as select user_id,next_pack_at from public.memberships where collection_id='refill-transition';
