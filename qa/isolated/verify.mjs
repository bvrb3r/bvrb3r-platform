import assert from "node:assert/strict"
import {PGlite} from '@electric-sql/pglite'
import {btree_gist} from '@electric-sql/pglite/contrib/btree_gist'
import fs from 'node:fs'
let db=new PGlite({extensions:{btree_gist}})
try {
await db.exec(`create role anon; create role authenticated; create role service_role; create schema private; create schema extensions;
create table appointment_services (
  id uuid primary key default gen_random_uuid(),
  duration_min integer,
  buffer_min integer,
  price numeric(10,2),
  deposit_amount numeric(10,2),
  updated_at timestamp with time zone,
  service_id uuid
);
create table appointments (
  id uuid primary key default gen_random_uuid(),
  location_id uuid,
  barber_id uuid,
  client_id uuid,
  service_id uuid,
  status text,
  source text,
  starts_at timestamp with time zone,
  ends_at timestamp with time zone,
  deposit_amount numeric(10,2),
  total_amount numeric(10,2),
  balance_due numeric(10,2),
  tip_amount numeric(10,2),
  client_note text,
  reference_code text,
  lifecycle_revision integer,
  last_actor_role text,
  last_event_type text,
  updated_at timestamp with time zone,
  confirmation_code text,
  shop_id uuid,
  booking_source text,
  service_total numeric(10,2),
  add_on_total numeric(10,2),
  subtotal numeric(10,2),
  discount_total numeric(10,2),
  tax_total numeric(10,2),
  grand_total numeric(10,2),
  cancelled_at timestamp with time zone,
  cancellation_reason text,
  created_by uuid
);
create table barbers (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid,
  reference_code text,
  is_bookable boolean,
  status text
);
create table blocked_times (
  id uuid primary key default gen_random_uuid(),
  barber_id uuid,
  starts_at timestamp with time zone,
  ends_at timestamp with time zone
);
create table clients (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid,
  reference_code text
);
create table internal_operator_access (
  profile_id uuid,
  status text,
  updated_at timestamp with time zone
);
create table locations (
  id uuid primary key default gen_random_uuid(),
  name text,
  reference_code text,
  updated_at timestamp with time zone
);
create table profiles (
  id uuid primary key default gen_random_uuid(),
  updated_at timestamp with time zone
);
create table services (
  id uuid primary key default gen_random_uuid(),
  location_id uuid,
  name text,
  duration_min integer,
  buffer_min integer,
  price numeric(10,2),
  deposit_amount numeric(10,2),
  active boolean,
  reference_code text,
  is_bookable boolean,
  currency text,
  updated_at timestamp with time zone
);
create table shop_operator_access (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid,
  shop_id text,
  location_id uuid,
  status text,
  source text,
  updated_at timestamp with time zone
);`)
await db.exec(fs.readFileSync('../../supabase/migrations/20260728013155_pr20_booking_engine.sql','utf8'))
const [b,s,l,u,c]=[1,2,3,4,5].map(i=>"'00000000-0000-4000-8000-00000000000"+i+"'")
await db.exec(`insert into profiles(id) values (${u}); insert into clients(id,profile_id) values (${c},${u});insert into barbers(id) values (${b}); insert into locations(id) values (${l});insert into services(id,location_id,name,duration_min,buffer_min,price,currency,active,is_bookable) values (${s},${l},'Test',30,0,35,'usd',true,true)`)
async function rpc(call){let x=(await db.query('select public.pr20_'+call+' as result')).rows[0].result; return x}
let tok=i=>"'"+String(i).repeat(64)+"'"
let hold=(i,d)=>rpc(`create_slot_hold(${b},${s},${l},date_trunc('day',now())+interval '${d} days 16 hours',${tok(i)},${u},null,'bvrb3r_app')`)
assert.equal((await hold(1,3)).outcome,'created')
assert.equal((await hold(2,3)).reason,'slot_unavailable')
const x=await rpc(`confirm_booking(${tok(1)},${u},null,${c},${u},'client')`)
assert.equal(x.outcome,'confirmed')
assert.equal(x.servicePriceCents,3500)
const id="'"+x.appointmentId+"'"
assert.equal((await hold(3,4)).outcome,'created')
assert.equal((await rpc(`reschedule_booking(${id},1,${tok(3)},${u},'client')`)).revision,2)
assert.equal((await rpc(`cancel_booking(${id},1,${u},'client')`)).reason,'stale_revision')
assert.equal((await rpc(`cancel_booking(${id},2,${u},'client')`)).outcome,'cancelled')
assert.equal((await hold(4,4)).outcome,'created')
console.log('Booking lifecycle passed')

// Compare full synthetic rows including event IDs and timestamps after restart.
async function capture(database) {
  const state = {}
  for (const table of ['appointments', 'booking_slot_holds', 'booking_events',
                       'appointment_service_snapshots', 'booking_attributions']) {
    state[table] = (await database.query(
      `select to_jsonb(t) as row from public.${table} t order by to_jsonb(t)::text`
    )).rows
    assert.ok(state[table].length, table + ' should contain fixture records')
  }
  return state
}
const before = await capture(db)
const archive = await db.dumpDataDir('none')
await db.close()
db = new PGlite({loadDataDir: archive, extensions: {btree_gist}})
assert.deepEqual(await capture(db), before)
assert.equal((await hold(5,4)).reason, 'slot_unavailable')
assert.equal((await hold(6,5)).outcome, 'created')
console.log('Offline restore, conflict protection and fresh write passed')
} catch(e){console.error(e.message,e.where); process.exitCode=1}
finally {if (!db.closed) await db.close()}
const wallet=new PGlite()
try {
 const fixture=fs.readFileSync('wallet.sql','utf8')
 const patch=fs.readFileSync('../../supabase/recovery/restore_wallet_preference_ownership.sql','utf8')
 await wallet.exec(fixture.replace('-- APPLY_RECOVERY',()=>patch))
 console.log('Wallet ownership passed')
} catch(e){console.error(e.message,e.where); process.exitCode=1}
finally {await wallet.close()}
