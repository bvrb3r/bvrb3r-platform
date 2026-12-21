import { stagingSQL } from './staging.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { postgis } from '@electric-sql/pglite-postgis'
let db = new PGlite({ extensions: { btree_gist, pgcrypto, postgis } })
const root = '../../supabase/migrations/'
let file = 'platform fixtures'
try {
 await db.exec(`
 create schema auth; create schema storage; create schema extensions;
 create role anon; create role authenticated; create role service_role bypassrls;
 create role supabase_admin; create role authenticator;
 create publication supabase_realtime;
 create table auth.users(id uuid primary key,email text,phone text,raw_user_meta_data jsonb,raw_app_meta_data jsonb,deleted_at timestamptz,is_anonymous boolean default false,phone_confirmed_at timestamptz,email_confirmed_at timestamptz,created_at timestamptz);
 create table auth.identities(id uuid primary key,user_id uuid,provider text,identity_data jsonb);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create function auth.jwt() returns jsonb language sql stable as $$select current_setting('request.jwt.claims',true)::jsonb$$;
 create function auth.role() returns text language sql stable as $$select auth.jwt()->>'role'$$;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(id uuid primary key,bucket_id text,name text,owner uuid,owner_id text);
 set search_path=public,extensions;
 `)
 const files = fs.readdirSync(root).filter(f=>f.endsWith('.sql')).sort()
 for (file of files) {
   let sql = fs.readFileSync(root+file,'utf8')
   sql = stagingSQL(file, sql)
   await db.exec(sql)
 }
 console.log(files.length,'migrations replayed')
 file = 'architect.sql'
 await db.exec(fs.readFileSync(file,'utf8'))
 file = 'synthetic staging fixtures'
 for (const name of ['client','blaze','owner']) {
   await db.query("insert into auth.users(id,email,raw_user_meta_data) values(gen_random_uuid(),$1,'{}')",[name+'@bvrb3r.demo'])
 }
 await db.exec(fs.readFileSync('../..'+'/supabase/seed.staging-minimal.sql','utf8'))
 console.log('Synthetic staging seed passed')
 file = 'booking.sql'
 await db.exec(fs.readFileSync(file,'utf8'))
 console.log('Full schema booking passed')
 file = 'full synthetic recovery'
 async function snapshot() {
   const tables = (await db.query("select tablename,rowsecurity from pg_tables where schemaname='public' order by tablename")).rows
   assert.ok(tables.length >= 282)
   const records = {}
   for (const {tablename} of tables) {
     assert.match(tablename,/^[a-z0-9_]+$/)
     records[tablename]=(await db.query(`select to_jsonb(t) as row from public."${tablename}" t order by to_jsonb(t)::text`)).rows
   }
   return {tables,records}
 }
 const before=await snapshot()
 const archive=await db.dumpDataDir('none')
 await db.close()
 db = new PGlite({loadDataDir:archive,extensions:{btree_gist,pgcrypto,postgis}})
 assert.deepEqual(await snapshot(),before)
 await db.exec(fs.readFileSync('booking.sql','utf8'))
 console.log(before.tables.length,'public tables compared and booking retested after restore')
} catch(e) { console.error(file,e.message,e.where,e.position); process.exitCode=1 }
finally { if (!db.closed) await db.close() }
