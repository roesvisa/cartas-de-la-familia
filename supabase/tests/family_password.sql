begin;
insert into auth.users(id,email,raw_app_meta_data) values
  ('00000000-0000-4000-8000-000000000081','reset-admin@example.invalid','{}'),
  ('00000000-0000-4000-8000-000000000082','reset-user@example.invalid','{"family_password_pending":true}');
insert into private.analytics_admins values ('00000000-0000-4000-8000-000000000081');
select private.enroll_user('00000000-0000-4000-8000-000000000082','familia-2026','Test');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000081',true);
set local role authenticated;
do $$
begin
  if not public.can_reset_family_password('00000000-0000-4000-8000-000000000082','familia-2026') or
    public.can_reset_family_password('00000000-0000-4000-8000-000000000082','other') then
    raise exception 'Admin reset permission is not scoped to the collection';
  end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000082',true);
do $$
begin
  if public.can_reset_family_password(auth.uid(),'familia-2026') then
    raise exception 'Player can reset accounts';
  end if;
  begin
    perform public.collection_snapshot('familia-2026');
    raise exception 'Temporary password allows collection loading';
  exception when sqlstate 'PT428' then null;
  end;
  begin
    perform public.open_pack('familia-2026','00000000-0000-4000-8000-000000000083');
    raise exception 'Temporary password allows opening packs';
  exception when sqlstate 'PT428' then null;
  end;
end $$;
reset role;
update auth.users set raw_app_meta_data='{"family_password_pending":false}' where id='00000000-0000-4000-8000-000000000082';
set local role authenticated;
select public.collection_snapshot('familia-2026') is not null as restored;
rollback;
