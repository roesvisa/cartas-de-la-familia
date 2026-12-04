-- The C locale does not lowercase accented uppercase letters. Normalize the
-- accent explicitly so COMÚN is accepted on every supported database locale.
create or replace function private.normalize_card_category() returns trigger
language plpgsql set search_path='' as $$
begin
 new.category := case lower(translate(btrim(new.category), 'Úú', 'uu'))
  when 'comun' then 'Común'
  when 'rara' then 'Rara'
  when 'especial' then 'Especial'
  else new.category
 end;
 return new;
end $$;
revoke all on function private.normalize_card_category() from public, anon, authenticated;
