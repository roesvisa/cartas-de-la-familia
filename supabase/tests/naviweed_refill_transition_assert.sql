do $$ begin
 if exists(select 1 from public.memberships m join eight_hour_before b using(user_id,collection_id)
 where (m.collection_id <> 'naviweed' and to_jsonb(m) is distinct from to_jsonb(b))
 or (m.collection_id = 'naviweed' and m.next_pack_at is distinct from b.next_pack_at-interval '4 hours')) then
  raise exception 'Migration changed original family or shifted Naviweed incorrectly';
 end if;
 if private.pack_refill_interval('familia-2026') <> interval '12 hours'
 or private.pack_refill_interval('naviweed') <> interval '8 hours' then
  raise exception 'Incorrect per-collection interval';
 end if;
end $$;
