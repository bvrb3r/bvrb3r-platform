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
  sessions.push([user.id,token.access_token])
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
