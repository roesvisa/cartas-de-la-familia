-- Común is provisional only. These positions cannot enter any pack draw.
-- Existing cards (including later edits to new positions) are never overwritten.
DO $$
BEGIN
  LOCK TABLE public.cards IN SHARE ROW EXCLUSIVE MODE;
  IF (SELECT count(*) FROM public.cards WHERE collection_id='familia-2026' AND number BETWEEN 1 AND 30) <> 30 THEN
    RAISE EXCEPTION 'Expected the original 30 positions';
  END IF;
  IF EXISTS (SELECT 1 FROM public.cards WHERE (id IN (SELECT 'moment-'||n FROM generate_series(31,45) n) OR (collection_id='familia-2026' AND number BETWEEN 31 AND 45)) AND (collection_id <> 'familia-2026' OR id <> 'moment-'||number OR number NOT BETWEEN 31 AND 45)) THEN
    RAISE EXCEPTION 'Conflicting card identity or position';
  END IF;
  INSERT INTO public.cards (id,collection_id,number,title,category,image_url,realistic_image_url,realistic_image_position,available_in_packs)
  SELECT 'moment-'||n,'familia-2026',n,'Carta '||n,'Común','',NULL,NULL,false
  FROM generate_series(31,45) n
  ON CONFLICT (id) DO NOTHING;
  IF (SELECT count(*) FROM public.cards WHERE collection_id='familia-2026') <> 45 THEN
    RAISE EXCEPTION 'Expected exactly 45 cards';
  END IF;
END $$;
