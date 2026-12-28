-- One-off birthday gift for Ignacia (ignacia@familia.cl): 3 full packs in familia-2026,
-- normal 12h countdown starts when she opens the first, counts in ranking,
-- and caps total duplicates across these 3 gift packs at 3.
create table private.birthday_gift_packs (
  pack_id uuid primary key references public.packs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  max_duplicates integer not null default 3 check (max_duplicates >= 0)
);
alter table private.birthday_gift_packs enable row level security;
revoke all on private.birthday_gift_packs from public, anon, authenticated;

create or replace function private.open_pack(cid text, pid uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  p public.packs;
  chosen text;
  prior integer;
  idx integer;
  snap jsonb;
  reveal jsonb;
  streak integer;
  catalog jsonb;
  owned text[];
  draw jsonb;
  gift_cap integer;
  gift_dups integer := 0;
  missing jsonb;
  cfg jsonb := private.pack_draw_config();
  final_cards text[] := '{}';
  i integer;
  has_new boolean := false;
begin
  if uid is null then raise exception 'Debes iniciar sesión.' using errcode = '42501'; end if;
  select consecutive_duplicate_packs into streak
  from public.memberships where user_id = uid and collection_id = cid for update;
  if not found then raise exception 'No tienes acceso a esta colección.' using errcode = '42501'; end if;
  perform private.replenish_packs(cid);
  select * into p from public.packs where id = pid and user_id = uid and collection_id = cid for update;
  if not found then raise exception 'Sobre no disponible.' using errcode = '42501'; end if;
  if p.status = 'available' then
    select coalesce(jsonb_agg(jsonb_build_object('id', id, 'category', category, 'available', available_in_packs) order by id), '[]')
      into catalog from public.cards where collection_id = cid;
    select coalesce(array_agg(card_id), '{}') into owned
      from public.inventory where user_id = uid and collection_id = cid and quantity > 0;
    draw := private.draw_pack(catalog, owned, streak);

    select b.max_duplicates into gift_cap
    from private.birthday_gift_packs b
    where b.pack_id = pid and b.user_id = uid;

    if found then
      select count(*)::integer into gift_dups
      from public.pack_cards pc
      join private.birthday_gift_packs b on b.pack_id = pc.pack_id
      where b.user_id = uid and pc.duplicate;

      for i in 1..jsonb_array_length(draw->'cards') loop
        chosen := draw->'cards'->>(i - 1);
        if chosen = any(owned) and gift_dups >= gift_cap then
          select coalesce(jsonb_agg(c), '[]') into missing
          from jsonb_array_elements(catalog) c
          where (c->>'available')::boolean
            and not (c->>'id' = any(owned))
            and not (c->>'id' = any(final_cards));
          if jsonb_array_length(missing) > 0 then
            chosen := private.pick_pack_card(missing, cfg->'weights');
          end if;
        end if;
        if chosen = any(owned) then
          gift_dups := gift_dups + 1;
        else
          has_new := true;
        end if;
        final_cards := array_append(final_cards, chosen);
      end loop;
    else
      for i in 1..jsonb_array_length(draw->'cards') loop
        chosen := draw->'cards'->>(i - 1);
        if not (chosen = any(owned)) then
          has_new := true;
        end if;
        final_cards := array_append(final_cards, chosen);
      end loop;
    end if;

    for idx in 1..cardinality(final_cards) loop
      chosen := final_cards[idx];
      select quantity into prior from public.inventory where user_id = uid and collection_id = cid and card_id = chosen;
      insert into public.pack_cards(pack_id, position, card_id, duplicate) values (pid, idx, chosen, coalesce(prior, 0) > 0);
      insert into public.inventory values (uid, cid, chosen, 1)
        on conflict (user_id, collection_id, card_id) do update set quantity = public.inventory.quantity + 1;
    end loop;

    update public.packs set status = 'opened', opened_at = clock_timestamp() where id = pid;
    update public.memberships set
      consecutive_duplicate_packs = case when gift_cap is not null and has_new then 0 else (draw->>'next_streak')::integer end,
      next_pack_at = coalesce(next_pack_at, clock_timestamp() + case when cid = 'naviweed' then interval '8 hours' else interval '12 hours' end)
    where user_id = uid and collection_id = cid;
  end if;
  snap := private.collection_snapshot(cid);
  select jsonb_agg(jsonb_build_object(
    'card', (select c from jsonb_array_elements(snap->'cards') c where c->>'id' = pc.card_id),
    'duplicate', pc.duplicate
  ) order by pc.position) into reveal from public.pack_cards pc where pc.pack_id = pid;
  return jsonb_build_object('snapshot', snap, 'revealed', reveal);
end $$;
