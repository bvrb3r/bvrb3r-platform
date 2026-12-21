import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const env=JSON.parse(execFileSync('supabase',['status','-o','json'],{encoding:'utf8'}))
assert.equal(env.API_URL,'http://127.0.0.1:54321')
assert.ok(env.SERVICE_ROLE_KEY && env.ANON_KEY)
const cwd=fileURLToPath(new URL('../../',import.meta.url))
const sql=fs.readFileSync(new URL('booking.sql',import.meta.url),'utf8')
const cut=sql.indexOf(' r := public.pr20_create_slot_hold(b,s,l,t+')
assert.ok(cut>0)
execFileSync('psql',['-h','127.0.0.1','-p','54322','-U','postgres','-d','postgres','-X','-v','ON_ERROR_STOP=1'],
 {env:{PGPASSWORD:'postgres'},input:fs.readFileSync(new URL('reconciliation.sql',import.meta.url),'utf8')+'\n'+sql.slice(0,cut)+'end $$; commit;'})
execFileSync(process.execPath,['node_modules/vitest/vitest.mjs','run','qa/isolated/payment.spec.ts'],{
 cwd,stdio:'inherit',env:{PATH:process.env.PATH,HOME:process.env.HOME,CI:'true',
 ISOLATED_STRIPE_REHEARSAL:'1',NEXT_PUBLIC_AUTH_MODE:'supabase',NEXT_PUBLIC_SUPABASE_URL:env.API_URL,
 NEXT_PUBLIC_SUPABASE_ANON_KEY:env.ANON_KEY,SUPABASE_SERVICE_ROLE_KEY:env.SERVICE_ROLE_KEY}})
execFileSync('psql',['-h','127.0.0.1','-p','54322','-U','postgres','-d','postgres','-X','-v','ON_ERROR_STOP=1'],
 {env:{PGPASSWORD:'postgres'},input:['stripe-inbox.sql','stripe-probes.sql','stripe-checks.sql','refund-policy.sql','refund-controls.sql','refund-tests.sql'].map(f=>fs.readFileSync(new URL(f,import.meta.url),'utf8')).join('\n')})
