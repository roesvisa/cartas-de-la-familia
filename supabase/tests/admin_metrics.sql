begin;
insert into auth.users(id, email) values
  ('00000000-0000-4000-8000-000000000091', 'admin@example.invalid'),
  ('00000000-0000-4000-8000-000000000092', 'player@example.invalid');
insert into private.analytics_admins values ('00000000-0000-4000-8000-000000000091');
select private.enroll_user('00000000-0000-4000-8000-000000000092', 'familia-2026', 'Prueba');
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000092', true);
set local role authenticated;
do $$
begin
  perform public.open_pack('familia-2026', (select id from public.packs limit 1));
  begin
    perform public.admin_metrics();
    raise exception 'The player read private metrics';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
set local role anon;
do $$
begin
  begin
    perform public.admin_metrics();
    raise exception 'An anonymous request read metrics';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000091', true);
set local role authenticated;
do $$
declare report jsonb := public.admin_metrics('familia-2026', 7, false);
begin
  if not (report @> '{"packs":1,"packs_with_discovery":1,"draws":3,"summary":{"members":1,"active":1,"regular":0},"users":[{"email":"player@example.invalid","total_cards":3,"position":1}]}'::jsonb) then
    raise exception 'Incorrect admin metrics: %', report;
  end if;
  if (report#>>'{users,0,unique_cards}')::int + (report->>'duplicates')::int <> 3 then
    raise exception 'Duplicates counted as unique cards';
  end if;
  if jsonb_array_length(report->'daily') <> 7 then
    raise exception 'The report must include days without activity';
  end if;
end $$;
rollback;
