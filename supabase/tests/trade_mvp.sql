begin;
select private.enroll_user('00000000-0000-4000-8000-000000000904','familia-2026','Normal member');
do $$ begin
  if (select count(*) from private.trade_mvp_accounts) <> 2 then
    raise exception 'Only the two Familia emails may be enabled';
  end if;
  if has_function_privilege('anon','public.trade_mvp_state(text)','execute') then
    raise exception 'Anonymous account can call the MVP state RPC';
  end if;
  if has_function_privilege('authenticated','private.test_collection_snapshot_legacy(text)','execute') then
    raise exception 'Legacy snapshot remains callable by test accounts';
  end if;
  if has_function_privilege('anon','public.ack_trade_mvp_acceptance(uuid)','execute') then
    raise exception 'Anonymous account can mark an acceptance as seen';
  end if;
end $$;
insert into private.test_trade_inventories(user_id,collection_id,card_id,quantity) values
 ('00000000-0000-4000-8000-000000000901','familia-2026','moment-1',2),
 ('00000000-0000-4000-8000-000000000902','familia-2026','moment-2',2);

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000904',true);
do $$ begin
  if public.collection_snapshot('familia-2026')->>'tradesAccess' <> 'true' then
    raise exception 'Normal Familia member lacks trade access';
  end if;
  if public.trade_mvp_state('familia-2026')->>'enabled' <> 'false' then
    raise exception 'Normal Familia member should start opted out';
  end if;
  begin perform public.trade_mvp_state('naviweed'); raise exception 'Familia member accessed Naviweed trades';
  exception when insufficient_privilege then null; end;
  begin perform public.create_trade('familia-2026','00000000-0000-4000-8000-000000000901',array['moment-1'],array['moment-2']); raise exception 'Normal player traded with isolated test account';
  exception when invalid_parameter_value then null; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000903',true);
do $$ begin
  if public.collection_snapshot('naviweed')->>'tradesAccess' <> 'false' then raise exception 'Naviweed test account sees trade navigation'; end if;
  begin perform public.trade_mvp_state('familia-2026'); raise exception 'Naviweed test account accessed MVP';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000901',true);
do $$ begin
  if public.collection_snapshot('familia-2026')->>'tradesAccess' <> 'true' then raise exception 'Familia test account lacks navigation'; end if;
  if jsonb_array_length(public.trade_partners('familia-2026')) <> 0 then raise exception 'Inactive partner visible'; end if;
  perform public.set_trade_mvp_participation('familia-2026',true);
  perform public.set_trade_mvp_watch('familia-2026','moment-2',true);
  if public.trade_mvp_state('familia-2026')->'watchIds' <> '["moment-2"]'::jsonb then raise exception 'Watch priority not saved'; end if;
  begin perform public.set_trade_mvp_watch('familia-2026','moment-1',true); raise exception 'Owned card watched';
  exception when invalid_parameter_value then null; end;
  begin perform public.create_trade('familia-2026','00000000-0000-4000-8000-000000000902',array['moment-1'],array['moment-2']); raise exception 'Inactive recipient allowed';
  exception when invalid_parameter_value then null; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000902',true);
select public.set_trade_mvp_participation('familia-2026',true);
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000901',true);
do $$ declare tid uuid; begin
  if jsonb_array_length(public.trade_partners('familia-2026')) <> 1 then raise exception 'Reciprocal partner absent'; end if;
  if not (public.trade_mvp_state('familia-2026')->'availableCardIds' ? 'moment-2') then raise exception 'Available card absent'; end if;
  begin perform public.create_trade('familia-2026','00000000-0000-4000-8000-000000000902',array['moment-1','moment-3'],array['moment-2']); raise exception 'Legacy batch allowed';
  exception when invalid_parameter_value then null; end;
  begin perform public.create_trade('familia-2026','00000000-0000-4000-8000-000000000902',array['moment-1'],array['moment-19']); raise exception 'Wrong rarity allowed';
  exception when invalid_parameter_value then null; end;
  tid := (public.create_trade('familia-2026','00000000-0000-4000-8000-000000000902',array['moment-1'],array['moment-2'])->>'id')::uuid;
  if (select count(*) from jsonb_array_elements(public.list_trades('familia-2026')) x where x->>'id'=tid::text and x->>'status'='pending')<>1 then raise exception 'Pending proposal absent'; end if;
  begin perform public.ack_trade_mvp_acceptance(tid); raise exception 'Pending proposal marked seen';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000902',true);
  if public.respond_trade(tid,true)->>'status'<>'accepted' then raise exception 'Trade not accepted'; end if;
  begin perform public.ack_trade_mvp_acceptance(tid); raise exception 'Recipient marked sender notice seen';
  exception when insufficient_privilege then null; end;
  if (select count(*) from jsonb_array_elements(public.collection_snapshot('familia-2026')->'leaderboard') x where (x->>'unique')::integer=2)<>2 then
    raise exception 'Isolated ranking did not recalculate after acceptance';
  end if;
  begin perform public.respond_trade(tid,true); raise exception 'Trade accepted twice';
  exception when invalid_parameter_value then null; end;
  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000901',true);
  if (select x->>'fromSeenAt' from jsonb_array_elements(public.list_trades('familia-2026')) x where x->>'id'=tid::text) is not null then
    raise exception 'Accepted trade was not initially unread';
  end if;
  perform public.ack_trade_mvp_acceptance(tid);
  if (select x->>'fromSeenAt' from jsonb_array_elements(public.list_trades('familia-2026')) x where x->>'id'=tid::text) is null then
    raise exception 'Sender could not mark acceptance seen';
  end if;
  perform public.ack_trade_mvp_acceptance(tid);
end $$;
reset role;
do $$ begin
  if (select quantity from private.test_trade_inventories where user_id='00000000-0000-4000-8000-000000000901' and card_id='moment-1')<>1
    or (select quantity from private.test_trade_inventories where user_id='00000000-0000-4000-8000-000000000902' and card_id='moment-2')<>1
    or (select count(*) from private.test_trade_inventories where card_id in ('moment-1','moment-2'))<>4 then
    raise exception 'Atomic transfer or retained copies failed';
  end if;
  if exists(select 1 from public.inventory where user_id in ('00000000-0000-4000-8000-000000000901','00000000-0000-4000-8000-000000000902')) then
    raise exception 'MVP changed real inventory';
  end if;
end $$;
delete from private.test_trade_inventories where user_id in ('00000000-0000-4000-8000-000000000901','00000000-0000-4000-8000-000000000902');
insert into private.test_trade_inventories(user_id,collection_id,card_id,quantity) values
 ('00000000-0000-4000-8000-000000000901','familia-2026','moment-1',2),
 ('00000000-0000-4000-8000-000000000902','familia-2026','moment-2',2);
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000901',true);
do $$ declare tid uuid; begin
  tid := (public.create_trade('familia-2026','00000000-0000-4000-8000-000000000902',array['moment-1'],array['moment-2'])->>'id')::uuid;
  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000902',true);
  if public.respond_trade(tid,false)->>'status'<>'rejected' then raise exception 'Reject failed'; end if;
  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000901',true);
  tid := (public.create_trade('familia-2026','00000000-0000-4000-8000-000000000902',array['moment-1'],array['moment-2'])->>'id')::uuid;
  if public.cancel_trade(tid)->>'status'<>'cancelled' then raise exception 'Cancel failed'; end if;
  tid := (public.create_trade('familia-2026','00000000-0000-4000-8000-000000000902',array['moment-1'],array['moment-2'])->>'id')::uuid;
  perform public.set_trade_mvp_participation('familia-2026',false);
  if (select x->>'resolutionReason' from jsonb_array_elements(public.list_trades('familia-2026')) x where x->>'id'=tid::text)<>'participation_disabled' then raise exception 'Disabling participation did not close pending trade'; end if;
end $$;
select public.set_trade_mvp_participation('familia-2026',true);
do $$ declare tid uuid; begin
  tid := (public.create_trade('familia-2026','00000000-0000-4000-8000-000000000902',array['moment-1'],array['moment-2'])->>'id')::uuid;
  perform set_config('test.trade_id',tid::text,true);
end $$;
reset role;
update private.test_trades set expires_at=clock_timestamp()-interval '1 minute' where id=current_setting('test.trade_id')::uuid;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000902',true);
do $$ begin
  if public.respond_trade(current_setting('test.trade_id')::uuid,true)->>'reason'<>'expired' then raise exception 'Expired proposal accepted'; end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000901',true);
select set_config('test.trade_id',(public.create_trade('familia-2026','00000000-0000-4000-8000-000000000902',array['moment-1'],array['moment-2'])->>'id'),true);
reset role;
update private.test_trade_inventories set quantity=1 where user_id='00000000-0000-4000-8000-000000000902' and card_id='moment-2';
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000902',true);
do $$ begin
  if public.respond_trade(current_setting('test.trade_id')::uuid,true)->>'reason'<>'unavailable' then raise exception 'Consumed copy transferred'; end if;
end $$;
reset role;
do $$ begin
  if (select count(*) from private.test_trade_inventories where user_id='00000000-0000-4000-8000-000000000901')<>1 then raise exception 'Unavailable trade partially transferred'; end if;
end $$;
rollback;
