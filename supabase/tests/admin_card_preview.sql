begin;
insert into auth.users(id,email) values
 ('00000000-0000-4000-8000-000000000091','preview-admin@example.invalid'),
 ('00000000-0000-4000-8000-000000000092','preview-member@example.invalid');
insert into private.analytics_admins values ('00000000-0000-4000-8000-000000000091');
select private.enroll_user('00000000-0000-4000-8000-000000000092','familia-2026','Test');
select private.enroll_user('00000000-0000-4000-8000-000000000092','naviweed','Test');
insert into public.cards(id,collection_id,number,title,category,image_url,realistic_image_url) values
 ('preview-nav','naviweed',999,'Preview','Especial','naviweed-cards/back.webp','naviweed-cards/front.webp');
insert into public.inventory values
 ('00000000-0000-4000-8000-000000000092','familia-2026','moment-1',2),
 ('00000000-0000-4000-8000-000000000092','naviweed','preview-nav',1);
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000091',true);
set local role authenticated;
do $$
declare target_id uuid := '00000000-0000-4000-8000-000000000092'; result jsonb;
begin
 result := public.admin_member_card_detail(target_id,'familia-2026','moment-1');
 if result->>'collectionId' <> 'familia-2026' or result->>'id' <> 'moment-1' then raise exception 'Family detail missing'; end if;
 result := public.admin_member_card_detail(target_id,'naviweed','preview-nav');
 if result->>'imageUrl' <> 'naviweed-cards/back.webp' or result->>'realisticImageUrl' <> 'naviweed-cards/front.webp' then raise exception 'Both full-size faces required'; end if;
 begin
  perform public.admin_member_card_detail(target_id,'familia-2026','preview-nav');
  raise exception 'Cross-collection preview allowed';
 exception when insufficient_privilege then null; end;
 begin
  perform public.admin_member_card_detail(target_id,'familia-2026','moment-2');
  raise exception 'Unowned preview allowed';
 exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000092',true);
do $$ begin
 begin
  perform public.admin_member_card_detail(auth.uid(),'naviweed','preview-nav');
  raise exception 'Non-admin preview allowed';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
update auth.users set raw_app_meta_data='{"family_password_pending":true}' where id='00000000-0000-4000-8000-000000000091';
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000091',true);
set local role authenticated;
do $$ begin
 begin
  perform public.admin_member_card_detail('00000000-0000-4000-8000-000000000092','naviweed','preview-nav');
  raise exception 'Pending password preview allowed';
 exception when sqlstate 'PT428' then null; end;
end $$;
rollback;
