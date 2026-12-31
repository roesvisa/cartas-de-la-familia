import EmbeddedPostgres from 'embedded-postgres';
import {PGlite} from '@electric-sql/pglite';
import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto';
import {mkdtemp,readFile,readdir,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const dir=await mkdtemp(join(tmpdir(),'cartas-pack-tests-'));
const server=new EmbeddedPostgres({databaseDir:join(dir,'db'),port:55439,user:'postgres',password:'local-tests-only',persistent:false,initdbFlags:['--encoding=UTF8','--no-locale','-c','shared_memory_type=mmap','-c','dynamic_shared_memory_type=mmap'],postgresFlags:['-h','127.0.0.1','-k',dir],onLog:m=>{if(process.env.PG_TEST_DEBUG)console.log(m)},onError:console.error});
const native=process.argv.includes('--native');let wasm;let db;const clients=[];let checks=0;
const check=(ok,message)=>{assert.ok(ok,message);checks++;};
try {
 if(native){await server.initialise();await server.start();db=server.getPgClient();await db.connect();}
 else {wasm=new PGlite({extensions:{pgcrypto}});await wasm.waitReady;db={query:async(sql,args)=>{if(args){const r=await wasm.query(sql,args);return {...r,rowCount:r.rows.length};}const results=await wasm.exec(sql);return results.length===1?results[0]:results;},end:()=>wasm.close()};}
 await db.query(`create role anon;create role authenticated;create role service_role;create schema auth;create schema storage;create schema extensions;
 create table storage.buckets(id text primary key,name text,public boolean);
 create table storage.objects(bucket_id text,name text);create extension pgcrypto with schema extensions;
 create table auth.users(id uuid primary key,email text,invited_at timestamptz,raw_user_meta_data jsonb,raw_app_meta_data jsonb);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create function auth.jwt() returns jsonb language sql stable as $$select nullif(current_setting('request.jwt.claims',true),'')::jsonb$$;
 grant usage on schema auth to authenticated,anon;grant execute on function auth.uid() to authenticated,anon;`);
 for(const file of (await readdir('supabase/migrations')).filter(f=>f.endsWith('.sql')).sort()) {
  const sql=await readFile(`supabase/migrations/${file}`,'utf8');
  if(file.includes('expand_collection_to_45')) {
   const before=(await db.query('select * from public.cards order by id')).rows;
   await db.query(sql);await db.query(sql);
   const after=(await db.query('select * from public.cards order by id')).rows;
   check(after.length===45,'45 cards after repeated expansion');
   check(JSON.stringify(after.filter(c=>c.number<=30))===JSON.stringify(before),'Original cards unchanged');
   check(after.filter(c=>c.number>30).every(c=>!c.available_in_packs && c.image_url==='' && c.realistic_image_url===null),'New positions disabled and without images');
  } else if(file.includes('twelve_hour_pack_refill')) {
   await db.query('begin');
   await db.query(await readFile('supabase/tests/refill_transition_setup.sql','utf8'));
   await db.query(sql);
   await db.query(await readFile('supabase/tests/refill_transition_assert.sql','utf8'));
   await db.query('rollback');
   await db.query(sql);
   checks++;console.log('PASS transition from 24h to 12h');
  } else if(file.includes('naviweed_eight_hour_refill')) {
   await db.query('begin');
   await db.query(await readFile('supabase/tests/naviweed_refill_transition_setup.sql','utf8'));
   await db.query(sql);
   await db.query(await readFile('supabase/tests/naviweed_refill_transition_assert.sql','utf8'));
   await db.query('rollback');
   await db.query(sql);
   checks++;console.log('PASS Naviweed 8h transition; original family unchanged');
  } else if(file.includes('normalize_card_categories')) {
   // Reproduce the production incident before applying the repair migration.
   const before=(await db.query('select * from public.cards order by id')).rows;
   await db.query("update public.cards set category=lower(category) where id in ('moment-23','moment-24')");
   await assert.rejects(db.query(`select private.draw_pack((select jsonb_agg(jsonb_build_object('id',id,'category',category,'available',true)) from public.cards),'{}',0)`),/Rareza no configurada/);
   await db.query(sql);
   const after=(await db.query('select * from public.cards order by id')).rows;
   check(JSON.stringify(after)===JSON.stringify(before),'Migration repairs lowercase rarity without changing any other card fields');
  } else if(file.includes('trade_mvp_test_only')) {
   await db.query('alter table auth.users disable trigger enroll_invited_user');
   await db.query(`insert into auth.users(id,email) values
    ('00000000-0000-4000-8000-000000000901','pruebas@familia.cl'),
    ('00000000-0000-4000-8000-000000000902','pruebas2@familia.cl'),
    ('00000000-0000-4000-8000-000000000903','pruebaweed@familia.cl'),
    ('00000000-0000-4000-8000-000000000904','normal@example.invalid');
    insert into private.collection_test_accounts(user_id,collection_id) values
    ('00000000-0000-4000-8000-000000000901','familia-2026'),
    ('00000000-0000-4000-8000-000000000902','familia-2026'),
    ('00000000-0000-4000-8000-000000000903','naviweed');`);
   await db.query(sql);
  } else await db.query(sql);
 }
 await db.query('alter table auth.users disable trigger enroll_invited_user');
 for(const file of ['isolation.sql','ranking_ties.sql','daily_packs.sql','naviweed_daily_packs.sql','category_normalization.sql','admin_metrics.sql','family_password.sql','admin_member_cards.sql','admin_card_preview.sql','admin_member_activity.sql','isolated_test_account.sql','private_collection_memberships.sql','private_animated_test_card.sql','private_birthday_surprise_flow.sql','trade_mvp.sql']) {
  await db.query(await readFile(`supabase/tests/${file}`,'utf8'));checks++;console.log(`PASS ${file}`);
 }
 await db.query(await readFile('supabase/tests/weighted_packs.sql','utf8'));checks++;console.log('PASS weighted_packs.sql');
 // Real independent PostgreSQL connections: hold membership lock, queue both RPCs, then release.
 if(native){
 const uid='00000000-0000-4000-8000-000000000088';
 await db.query(`insert into auth.users(id,email) values($1,'concurrency@example.invalid');`,[uid]);
 await db.query(`select private.enroll_user($1,'familia-2026','Concurrency')`,[uid]);
 const packs=(await db.query(`select id from public.packs where user_id=$1 order by id`,[uid])).rows;
 for(let i=0;i<2;i++){const c=server.getPgClient();await c.connect();await c.query(`select set_config('request.jwt.claim.sub',$1,false)`,[uid]);await c.query('set role authenticated');clients.push(c);}
 await db.query('begin');await db.query('select 1 from public.memberships where user_id=$1 for update',[uid]);
 const same=clients.map(c=>c.query(`select public.open_pack('familia-2026',$1) as result`,[packs[0].id]));
 await new Promise(r=>setTimeout(r,100));await db.query('commit');
 const results=await Promise.all(same);check(JSON.stringify(results[0].rows[0].result.revealed)===JSON.stringify(results[1].rows[0].result.revealed),'Concurrent retry returns identical cards');
 check(Number((await db.query('select sum(quantity) n from public.inventory where user_id=$1',[uid])).rows[0].n)===3,'Concurrent retry credits exactly three');
 // Own three of four enabled cards manually. The fourth is the only missing card.
 await db.query(`update public.cards set available_in_packs=true where collection_id='familia-2026' and id='moment-4'`);
 await db.query(`insert into public.inventory values($1,'familia-2026','moment-1',5),($1,'familia-2026','moment-2',5),($1,'familia-2026','moment-4',5) on conflict(user_id,collection_id,card_id) do update set quantity=5`,[uid]);
 await db.query(`delete from public.inventory where user_id=$1 and card_id='moment-3'`,[uid]);
 await db.query(`update public.memberships set consecutive_duplicate_packs=0 where user_id=$1`,[uid]);
 // Test-only deterministic RNG; production entropy function is not modified outside this local DB.
 await db.query(`create or replace function private.pack_random() returns double precision language sql volatile set search_path='' as $$select 0.0::double precision$$`);
 await db.query('begin');await db.query('select 1 from public.memberships where user_id=$1 for update',[uid]);
 const different=clients.map((c,i)=>c.query(`select public.open_pack('familia-2026',$1)`,[packs[i+1].id]));
 await new Promise(r=>setTimeout(r,100));await db.query('commit');await Promise.all(different);
 check(Number((await db.query('select sum(quantity) n from public.inventory where user_id=$1',[uid])).rows[0].n)===21,'Concurrent distinct packs credit six');
 check((await db.query(`select quantity from public.inventory where user_id=$1 and card_id='moment-3'`,[uid])).rowCount===1,'Second concurrent opening sees streak 1 and guarantees missing card');
 check((await db.query('select consecutive_duplicate_packs n from public.memberships where user_id=$1',[uid])).rows[0].n===0,'Concurrent guarantee resets streak');
 await db.query(`insert into private.test_trade_inventories(user_id,collection_id,card_id,quantity) values
 ('00000000-0000-4000-8000-000000000901','familia-2026','moment-1',2),
 ('00000000-0000-4000-8000-000000000901','familia-2026','moment-3',2),
 ('00000000-0000-4000-8000-000000000902','familia-2026','moment-2',2);`);
 const a=server.getPgClient(),b1=server.getPgClient(),b2=server.getPgClient();
 for(const [client,account] of [[a,'00000000-0000-4000-8000-000000000901'],[b1,'00000000-0000-4000-8000-000000000902'],[b2,'00000000-0000-4000-8000-000000000902']]){
  await client.connect();clients.push(client);await client.query(`select set_config('request.jwt.claim.sub',$1,false)`,[account]);await client.query('set role authenticated');
 }
 await a.query(`select public.set_trade_mvp_participation('familia-2026',true)`);
 await b1.query(`select public.set_trade_mvp_participation('familia-2026',true)`);
 const first=(await a.query(`select public.create_trade('familia-2026',$1,array['moment-1'],array['moment-2']) as result`,['00000000-0000-4000-8000-000000000902'])).rows[0].result.id;
 const second=(await a.query(`select public.create_trade('familia-2026',$1,array['moment-3'],array['moment-2']) as result`,['00000000-0000-4000-8000-000000000902'])).rows[0].result.id;
 const answers=await Promise.all([b1.query(`select public.respond_trade($1,true) as result`,[first]),b2.query(`select public.respond_trade($1,true) as result`,[second])]);
 check(answers.map(x=>x.rows[0].result.status).sort().join(',')==='accepted,cancelled','Only one competing trade accepts');
 check(Number((await db.query(`select quantity from private.test_trade_inventories where user_id='00000000-0000-4000-8000-000000000902' and card_id='moment-2'`)).rows[0].quantity)===1,'Concurrent trades preserve last copy');
 check(Number((await db.query(`select count(*) n from private.test_trade_inventories where user_id='00000000-0000-4000-8000-000000000902' and card_id in ('moment-1','moment-3')`)).rows[0].n)===1,'Concurrent trades transfer one offered card');
 console.log('PASS real concurrent pack openings and competing trade acceptances');
 } else console.log('SKIP concurrent connections: use npm run test:backend:native on an unrestricted host');
 // A reproducible PRNG only replaces entropy in this disposable database.
 await db.query(`create or replace function private.pack_random() returns double precision language sql volatile set search_path='' as $$select pg_catalog.random()$$;select setseed(0.20261129);`);
 const stats=await db.query(await readFile('supabase/tests/pack_simulation.sql','utf8'));
 const report=(Array.isArray(stats)?stats.at(-1):stats).rows[0].report;
 check(report.max_no_progress<=2,'At most two packs without progress');
 for(const [category,weight] of Object.entries({'Común':70,'Rara':25,'Especial':5})) check(Math.abs(report.base_percent[category]-weight)<1,`Base frequency ${category}`);
 check(Math.abs(report.redistribution['no-special']['Común']-100*70/95)<1,'Missing rarity redistributes proportionally');
 check(report.redistribution['only-rare']['Rara']===100,'Only available rarity always selected');
 check(Math.abs(report.redistribution['guarantee-no-common']['Rara']-100*25/30)<1,'Guarantee redistributes missing rarity weights');
 check(Object.keys(report.guaranteed_positions).length===3,'Guarantee appears in all three positions');
 for(const group of Object.values(report.within_rarity)) check(group.max/group.min<1.3,'Equal weights within rarity');
 await writeFile('docs/pack-simulation-results.json',JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify(report,null,2));console.log(`PASS ${checks} backend groups/checks (SQL assertions and statistics; concurrency=${native})`);
} finally {for(const c of clients)await c.end();if(db)await db.end();if(native)await server.stop();}
