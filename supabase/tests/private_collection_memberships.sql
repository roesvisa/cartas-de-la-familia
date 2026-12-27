begin;
alter table auth.users enable trigger enroll_invited_user;
insert into private.collection_access_assignments values ('new-member@example.invalid','naviweed','New member');
insert into auth.users(id,email) values
 ('00000000-0000-4000-8000-000000000041','new-member@example.invalid'),
 ('00000000-0000-4000-8000-000000000042','original@example.invalid');
insert into public.cards(id,collection_id,number,title,category,image_url,available_in_packs) values
 ('nav-test-1','naviweed',1,'Example one','Común','',true),
 ('nav-test-2','naviweed',2,'Example two','Rara','',true),
 ('nav-test-3','naviweed',3,'Example three','Especial','',true);
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000041',true);
set local role authenticated;
do $$
declare state jsonb := public.collection_snapshot(null); opened jsonb;
begin
  if state#>>'{collection,id}' <> 'naviweed'
    or jsonb_array_length(state->'packs') <> 3 or jsonb_array_length(state->'leaderboard') <> 1
    or not private.can_read_naviweed_artwork() then
    raise exception 'Naviweed assignment failed';
  end if;
  begin
    perform public.collection_snapshot('familia-2026');
    raise exception 'Naviweed member accessed real family';
  exception when insufficient_privilege then null; end;
  opened := public.open_pack('naviweed',(state#>>'{packs,0,id}')::uuid);
  if jsonb_array_length(opened->'revealed') <> 3 then raise exception 'Naviweed draw failed'; end if;
end $$;
select public.record_member_visit();
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000042',true);
do $$
begin
  if public.collection_snapshot(null)#>>'{collection,id}' <> 'familia-2026'
     or private.can_read_naviweed_artwork() then
    raise exception 'Original family assignment changed';
  end if;
  begin
    perform public.collection_snapshot('naviweed');
    raise exception 'Original member accessed Naviweed';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$
begin
  if not exists(select 1 from private.member_visits where collection_id='naviweed'
    and user_id='00000000-0000-4000-8000-000000000041') then
    raise exception 'Visit was not scoped to Naviweed';
  end if;
end $$;
rollback;
