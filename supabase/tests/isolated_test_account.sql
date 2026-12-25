begin;
insert into auth.users(id,email) values
 ('00000000-0000-4000-8000-000000000051','sandbox@example.invalid'),
 ('00000000-0000-4000-8000-000000000052','member@example.invalid');
insert into private.collection_test_accounts values ('00000000-0000-4000-8000-000000000051');
select private.enroll_user('00000000-0000-4000-8000-000000000052','familia-2026','Real member');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000051',true);
set local role authenticated;
do $$
declare state jsonb := public.collection_snapshot('familia-2026'); opening jsonb;
begin
  if jsonb_array_length(state->'cards')<>45 or
     (select count(*) from jsonb_object_keys(state#>'{inventories,0,quantities}'))<>45 or
     jsonb_array_length(state->'leaderboard')<>0 then
    raise exception 'Sandbox snapshot must be complete and isolated';
  end if;
  for i in 1..5 loop
    opening := public.open_pack('familia-2026',(state#>>'{packs,0,id}')::uuid);
    state := opening->'snapshot';
    if jsonb_array_length(opening->'revealed')<>3 or jsonb_array_length(state->'packs')<>3 then
      raise exception 'Expected three results and unlimited replacement packs';
    end if;
  end loop;
  begin
    perform private.test_collection_snapshot('unrelated');
    raise exception 'Unexpected collection access';
  exception when insufficient_privilege then null; end;
  perform public.record_member_visit();
end $$;
reset role;
do $$
declare sandbox_id uuid := '00000000-0000-4000-8000-000000000051';
begin
  if exists(select 1 from public.packs where user_id=sandbox_id)
     or exists(select 1 from public.inventory where user_id=sandbox_id)
     or exists(select 1 from private.member_visits where user_id=sandbox_id) then
    raise exception 'Sandbox data entered live metrics';
  end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000052',true);
set local role authenticated;
do $$
declare state jsonb := public.collection_snapshot('familia-2026'); opening jsonb;
begin
  begin
    perform private.open_test_pack('familia-2026');
    raise exception 'Regular member accessed sandbox';
  exception when insufficient_privilege then null; end;
  opening := public.open_pack('familia-2026',(state#>>'{packs,0,id}')::uuid);
  if (select count(*) from jsonb_array_elements(opening#>'{snapshot,packs}') p where p->>'status'='available')<>2 then
    raise exception 'Regular packs stopped decrementing';
  end if;
end $$;
rollback;
