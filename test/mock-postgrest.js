// Minimal PostgREST imitation (sqlite-backed) used only to test the Supabase driver offline.
const http=require('http'),{DatabaseSync}=require('node:sqlite');
module.exports=function start(schemaSql){
 const db=new DatabaseSync(':memory:');db.exec(schemaSql);
 const PK={settings:'k',seo:'path'};
 const srv=http.createServer((req,res)=>{let d='';req.on('data',c=>d+=c);req.on('end',()=>{
  const u=new URL(req.url,'http://x');const m=u.pathname.match(/^\/rest\/v1\/(\w+)$/);
  const out=(c,o,h={})=>{res.writeHead(c,{'Content-Type':'application/json',...h});res.end(o===undefined?'':JSON.stringify(o))};
  if(!m||!req.headers.apikey)return out(401,{message:'no apikey'});
  const t=m[1];
  try{db.prepare(`select 1 from ${t} limit 1`).get()}catch{return out(404,{code:'PGRST205',message:'Could not find the table '+t})}
  const w=[],a=[];for(const[k,v]of u.searchParams){if(['select','order','limit','on_conflict'].includes(k))continue;const x=v.match(/^(eq|gt)\.(.*)$/);if(!x)continue;w.push(`${k}${x[1]==='eq'?'=':'>'}?`);a.push(x[2])}
  const W=w.length?' where '+w.join(' and '):'';const pref=req.headers.prefer||'';
  try{
   if(req.method==='GET'){
    const sel=(u.searchParams.get('select')||'*').split(',').map(c=>{const x=c.match(/^(\w+):(\w+)$/);return x?`${x[2]} as ${x[1]}`:c}).join(',');
    let sql=`select ${sel} from ${t}${W}`;const o=u.searchParams.get('order');if(o){const[c,dir]=o.split('.');sql+=` order by ${c} ${dir}`}
    const total=db.prepare(`select count(*) n from ${t}${W}`).get(...a).n;
    const l=u.searchParams.get('limit');if(l)sql+=` limit ${+l}`;
    const rows=db.prepare(sql).all(...a);
    return out(200,rows,pref.includes('count=exact')?{'Content-Range':`0-0/${total}`}:{});}
   if(req.method==='POST'){const b=JSON.parse(d),cols=Object.keys(b);
    const pk=PK[t];let verb='insert';
    if(pref.includes('ignore-duplicates'))verb='insert or ignore';if(pref.includes('merge-duplicates'))verb='insert or replace';
    const r=db.prepare(`${verb} into ${t}(${cols})values(${cols.map(()=>'?')})`).run(...cols.map(c=>b[c]));
    return out(201,pref.includes('representation')?[{id:Number(r.lastInsertRowid),...b}]:undefined);}
   if(req.method==='PATCH'){const b=JSON.parse(d),cols=Object.keys(b);db.prepare(`update ${t} set ${cols.map(c=>c+'=?')}${W}`).run(...cols.map(c=>b[c]),...a);return out(204);}
   if(req.method==='DELETE'){db.prepare(`delete from ${t}${W}`).run(...a);return out(204);}
  }catch(e){return out(409,{code:'23505',message:String(e.message)})}
  out(405,{});});});
 return new Promise(ok=>srv.listen(0,()=>ok({url:'http://localhost:'+srv.address().port,close:()=>srv.close()})));
};
