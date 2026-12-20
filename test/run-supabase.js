// Runs test.js against a mock Supabase (PostgREST) to verify the Supabase driver. Usage: node test/run-supabase.js
const fs=require('fs'),path=require('path'),{spawn}=require('child_process');
const ddl=fs.readFileSync(path.join(__dirname,'..','db.js'),'utf8').match(/db\.exec\(`PRAGMA journal_mode=WAL;([\s\S]*?)`\);/)[1];
require('./mock-postgrest')(ddl).then(m=>{
 const c=spawn(process.execPath,[path.join(__dirname,'..','test.js')],{env:{...process.env,TEST_SUPABASE:'1',DB_DRIVER:'supabase',SUPABASE_URL:m.url,SUPABASE_KEY:'sb_publishable_test'}});
 let o='';c.stdout.on('data',d=>o+=d);c.stderr.on('data',d=>o+=d);
 c.on('close',code=>{process.stdout.write(o.split('\n').filter(l=>!/^PASS|Experimental|trace-warnings/.test(l)).join('\n'));m.close();process.exit(code)});});
