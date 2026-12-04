-- The draw engine uses canonical rarity keys. Dashboard edits such as "rara"
-- must not invalidate the entire catalog for every player's next opening.
create function private.normalize_card_category() returns trigger
language plpgsql set search_path='' as $$
begin
 new.category := case lower(btrim(new.category))
  when 'común' then 'Común'
  when 'comun' then 'Común'
  when 'rara' then 'Rara'
  when 'especial' then 'Especial'
  else new.category
 end;
 return new;
end $$;
revoke all on function private.normalize_card_category() from public, anon, authenticated;

create trigger normalize_card_category
before insert or update of category on public.cards
for each row execute function private.normalize_card_category();

-- Normalize only the existing noncanonical values; preserve all other fields,
-- images, inventories, packs, refill clocks, ranking and draw weights.
update public.cards set category=category
where category not in ('Común','Rara','Especial');

-- Reject unknown rarities at catalog-edit time, before they can break openings.
alter table public.cards add constraint cards_category_canonical
check (category in ('Común','Rara','Especial'));
