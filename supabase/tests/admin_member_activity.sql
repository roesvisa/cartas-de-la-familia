begin;
insert into auth.users(id,email) values
 ('00000000-0000-4000-8000-000000000061','activity-admin@example.invalid'),
 ('00000000-0000-4000-8000-000000000062','activity-member@example.invalid');
insert into private.analytics_admins values ('00000000-0000-4000-8000-000000000061');
select private.enroll_user('00000000-0000-4000-8000-000000000062','familia-2026','Test');
insert into public.packs(id,user_id,collection_id,status,opened_at) values
 ('00000000-0000-4000-8000-000000000063','00000000-0000-4000-8000-000000000062','familia-2026','opened',now()-interval '2 days'),
 ('00000000-0000-4000-8000-000000000064','00000000-0000-4000-8000-000000000062','familia-2026','opened',now()-interval '1 day'),
 ('00000000-0000-4000-8000-000000000065','00000000-0000-4000-8000-000000000062','familia-2026','opened',now());
insert into public.pack_cards(pack_id,position,card_id,duplicate)
select p.id,n,'moment-'||n, p.id <> '00000000-0000-4000-8000-000000000063'
from public.packs p cross join generate_series(1,3) n
where p.user_id='00000000-0000-4000-8000-000000000062' and p.status='opened';
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000062',true);
set local role authenticated;
select set_config('request.jwt.claims','{"session_id":"first"}',true);
select public.record_member_visit();
select public.record_member_visit();
select set_config('request.jwt.claims','{"session_id":"second"}',true);
select pg_sleep(0.005);
select public.record_member_visit();
do $$
begin
  begin
    perform public.admin_member_activity(auth.uid(),'familia-2026','visits',0);
    raise exception 'A regular member read activity';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
insert into private.member_visits(user_id,collection_id,entered_at,session_id) values
 ('00000000-0000-4000-8000-000000000062','naviweed',now()+interval '1 day','other-collection');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000061',true);
set local role authenticated;
do $$
declare
  target uuid := '00000000-0000-4000-8000-000000000062';
  packs jsonb := public.admin_member_activity(target,'familia-2026','packs',0);
  visits jsonb := public.admin_member_activity(target,'familia-2026','visits',0);
begin
  if not (packs @> '{"total":3,"currentStreak":2,"longestStreak":2}'::jsonb)
    or jsonb_array_length(packs#>'{packs,0,cards}') <> 3
    or (packs#>>'{packs,2,cards,0,duplicate}')::boolean then
    raise exception 'Incorrect pack history or streak';
  end if;
  if (select u->>'last_entered' from jsonb_array_elements(public.admin_metrics('familia-2026',7,true)->'users') u
      where u->>'id' = target::text)::timestamptz is distinct from (visits#>>'{visits,0}')::timestamptz then
    raise exception 'Dashboard last entry does not match member detail';
  end if;
  if not (visits @> '{"total":2}'::jsonb) then
    raise exception 'Visits recorded twice';
  end if;
end $$;
rollback;
