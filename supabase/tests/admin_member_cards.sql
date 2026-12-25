begin;
insert into auth.users(id,email) values
 ('00000000-0000-4000-8000-000000000071','inventory-admin@example.invalid'),
 ('00000000-0000-4000-8000-000000000072','inventory-member@example.invalid');
insert into private.analytics_admins values ('00000000-0000-4000-8000-000000000071');
select private.enroll_user('00000000-0000-4000-8000-000000000072','familia-2026','Test');
insert into public.inventory values ('00000000-0000-4000-8000-000000000072','familia-2026','moment-1',3);
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000071',true);
set local role authenticated;
do $$
declare target_id uuid := '00000000-0000-4000-8000-000000000072';
begin
  if (select array_agg(quantity) from public.admin_member_cards(target_id,'familia-2026'))
    is distinct from array[3] then raise exception 'Inventory must return one entry with three copies'; end if;
  begin
    perform public.admin_member_cards(target_id,'other');
    raise exception 'Inventory lookup was allowed for an unrelated collection';
  exception when insufficient_privilege then null;
  end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000072',true);
do $$
begin
  begin
    perform public.admin_member_cards(auth.uid(),'familia-2026');
    raise exception 'Non-admin could use the inventory endpoint';
  exception when insufficient_privilege then null;
  end;
end $$;
rollback;
