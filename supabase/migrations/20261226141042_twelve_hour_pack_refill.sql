-- Serialize with pack openings so an existing clock is shortened exactly once.
lock table public.memberships in share row exclusive mode;

create or replace function private.replenish_packs(cid text) returns void language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); deadline timestamptz; current_time_at timestamptz; available_count integer; earned integer;
begin
 if uid is null then raise exception 'Debes iniciar sesión.' using errcode='42501'; end if;
 select next_pack_at into deadline from public.memberships where user_id=uid and collection_id=cid for update;
 if not found then raise exception 'No tienes acceso a esta colección.' using errcode='42501'; end if;
 current_time_at:=clock_timestamp();
 select count(*) into available_count from public.packs where user_id=uid and collection_id=cid and status='available';
 if available_count>=3 then
  update public.memberships set next_pack_at=null where user_id=uid and collection_id=cid;
 elsif deadline is not null and deadline<=current_time_at then
  earned:=least(3-available_count, floor(extract(epoch from (current_time_at-deadline))/43200)+1)::integer;
  insert into public.packs(user_id,collection_id) select uid,cid from generate_series(1,earned);
  update public.memberships set next_pack_at=case when available_count+earned>=3 then null else deadline+earned*interval '12 hours' end
    where user_id=uid and collection_id=cid;
 end if;
end $$;
-- Only the existing authenticated entry points call this internal function.
revoke all on function private.replenish_packs(text) from public,anon,authenticated;


create or replace function private.open_pack(cid text,pid uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); p public.packs; chosen text; prior integer; idx integer; snap jsonb; reveal jsonb;
 streak integer; catalog jsonb; owned text[]; draw jsonb;
begin
 if uid is null then raise exception 'Debes iniciar sesión.' using errcode='42501'; end if;
 select consecutive_duplicate_packs into streak from public.memberships where user_id=uid and collection_id=cid for update;
 if not found then raise exception 'No tienes acceso a esta colección.' using errcode='42501'; end if;
 perform private.replenish_packs(cid);
 select * into p from public.packs where id=pid and user_id=uid and collection_id=cid for update;
 if not found then raise exception 'Sobre no disponible.' using errcode='42501'; end if;
 if p.status='available' then
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'category',category,'available',available_in_packs) order by id),'[]')
   into catalog from public.cards where collection_id=cid;
  select coalesce(array_agg(card_id),'{}') into owned from public.inventory where user_id=uid and collection_id=cid and quantity>0;
  draw:=private.draw_pack(catalog,owned,streak);
  for idx in 1..jsonb_array_length(draw->'cards') loop
   chosen:=draw->'cards'->>(idx-1);
   select quantity into prior from public.inventory where user_id=uid and collection_id=cid and card_id=chosen;
   insert into public.pack_cards(pack_id,position,card_id,duplicate) values(pid,idx,chosen,coalesce(prior,0)>0);
   insert into public.inventory values(uid,cid,chosen,1) on conflict(user_id,collection_id,card_id) do update set quantity=public.inventory.quantity+1;
  end loop;
  update public.packs set status='opened',opened_at=clock_timestamp() where id=pid;
  update public.memberships set consecutive_duplicate_packs=(draw->>'next_streak')::integer,
    next_pack_at=coalesce(next_pack_at,clock_timestamp()+interval '12 hours') where user_id=uid and collection_id=cid;
 end if;
 snap:=private.collection_snapshot(cid);
 select jsonb_agg(jsonb_build_object('card',(select c from jsonb_array_elements(snap->'cards') c where c->>'id'=pc.card_id),'duplicate',pc.duplicate) order by pc.position) into reveal from public.pack_cards pc where pc.pack_id=pid;
 return jsonb_build_object('snapshot',snap,'revealed',reveal);
end $$;

-- Keep elapsed time in the current cycle. Overdue clocks are reconciled by
-- the existing snapshot/open endpoints, with the same capacity of three.
update public.memberships
set next_pack_at = next_pack_at - interval '12 hours'
where next_pack_at is not null;
