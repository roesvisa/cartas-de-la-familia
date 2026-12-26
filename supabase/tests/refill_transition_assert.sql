do $$
declare u uuid; snap jsonb;
begin
 if exists(select 1 from public.memberships m join transition_clocks t using(user_id)
 where m.collection_id='refill-transition' and m.next_pack_at is distinct from t.next_pack_at-interval '12 hours') then
  raise exception 'Migration did not subtract exactly 12h or changed a null clock';
 end if;
 u:='00000000-0000-4000-8000-000000000201';
 perform set_config('request.jwt.claim.sub',u::text,true);
 snap:=public.collection_snapshot('refill-transition');
 if (snap->>'nextPackAt')::timestamptz <> now()+interval '3 hours 29 minutes' then raise exception 'Future countdown was reset'; end if;
 u:='00000000-0000-4000-8000-000000000202';
 perform set_config('request.jwt.claim.sub',u::text,true);
 snap:=public.collection_snapshot('refill-transition');
 if (select count(*) from public.packs where user_id=u and collection_id='refill-transition' and status='available')<>1
 or (snap->>'nextPackAt')::timestamptz <> now()+interval '2 hours' then raise exception 'Due pack or next 12h cycle incorrect'; end if;
 perform public.collection_snapshot('refill-transition');
 if (select count(*) from public.packs where user_id=u and collection_id='refill-transition' and status='available')<>1 then raise exception 'Refresh duplicated refill'; end if;
 u:='00000000-0000-4000-8000-000000000204';
 perform set_config('request.jwt.claim.sub',u::text,true);
 snap:=public.collection_snapshot('refill-transition');
 if (select count(*) from public.packs where user_id=u and collection_id='refill-transition' and status='available')<>3
 or snap->>'nextPackAt' is not null then raise exception 'Overdue refill exceeded cap or kept timer'; end if;
end $$;
