-- 1,000 independent synthetic users. Runs only against a disposable database.
create temporary table simulation_draws(user_no int,pack_no int,position int,card_id text,category text,guaranteed boolean);
create temporary table simulation_users(user_no int,at10 int,at20 int,at30 int,duplicates int,guarantees int,max_streak int);
create temporary table base_draws(card_id text,category text);
create temporary table redistribution(scenario text,category text);
do $$
declare catalog jsonb; weights jsonb:=private.pack_draw_config()->'weights'; owned text[]; selected text[]; d jsonb;
 streak integer; max_streak integer; at10 integer; at20 integer; p integer; dup integer; guarantees integer; chosen text;
 u integer; j integer; cat text; guaranteed_position integer; subset jsonb;
begin
 select jsonb_agg(jsonb_build_object('id',i::text,'category',case when i<=17 then 'Común' when i<=26 then 'Rara' else 'Especial' end,'available',true) order by i)
 into catalog from generate_series(1,30) i;
 for j in 1..60000 loop
  chosen:=private.pick_pack_card(catalog,weights);
  insert into base_draws values(chosen,case when chosen::int<=17 then 'Común' when chosen::int<=26 then 'Rara' else 'Especial' end);
 end loop;
 -- Same weighted selector is used for missing-only guarantee candidates.
 for j in 1..15000 loop
  select jsonb_agg(c) into subset from jsonb_array_elements(catalog) c where c->>'category'<>'Especial';
  chosen:=private.pick_pack_card(subset,weights);
  insert into redistribution values('no-special',case when chosen::int<=17 then 'Común' else 'Rara' end);
  select jsonb_agg(c) into subset from jsonb_array_elements(catalog) c where c->>'category'='Rara';
  chosen:=private.pick_pack_card(subset,weights);
  insert into redistribution values('only-rare','Rara');
  d:=private.draw_pack(catalog,array['1','2','3','4','5','6','7','8','9','10','11','12','13','14','15','16','17'],2);
  chosen:=d->'cards'->>((d->>'guaranteed_position')::int-1);
  insert into redistribution values('guarantee-no-common',case when chosen::int<=26 then 'Rara' else 'Especial' end);
 end loop;
 for u in 1..1000 loop
  owned:='{}';streak:=0;max_streak:=0;at10:=null;at20:=null;p:=0;dup:=0;guarantees:=0;
  while cardinality(owned)<30 loop
   p:=p+1;if p>100 then raise exception 'Failed to complete in 100 packs';end if;
   d:=private.draw_pack(catalog,owned,streak);
   select array_agg(x) into selected from jsonb_array_elements_text(d->'cards') x;
   if cardinality(selected)<>3 or exists(select 1 from unnest(selected) x group by x having count(*)>2) then raise exception 'Invalid pack';end if;
   if not exists(select 1 from unnest(selected) x where not (x=any(owned))) then dup:=dup+1;end if;
   guaranteed_position:=(d->>'guaranteed_position')::int;
   if (d->>'guaranteed')::boolean then
    guarantees:=guarantees+1;
    if selected[guaranteed_position]=any(owned) then raise exception 'Guaranteed card already owned';end if;
   end if;
   for j in 1..3 loop
    cat:=case when selected[j]::int<=17 then 'Común' when selected[j]::int<=26 then 'Rara' else 'Especial' end;
    insert into simulation_draws values(u,p,j,selected[j],cat,coalesce(j=guaranteed_position,false));
   end loop;
   select array_agg(distinct x) into owned from unnest(owned||selected) x;
   streak:=(d->>'next_streak')::int;max_streak:=greatest(max_streak,streak);
   if cardinality(owned)>=10 and at10 is null then at10:=p;end if;
   if cardinality(owned)>=20 and at20 is null then at20:=p;end if;
  end loop;
  insert into simulation_users values(u,at10,at20,p,dup,guarantees,max_streak);
 end loop;
end $$;
select jsonb_build_object(
 'seed',0.20261129,'users',1000,'catalog','17 Común / 9 Rara / 4 Especial',
 'packs',(select sum(at30) from simulation_users),
 'base_percent',(select jsonb_object_agg(category,percent) from (select category,round(100.0*count(*)/60000,3) percent from base_draws group by category) q),
 'within_rarity',(select jsonb_object_agg(category,jsonb_build_object('min',lo,'max',hi,'mean',avg_n)) from (select category,min(n) lo,max(n) hi,round(avg(n),2) avg_n from (select category,card_id,count(*) n from base_draws group by category,card_id) q group by category) q),
 'redistribution',(select jsonb_object_agg(scenario,frequencies) from (select scenario,jsonb_object_agg(category,percent) frequencies from (select scenario,category,round(100.0*count(*)/15000,3) percent from redistribution group by scenario,category) q group by scenario) q),
 'normal_percent',(select jsonb_object_agg(category,percent) from (select category,round(100.0*count(*)/(select count(*) from simulation_draws where not guaranteed),3) percent from simulation_draws where not guaranteed group by category) q),
 'effective_percent',(select jsonb_object_agg(category,percent) from (select category,round(100.0*count(*)/(select count(*) from simulation_draws),3) percent from simulation_draws group by category) q),
 'milestones',(select jsonb_object_agg(target,stats) from (select target,jsonb_build_object('mean',round(avg(n),2),'median',percentile_cont(.5) within group(order by n),'p10',percentile_cont(.1) within group(order by n),'p90',percentile_cont(.9) within group(order by n),'p95',percentile_cont(.95) within group(order by n)) stats from simulation_users cross join lateral (values('10',at10),('20',at20),('30',at30)) v(target,n) group by target) q),
 'duplicate_pack_percent',(select round(100.0*sum(duplicates)/sum(at30),3) from simulation_users),
 'guarantee_pack_percent',(select round(100.0*sum(guarantees)/sum(at30),3) from simulation_users),
 'guaranteed_positions',(select jsonb_object_agg(position,n) from (select position,count(*) n from simulation_draws where guaranteed group by position) q),
 'max_no_progress',(select max(max_streak) from simulation_users)
) as report;
