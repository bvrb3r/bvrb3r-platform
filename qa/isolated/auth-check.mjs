import fs from 'node:fs'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
const env = JSON.parse(execFileSync('supabase',['status','-o','json'],{encoding:'utf8'}))
assert.equal(env.API_URL,'http://127.0.0.1:54321')
assert.ok(env.SERVICE_ROLE_KEY && env.ANON_KEY)
const sessions = []
for (const name of ['client','blaze','owner']) {
  const email = name+'@bvrb3r.demo'
  const password = randomUUID()+'aA1!'
  async function auth(route,key,body) {
    const res = await fetch(env.API_URL+'/auth/v1/'+route,{method:'POST',redirect:'error',
      headers:{apikey:key,authorization:'Bearer '+key,'Content-Type':'application/json'},
      body:JSON.stringify(body)})
    assert.ok(res.ok,route+' failed '+res.status)
    return res.json()
  }
  const user = await auth('admin/users',env.SERVICE_ROLE_KEY,{email,password,email_confirm:true})
  const token = await auth('token?grant_type=password',env.ANON_KEY,{email,password})
  assert.equal(token.user.id,user.id)
  sessions.push([user.id,token.access_token,token,email])
}
execFileSync('psql',['-h','127.0.0.1','-p','54322','-U','postgres','-d','postgres','-X','-v','ON_ERROR_STOP=1','-f',process.argv[2]],{env:{PGPASSWORD:'postgres'}})
for (const [id,token] of sessions) {
  const res = await fetch(env.API_URL+'/rest/v1/profiles?select=id,role&id=eq.'+id,
    {redirect:'error',headers:{apikey:env.ANON_KEY,authorization:'Bearer '+token}})
  assert.equal(res.status,200)
  const rows = await res.json()
  assert.equal(rows.length,1)
  assert.equal(rows[0].id,id)
  assert.notEqual(rows[0].role,'platform_admin')
}
console.log('Three password sign-ins and own-profile reads passed')

// The runner starts its own app. No hosted credentials or provider keys are inherited.
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createServerClient } from '@supabase/ssr'
import { setTimeout as delay } from 'node:timers/promises'
import Stripe from 'stripe'
const signingSecret = 'whsec_'+randomUUID()
const fakeKey = 'sk_test_'+randomUUID()
const stripe = new Stripe(fakeKey)
const app = spawn(process.execPath,['node_modules/next/dist/bin/next','dev','-H','127.0.0.1','-p','39131'],{
  cwd:fileURLToPath(new URL('../../',import.meta.url)),
  env:{ISOLATED_STRIPE_REHEARSAL:'1',STRIPE_SECRET_KEY:fakeKey,STRIPE_WEBHOOK_SECRET:signingSecret,PATH:process.env.PATH,HOME:process.env.HOME,NEXT_TELEMETRY_DISABLED:'1',
    NEXT_PUBLIC_AUTH_MODE:'supabase',NEXT_PUBLIC_SUPABASE_URL:env.API_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY:env.ANON_KEY,SUPABASE_SERVICE_ROLE_KEY:env.SERVICE_ROLE_KEY},
  stdio:'ignore',detached:true
})
async function request(path,cookie) {
  return fetch('http://127.0.0.1:39131/api/'+path,{headers:{cookie},redirect:'error'})
}
try {
  let response
  for(let i=0;i<60;i++){
    try { response=await request('session/health','bvrb3r-demo-email=owner%40bvrb3r.demo'); break }
    catch { await delay(1000) }
  }
  assert.equal(response?.status,200)
  const guest=(await response.json()).health
  assert.equal(guest.mode,'supabase')
  assert.equal(guest.authenticated,false)
  assert.equal((await request('architect/console','')).status,401)
  assert.equal((await request('notifications','')).status,401)
  const event = {id:'evt_qa_'+randomUUID(),object:'event',type:'qa.no_operation',livemode:false,
    created:Math.floor(Date.now()/1000),data:{object:{id:'qa_synthetic',object:'qa_fixture'}}}
  const payload=JSON.stringify(event)
  const signature=stripe.webhooks.generateTestHeaderString({payload,secret:signingSecret})
  const submit=body=>fetch('http://127.0.0.1:39131/api/stripe/webhook',{
    method:'POST',headers:{'stripe-signature':signature,'content-type':'application/json'},body,redirect:'error'})
  assert.equal((await submit(payload+' ')).status,400,'changed payload must fail signature verification')
  for(const duplicate of [false,true]){
    const delivery=await submit(payload)
    assert.equal(delivery.status,200,'signed sandbox event')
    const result=await delivery.json()
    assert.equal(result.received,true)
    assert.equal(result.duplicate,duplicate)
    assert.equal(result.status,'ignored')
  }
  const audit=await fetch(env.API_URL+'/rest/v1/stripe_webhook_events?select=processing_status&stripe_event_id=eq.'+event.id,
    {redirect:'error',headers:{apikey:env.SERVICE_ROLE_KEY,authorization:'Bearer '+env.SERVICE_ROLE_KEY}})
  assert.equal(audit.status,200)
  assert.deepEqual(await audit.json(),[{processing_status:'ignored'}])
  console.log('Signed synthetic webhook replay produced one ignored audit row')
  const markers = sessions.map(([profile_id])=>({
    id:randomUUID(),profile_id,channel:'in_app',status:'sent',title:'QA private marker',body:'Isolated inbox test'
  }))
  const seeded = await fetch(env.API_URL+'/rest/v1/notifications',{
    method:'POST',redirect:'error',body:JSON.stringify(markers),
    headers:{apikey:env.SERVICE_ROLE_KEY,authorization:'Bearer '+env.SERVICE_ROLE_KEY,'content-type':'application/json'}
  })
  assert.equal(seeded.status,201,'seed private inbox markers')
  // The runner is disposable. Never provision memberships on a hosted project.
  const schema=['reconciliation.sql','stripe-inbox.sql','stripe-probes.sql','refund-policy.sql','refund-controls.sql','centers.sql']
    .map(file=>fs.readFileSync(new URL(file,import.meta.url),'utf8')).join('\n')
  for(const [id] of sessions) assert.match(id,/^[a-f0-9-]{36}$/)
  execFileSync('psql',['-h','127.0.0.1','-p','54322','-U','postgres','-d','postgres','-X','-v','ON_ERROR_STOP=1'],
    {env:{PGPASSWORD:'postgres'},input:schema+`
      insert into qa_finance.center_access(uid,barber_id,reviewer) values
       ('${sessions[1][0]}','3738ba51-df72-585a-b043-073a3690563e',false),
       ('${sessions[2][0]}',null,true);
      notify pgrst,'reload schema';`})
  for(const [id, ,token,email] of sessions){
    const jar = new Map()
    const client=createServerClient(env.API_URL,env.ANON_KEY,{cookies:{
      getAll:()=>Array.from(jar,([name,value])=>({name,value})),
      setAll:entries=>entries.forEach(({name,value})=>jar.set(name,value))
    }})
    const {error}=await client.auth.setSession(token)
    assert.equal(error,null)
    const cookie=Array.from(jar,([name,value])=>name+'='+value).join('; ')
    for(const mode of ['barber','architect']){
      const allowed=mode==='barber'?id===sessions[1][0]:id===sessions[2][0]
      const heading=mode==='barber'?'Barber Financial Center':'Architect Resolution Center'
      const page=await fetch('http://127.0.0.1:39131/sandbox/finance/'+mode,{headers:{cookie},redirect:'error'})
      assert.equal(page.status,200)
      const html=await page.text()
      assert.equal(html.includes('<h1>'+heading+'</h1>'),allowed,'center role '+mode)
      if(!allowed)assert.ok(html.includes('Access denied.'),'Explicit denial '+mode)
    }
    const health=(await (await request('session/health',cookie)).json()).health
    assert.equal(health.authenticated,true)
    assert.equal(health.email,email)
    const inbox=await request('notifications',cookie)
    assert.equal(inbox.status,200,'signed-in notification inbox')
    const items=(await inbox.json()).items
    for(const marker of markers){
      assert.equal(items.filter(item=>item.id===marker.id).length,marker.profile_id===id?1:0,'inbox separation')
    }
    assert.equal((await request('architect/console',cookie)).status,403)
  }
  execFileSync('psql',['-h','127.0.0.1','-p','54322','-U','postgres','-d','postgres','-X','-v','ON_ERROR_STOP=1','-f',fileURLToPath(new URL('./booking.sql',import.meta.url))],{env:{PGPASSWORD:'postgres'}})
  console.log('Finance centers rendered for two authorized sessions and denied four cross-role reads')
  console.log('Booking lifecycle and three private inbox reads and six cross-user exclusions passed')
  console.log('Next.js verified three sessions, guest denial and three Architect denials')
} finally {
  if (app.exitCode===null) process.kill(-app.pid,'SIGTERM')
}
