import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { stagingSQL } from './staging.mjs'

const temp = fs.mkdtempSync(path.join(os.tmpdir(),'bvrb3r-qa-'))
const out = path.join(temp,'supabase')
fs.mkdirSync(path.join(out,'migrations'),{recursive:true})
const config = fs.readFileSync('supabase/config.toml','utf8')
  .replace('bvrb3r-platform','bvrb3r-isolated-qa')
  .replace('[db.seed]\nenabled = true','[db.seed]\nenabled = false')
if (!config.includes('[db.seed]\nenabled = false')) throw Error('Unexpected seed configuration')
fs.writeFileSync(path.join(out,'config.toml'),config)
for (const name of fs.readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql'))) {
  const sql = stagingSQL(name,fs.readFileSync('supabase/migrations/'+name,'utf8'))
  fs.writeFileSync(path.join(out,'migrations',name),sql)
}
fs.copyFileSync('qa/isolated/architect.sql',path.join(out,'migrations','20261221000000_qa_architect.sql'))
console.log(temp)
