-- Keep accepted-trade notices unread for the proposer across sessions and devices.
alter table private.test_trades add column from_seen_at timestamptz;

create or replace function private.list_trades(cid text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid;
begin
  uid := private.require_trade_mvp(cid);
  update private.test_trades set status='cancelled',resolved_at=clock_timestamp(),resolution_reason='expired'
  where flow_version=2 and status='pending' and expires_at<=clock_timestamp()
    and collection_id=cid and (from_user_id=uid or to_user_id=uid);
  return coalesce((select jsonb_agg(jsonb_build_object(
    'id',t.id,'collectionId',t.collection_id,
    'fromUser',jsonb_build_object('id',t.from_user_id,'name',coalesce(nullif(pf.name,''),'Pruebas'),'initials',coalesce(nullif(pf.initials,''),'PR'),'avatarUrl',pf.avatar_url),
    'toUser',jsonb_build_object('id',t.to_user_id,'name',coalesce(nullif(pt.name,''),'Pruebas'),'initials',coalesce(nullif(pt.initials,''),'PR'),'avatarUrl',pt.avatar_url),
    'offeredCards',t.offered_cards,'requestedCards',t.requested_cards,
    'offeredPoints',t.offered_points,'requestedPoints',t.requested_points,
    'status',t.status,'createdAt',t.created_at,'resolvedAt',t.resolved_at,'expiresAt',t.expires_at,
    'resolutionReason',t.resolution_reason,'fromSeenAt',case when t.from_user_id=uid then t.from_seen_at else null end
  ) order by (t.status='pending') desc,
    (t.status='accepted' and t.from_user_id=uid and t.from_seen_at is null) desc,t.created_at desc)
  from (select * from private.test_trades where flow_version=2 and collection_id=cid
    and (from_user_id=uid or to_user_id=uid)
    order by (status='pending') desc,
      (status='accepted' and from_user_id=uid and from_seen_at is null) desc,created_at desc limit 50) t
  left join public.profiles pf on pf.id=t.from_user_id
  left join public.profiles pt on pt.id=t.to_user_id), '[]'::jsonb);
end;
$$;

create function private.ack_trade_mvp_acceptance(tid uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid; seen timestamptz;
begin
  uid := private.require_trade_mvp('familia-2026');
  update private.test_trades
  set from_seen_at=coalesce(from_seen_at,clock_timestamp())
  where id=tid and collection_id='familia-2026' and flow_version=2
    and status='accepted' and from_user_id=uid
  returning from_seen_at into seen;
  if not found then
    raise exception 'Aviso no disponible para esta cuenta.' using errcode='42501';
  end if;
  return jsonb_build_object('seenAt',seen);
end;
$$;
revoke all on function private.ack_trade_mvp_acceptance(uuid) from public, anon, authenticated;
grant execute on function private.ack_trade_mvp_acceptance(uuid) to authenticated;

create function public.ack_trade_mvp_acceptance(tid uuid)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.ack_trade_mvp_acceptance(tid)
$$;
revoke all on function public.ack_trade_mvp_acceptance(uuid) from public, anon, authenticated;
grant execute on function public.ack_trade_mvp_acceptance(uuid) to authenticated;
