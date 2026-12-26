insert into auth.users(id,email) values
 ('00000000-0000-4000-8000-000000000211','eight-hours@example.invalid'),
 ('00000000-0000-4000-8000-000000000212','eight-hours-full@example.invalid');
select private.enroll_user('00000000-0000-4000-8000-000000000211','naviweed','Eight hours');
select private.enroll_user('00000000-0000-4000-8000-000000000211','familia-2026','Eight hours');
select private.enroll_user('00000000-0000-4000-8000-000000000212','naviweed','Full');
update public.memberships set next_pack_at=now()+interval '10 hours' where user_id='00000000-0000-4000-8000-000000000211';
create temporary table eight_hour_before as select * from public.memberships;
