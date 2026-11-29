-- Server-only rules. Existing inventories, categories, availability and refill clocks are untouched.
alter table public.memberships add column consecutive_duplicate_packs integer not null default 0
  check (consecutive_duplicate_packs >= 0);

create function private.pack_draw_config() returns jsonb language sql immutable set search_path='' as $$
 select '{"pack_size":3,"weights":{"Común":70,"Rara":25,"Especial":5},"max_same_card":2,"max_without_new":2,"guaranteed_new":1}'::jsonb
$$;

-- Cryptographic entropy, 48 bits in [0,1). No seed or random input is accepted by the RPC.
create function private.pack_random() returns double precision language plpgsql volatile set search_path='' as $$
declare b bytea:=extensions.gen_random_bytes(6); n bigint:=0; i integer;
begin
 for i in 0..5 loop n:=n*256+get_byte(b,i); end loop;
 return n::double precision/281474976710656.0;
end $$;

-- Two-stage weighted sampling. The caller supplies only eligible candidates.
create function private.pick_pack_card(candidates jsonb, weights jsonb) returns text
language plpgsql volatile set search_path='' as $$
declare total double precision; target double precision; cumulative double precision:=0;
 g record; ids text[];
begin
 select sum((weights->>category)::double precision) into total
 from (select distinct c->>'category' as category from jsonb_array_elements(candidates) c) groups;
 if total is null or total<=0 then raise exception 'No hay cartas elegibles.' using errcode='22023'; end if;
 target:=private.pack_random()*total;
 for g in select c->>'category' as category, array_agg(c->>'id' order by c->>'id') as ids
   from jsonb_array_elements(candidates) c group by c->>'category' order by c->>'category'
 loop
  cumulative:=cumulative+(weights->>g.category)::double precision;
  if target<cumulative then ids:=g.ids; exit; end if;
 end loop;
 return ids[1+floor(private.pack_random()*cardinality(ids))::integer];
end $$;

-- Pure draw engine (no database writes). Kept private for SQL tests and simulations.
create function private.draw_pack(catalog jsonb, owned text[], streak integer) returns jsonb
language plpgsql volatile set search_path='' as $$
declare cfg jsonb:=private.pack_draw_config(); eligible jsonb; missing jsonb; candidates jsonb;
 selected text[]:='{}'; chosen text; guaranteed boolean; has_new boolean; slot integer; swap text;
 size integer:=(cfg->>'pack_size')::integer; cap integer:=(cfg->>'max_same_card')::integer;
 threshold integer:=(cfg->>'max_without_new')::integer; next_streak integer;
begin
 owned:=coalesce(owned,'{}');
 select coalesce(jsonb_agg(c),'[]') into eligible from jsonb_array_elements(catalog) c
 where (c->>'available')::boolean;
 if exists(select 1 from jsonb_array_elements(eligible) c where not (cfg->'weights' ? (c->>'category'))) then
  raise exception 'Rareza no configurada.' using errcode='22023';
 end if;
 if (select count(distinct c->>'id') from jsonb_array_elements(eligible) c)*cap<size then
  raise exception 'No hay suficientes cartas distintas disponibles para abrir el sobre.' using errcode='22023';
 end if;
 select coalesce(jsonb_agg(c),'[]') into missing from jsonb_array_elements(eligible) c where not (c->>'id'=any(owned));
 guaranteed:=streak>=threshold and jsonb_array_length(missing)>0;
 if guaranteed then
  -- Reserve the guaranteed card before normal draws so capacity is always respected.
  selected:=array_append(selected,private.pick_pack_card(missing,cfg->'weights'));
 end if;
 while cardinality(selected)<size loop
  select coalesce(jsonb_agg(c),'[]') into candidates from jsonb_array_elements(eligible) c
  where (select count(*) from unnest(selected) x where x=c->>'id')<cap;
  chosen:=private.pick_pack_card(candidates,cfg->'weights');
  selected:=array_append(selected,chosen);
 end loop;
 if guaranteed then
  slot:=1+floor(private.pack_random()*size)::integer;
  swap:=selected[slot]; selected[slot]:=selected[1]; selected[1]:=swap;
 end if;
 has_new:=exists(select 1 from unnest(selected) x where not (x=any(owned)));
 -- A completed eligible catalog carries no banked guarantee into later releases.
 next_streak:=case when has_new or jsonb_array_length(missing)=0 then 0 else least(streak+1,threshold) end;
 return jsonb_build_object('cards',selected,'next_streak',next_streak,'guaranteed',guaranteed,'guaranteed_position',slot);
end $$;
revoke all on function private.pack_draw_config(),private.pack_random(),private.pick_pack_card(jsonb,jsonb),private.draw_pack(jsonb,text[],integer) from public,anon,authenticated;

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
    next_pack_at=coalesce(next_pack_at,clock_timestamp()+interval '24 hours') where user_id=uid and collection_id=cid;
 end if;
 snap:=private.collection_snapshot(cid);
 select jsonb_agg(jsonb_build_object('card',(select c from jsonb_array_elements(snap->'cards') c where c->>'id'=pc.card_id),'duplicate',pc.duplicate) order by pc.position) into reveal from public.pack_cards pc where pc.pack_id=pid;
 return jsonb_build_object('snapshot',snap,'revealed',reveal);
end $$;
