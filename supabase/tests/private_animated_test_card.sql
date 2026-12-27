begin;
insert into auth.users(id,email) values
 ('00000000-0000-4000-8000-000000000101','animated-admin@example.invalid'),
 ('00000000-0000-4000-8000-000000000102','animated-test@example.invalid'),
 ('00000000-0000-4000-8000-000000000103','animated-nav-test@example.invalid'),
 ('00000000-0000-4000-8000-000000000104','animated-member@example.invalid');
insert into private.analytics_admins values ('00000000-0000-4000-8000-000000000101');
insert into private.collection_test_accounts(user_id,collection_id) values
 ('00000000-0000-4000-8000-000000000102','familia-2026'),
 ('00000000-0000-4000-8000-000000000103','naviweed');
select private.enroll_user('00000000-0000-4000-8000-000000000104','familia-2026','Member');
insert into private.test_cards values ('test-motion','familia-2026',jsonb_build_object(
 'id','test-motion','collectionId','familia-2026','number',46,'title','Test motion','category','Especial',
 'realisticImageUrl','admin-card-previews/familia-2026/front.webp',
 'imageUrl','admin-card-previews/familia-2026/poster.webp',
 'backVideoUrl','admin-card-previews/familia-2026/back.mp4',
 'backVideoPosterUrl','admin-card-previews/familia-2026/poster.webp'));
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000102',true);
set local role authenticated;
do $$ declare state jsonb := public.collection_snapshot(null); opened jsonb; begin
 if jsonb_array_length(state->'cards')<>46 or state#>>'{inventories,0,quantities,test-motion}'<>'1' then
  raise exception 'Family test account must receive private prototype only virtually'; end if;
 if not exists(select 1 from jsonb_array_elements(state->'cards') c where c->>'id'='test-motion'
   and c->>'backVideoUrl'='admin-card-previews/familia-2026/back.mp4' and c->>'availableInPacks'='false') then
  raise exception 'Video metadata or draw exclusion missing'; end if;
 if not private.can_read_test_artwork('familia-2026/back.mp4') or private.can_read_test_artwork('familia-2026/other.mp4') then
  raise exception 'Test storage scope incorrect'; end if;
 opened := public.open_pack('familia-2026',(state#>>'{packs,0,id}')::uuid);
 if exists(select 1 from jsonb_array_elements(opened->'revealed') r where r#>>'{card,id}'='test-motion') then
  raise exception 'Prototype appeared in test draw'; end if;
 begin perform public.admin_test_cards('familia-2026');raise exception 'Test account gained admin endpoint';
 exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000103',true);
do $$ begin
 if exists(select 1 from jsonb_array_elements(public.collection_snapshot(null)->'cards') c where c->>'id'='test-motion')
  or private.can_read_test_artwork('familia-2026/front.webp') then raise exception 'Naviweed test account leaked private family prototype'; end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000104',true);
do $$ begin
 if jsonb_array_length(public.collection_snapshot(null)->'cards')<>45 or private.can_read_test_artwork('familia-2026/front.webp') then
  raise exception 'Prototype leaked to real family member'; end if;
 begin perform public.admin_test_cards('familia-2026');raise exception 'Player gained admin endpoint';
 exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000101',true);
do $$ begin
 if jsonb_array_length(public.admin_test_cards('familia-2026'))<>1 or jsonb_array_length(public.admin_test_cards('naviweed'))<>0
  or not private.can_read_test_artwork('familia-2026/back.mp4') then raise exception 'Admin laboratory unavailable'; end if;
 if has_function_privilege('anon','public.admin_test_cards(text)','execute') then raise exception 'Anonymous endpoint exposed'; end if;
end $$;
reset role;
do $$ begin
 if exists(select 1 from public.cards where id='test-motion') or exists(select 1 from public.inventory where card_id='test-motion') then
  raise exception 'Prototype wrote to real catalogue or inventory'; end if;
end $$;
rollback;
