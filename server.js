const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const {q,one,run,USE_SB}=require('./db');
const PORT=process.env.PORT||3000, PUB=path.join(__dirname,'public');
// uploads: Vercel's filesystem is read-only except /tmp (ephemeral)
const WR=process.env.VERCEL?'/tmp':__dirname, UPL=process.env.UPLOAD_DIR||path.join(WR,'uploads');
const hash=p=>{const s=crypto.randomBytes(16).toString('hex');return s+':'+crypto.scryptSync(p,s,64).toString('hex')};
const verify=(p,h)=>{const[s,x]=h.split(':');const y=crypto.scryptSync(p,s,64);return crypto.timingSafeEqual(y,Buffer.from(x,'hex'))};
// ---- seed (runs once per cold start; tables must already exist, see supabase/schema.sql)
async function init(){
if(!(await one('SELECT 1 x FROM users'))){
 const pw=process.env.ADMIN_PASSWORD||crypto.randomBytes(9).toString('base64url');
 const em=process.env.ADMIN_EMAIL||'admin@rashed.local';
 (await run('INSERT INTO users(email,pass,role) VALUES(?,?,?)',em,hash(pw),'superadmin'));
 console.log(`\n== First admin created ==\nEmail: ${em}\nPassword: ${pw}\n(change it after login)\n`);
}
if(!(await one('SELECT 1 x FROM services'))){
 await [['seo','SEO','search','Rank higher on Google with proven SEO strategies.'],['local-seo','Local SEO','map-pin','Get more local customers in your area.'],['technical-seo','Technical SEO','settings','Optimize your website for better performance.'],['google-business-profile','Google Business Profile','google','Enhance your GMB presence and attract local clients.'],['graphics-design','Graphics Design','pen','Get eye-catching designs that stand out.'],['facebook-ads','Facebook Ads','megaphone','Run high-ROI ad campaigns on Facebook & Meta.'],['automation','Automation','bot','Automate repetitive tasks and save time.']]
 .reduce((p,s,i)=>p.then(()=>run('INSERT INTO services(slug,title,icon,description,body,pos) VALUES(?,?,?,?,?,?)',s[0],s[1],s[2],s[3],s[3]+' Contact me to discuss a plan tailored to your business.',i)),Promise.resolve());
 await [['seo-success-ecommerce','SEO Success for E-Commerce Store','SEO','Ranked on Google top 3 and increased organic traffic by 320%.','320%|Traffic Growth','+12K|Visitors','6 Months|Time'],
  ['social-media-growth','Social Media Growth for Brand','Social Media','Grew Instagram followers by 280% in just 4 months.','280%|Followers','+45K|Engagement','4 Months|Time'],
  ['website-redesign','Website Redesign for Business','Website Design','Boosted conversions by 250% with a modern website.','250%|Conversions','+30K|Users','3 Months|Time'],
  ['google-ads-local','Google Ads Campaign for Local Business','Business Growth','Generated 5x more leads with targeted ads.','5x|More Leads','+8K|Clicks','2 Months|Time'],
  ['business-growth-strategy','Business Growth Strategy','Business Growth','Increased sales by 180% using digital marketing strategy.','180%|Sales Growth','+25K|Customers','5 Months|Time'],
  ['facebook-ads-store','Facebook Ads for Online Store','Social Media','Drove 300% more sales through Facebook Ads.','300%|Sales Growth','+20K|Reach','3 Months|Time']]
 .reduce((p,c,i)=>p.then(()=>run('INSERT INTO cases(slug,title,category,description,m1,m2,m3,body,featured) VALUES(?,?,?,?,?,?,?,?,?)',...c,c[3],i<3?1:0)),Promise.resolve());
 await [['What services do you offer?','SEO, Local SEO, Technical SEO, Google Business Profile, Graphics Design, Facebook Ads and Automation.'],['How can I get started?','Send a message through the contact form and I will reply with a plan.'],['Do you provide SEO reports?','Yes, clear reports are part of every SEO engagement.']]
 .reduce((p,f,i)=>p.then(()=>run('INSERT INTO faqs(q,a,pos) VALUES(?,?,?)',f[0],f[1],i)),Promise.resolve());
 await Object.entries({brand:'RASHED',tagline:'Digital Growth Expert',heroTitle:'Grow Your Visibility. Turn Clicks Into Customers.',heroText:'Expert SEO, stunning graphics, smart automation and result-driven Facebook Ads — all in one place.',email:'hello@rashed.com',whatsapp:'',location:'Dhaka, Bangladesh',facebook:'',footer:'Rashed. All rights reserved.',primary:'#0f9d6b',navy:'#0b1f4d',maintenance:'0'}).reduce((p,[k,v])=>p.then(()=>run('INSERT INTO settings VALUES(?,?)',k,v)),Promise.resolve());
}
const DEF={stat1v:'100%',stat1l:'Client Satisfaction',stat2v:'500+',stat2l:'Projects Completed',stat3v:'300+',stat3l:'Happy Clients',stat4v:'5.0',stat4l:'Average Rating',heroBtn1:'Get Free SEO Audit',heroBtn2:'Explore Services',heroImage:'',heroAlt:'Growth chart on a laptop',aboutImage:'',aboutAlt:'Portrait of Rashed',aboutText:'A passionate Digital Marketer and SEO Expert, helping businesses grow online through smart strategies, data-driven marketing and creative solutions.',siteUrl:'',gsc:'',robots:'',redirects:'',ogImage:'',exp1v:'5+',exp1l:'Years Experience',exp2v:'500+',exp2l:'Projects Completed',exp3v:'98%',exp3l:'Client Satisfaction',x:'',youtube:'',linkedin:'',instagram:''};
for(const[k,v]of Object.entries(DEF))await run('INSERT OR IGNORE INTO settings VALUES(?,?)',k,v);
}
let READY;const ready=()=>READY||(READY=init().catch(e=>{READY=null;throw e}));
// ---- helpers
const RL=new Map();const limited=(k,max,ms)=>{const n=Date.now(),a=(RL.get(k)||[]).filter(t=>n-t<ms);a.push(n);RL.set(k,a);return a.length>max};
const ROLE={viewer:0,editor:1,admin:2,superadmin:3};
const send=(r,c,o,h={})=>{r.writeHead(c,{'Content-Type':'application/json','Cache-Control':'no-store',...h});r.end(JSON.stringify(o))};
const body=(req,max=1e5)=>new Promise((ok,no)=>{let d='';req.on('data',c=>{d+=c;if(d.length>max){no(0);req.destroy()}});req.on('end',()=>{try{ok(d?JSON.parse(d):{})}catch{ok({})}})});
const cookie=req=>Object.fromEntries((req.headers.cookie||'').split(';').map(s=>s.trim().split('=')).filter(a=>a[0]));
const authUser=async req=>{const t=cookie(req).sid;if(!t)return null;const s=(await one('SELECT * FROM sessions WHERE token=? AND exp>?',t,Date.now()));if(!s)return null;const u=(await one('SELECT id,email,role,active FROM users WHERE id=?',s.uid));return u&&u.active?u:null};
const log=async(u,a)=>(await run('INSERT INTO audit(who,action) VALUES(?,?)',u?u.email:'-',a));
const str=(v,n=2000)=>String(v??'').trim().slice(0,n);
const slugify=s=>str(s,80).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'item';
const T={services:{f:['title','description','icon','body','pos','published'],slug:1,order:'pos'},cases:{f:['title','category','description','m1','m2','m3','body','published','featured'],slug:1,order:'id'},faqs:{f:['q','a','pos','published'],order:'pos'}};
const settings=async()=>Object.fromEntries((await q('SELECT * FROM settings')).map(r=>[r.k,r.v]));

const zlib=require('zlib'),UPLX=1;
const A=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const BASE=[['/','Home'],['/services','Services'],['/case-studies','Case Studies'],['/about','About'],['/contact','Contact']];
const pagesList=async()=>[...BASE,...(await q('SELECT slug,title FROM services WHERE published=1 ORDER BY pos')).map(s=>['/services/'+s.slug,'Service: '+s.title]),...(await q('SELECT slug,title FROM cases WHERE published=1')).map(s=>['/case-studies/'+s.slug,'Case: '+s.title])];
const DEFSEO={'/':['RASHED – Digital Growth Expert | SEO, Facebook Ads & Automation','Expert SEO, local SEO, Facebook Ads, graphics design and automation to grow your business online.'],'/services':['Digital Marketing Services | RASHED','SEO, Local SEO, Technical SEO, Google Business Profile, Graphics Design, Facebook Ads and Automation.'],'/case-studies':['Case Studies – Real Results | RASHED','Real projects, proven strategies and measurable results.'],'/about':['About Rashed – Digital Marketer & SEO Expert','Meet Rashed, a digital marketer and SEO expert helping businesses grow online.'],'/contact':['Contact Rashed | Free Consultation','Send a message to discuss your project and get a free consultation.']};
const TPL=fs.readFileSync(path.join(__dirname,'views','template.html'),'utf8');
function sendBuf(req,res,buf,type,cc,code=200){const h={'Content-Type':type,'Cache-Control':cc,Vary:'Accept-Encoding'};
 if(code===200){const et='"'+crypto.createHash('md5').update(buf).digest('hex').slice(0,16)+'"';if(req.headers['if-none-match']===et){res.writeHead(304,{ETag:et});return res.end()}h.ETag=et}
 if(/text|javascript|xml|json|svg/.test(type)&&/\bgzip\b/.test(req.headers['accept-encoding']||'')){buf=zlib.gzipSync(buf);h['Content-Encoding']='gzip'}
 res.writeHead(code,h);res.end(buf)}
async function pageHtml(P,S,base){
 let t,d,m,x;const known=P==='/gogorashed'||(await pagesList()).some(p=>p[0]===P);
 if(DEFSEO[P])[t,d]=DEFSEO[P];
 else if(m=P.match(/^\/services\/([\w-]+)$/)){x=(await one('SELECT title,description FROM services WHERE slug=? AND published=1',m[1]));if(x)[t,d]=[x.title+' | '+S.brand,x.description]}
 else if(m=P.match(/^\/case-studies\/([\w-]+)$/)){x=(await one('SELECT title,description FROM cases WHERE slug=? AND published=1',m[1]));if(x)[t,d]=[x.title+' – Case Study | '+S.brand,x.description]}
 if(P==='/gogorashed')t='Admin – '+S.brand;
 const o=(await one('SELECT * FROM seo WHERE path=?',P))||{};t=o.title||t||'Page not found | '+S.brand;d=o.description||d||'';
 const can=o.canonical||base+(P==='/'?'/':P),img=o.og_image||S.ogImage||S.heroImage,abs=img&&(img[0]==='/'?base+img:img);
 let h=`<title>${A(t)}</title>`+(d?`<meta name="description" content="${A(d)}">`:'')+`<link rel="canonical" href="${A(can)}">`;
 if(o.noindex||!known||P==='/gogorashed')h+='<meta name="robots" content="noindex,nofollow">';
 h+=`<meta property="og:type" content="website"><meta property="og:site_name" content="${A(S.brand)}"><meta property="og:title" content="${A(o.og_title||t)}"><meta property="og:description" content="${A(o.og_desc||d)}"><meta property="og:url" content="${A(can)}">${abs?`<meta property="og:image" content="${A(abs)}">`:''}<meta name="twitter:card" content="${abs?'summary_large_image':'summary'}">`;
 const g=(S.gsc.match(/content=["']([\w-]+)["']/)||S.gsc.trim().match(/^([\w-]+)$/)||[])[1];if(g)h+=`<meta name="google-site-verification" content="${g}">`;
 const ld=[];if(P==='/')ld.push({'@context':'https://schema.org','@type':'ProfessionalService',name:S.brand,description:d,url:base+'/',email:S.email,areaServed:S.location,sameAs:S.facebook?[S.facebook]:undefined});
 if(x&&P.startsWith('/services/'))ld.push({'@context':'https://schema.org','@type':'Service',name:x.title,description:x.description,provider:{'@type':'Organization',name:S.brand,url:base+'/'}});
 if(P!=='/'&&known&&P!=='/gogorashed')ld.push({'@context':'https://schema.org','@type':'BreadcrumbList',itemListElement:[{'@type':'ListItem',position:1,name:'Home',item:base+'/'},{'@type':'ListItem',position:2,name:t,item:can}]});
 for(const l of ld)h+=`<script type="application/ld+json">${JSON.stringify(l).replace(/</g,'\\u003c')}</script>`;
 const ns=P==='/gogorashed'?'':`<noscript><h1>${A(t)}</h1><p>${A(d)}</p><nav>${BASE.map(b=>`<a href="${b[0]}">${b[1]}</a>`).join(' ')}</nav></noscript>`;
 return{code:known?200:404,html:TPL.replace('<!--HEAD-->',h).replace('</body>',ns+'</body>')}}
// ---- api
async function api(req,res,url){
 const m=req.method,p=url.pathname,u=(await authUser(req));
 if(m!=='GET'&&req.headers['x-requested-with']!=='fetch')return send(res,403,{error:'Bad request'});
 const need=(lvl)=>{if(!u){send(res,401,{error:'Login required'});return false}if(ROLE[u.role]<ROLE[lvl]){send(res,403,{error:'Forbidden'});return false}return true};
 if(p==='/api/public'&&m==='GET')return send(res,200,{settings:(await settings()),seo:Object.fromEntries((await q('SELECT * FROM seo')).map(r=>[r.path,r])),services:(await q('SELECT slug,title,description,icon,body FROM services WHERE published=1 ORDER BY pos')),cases:(await q('SELECT slug,title,category,description,m1,m2,m3,body,featured FROM cases WHERE published=1 ORDER BY id')),faqs:(await q('SELECT q,a FROM faqs WHERE published=1 ORDER BY pos'))});
 if(p==='/api/contact'&&m==='POST'){
  if(limited('c'+req.socket.remoteAddress,5,6e4))return send(res,429,{error:'Too many requests. Try again later.'});
  const b=await body(req),name=str(b.name,100),email=str(b.email,150),msg=str(b.message,3000);
  if(!name||!msg||!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))return send(res,400,{error:'Name, valid email and message are required.'});
  (await run('INSERT INTO messages(name,email,service,message) VALUES(?,?,?,?)',name,email,str(b.service,100),msg));
  return send(res,200,{ok:true});}
 if(p==='/api/login'&&m==='POST'){
  if(limited('l'+req.socket.remoteAddress,8,9e5))return send(res,429,{error:'Too many attempts. Try later.'});
  const b=await body(req),r=(await one('SELECT * FROM users WHERE email=?',str(b.email,150).toLowerCase()));
  if(!r||!r.active||!verify(str(b.password,200),r.pass)){(await log(null,'failed login '+str(b.email,80)));return send(res,401,{error:'Invalid email or password'});}
  const t=crypto.randomBytes(32).toString('hex');(await run('INSERT INTO sessions VALUES(?,?,?)',t,r.id,Date.now()+864e5*7));(await run('UPDATE users SET last_login=? WHERE id=?',new Date().toISOString(),r.id));(await log(r,'login'));
  return send(res,200,{email:r.email,role:r.role},{'Set-Cookie':`sid=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800`+(process.env.NODE_ENV==='production'?'; Secure':'')});}
 if(p==='/api/logout'&&m==='POST'){(await run('DELETE FROM sessions WHERE token=?',cookie(req).sid||''));return send(res,200,{ok:true},{'Set-Cookie':'sid=; Max-Age=0; Path=/'});}
 if(p==='/api/me')return u?send(res,200,u):send(res,401,{error:'Login required'});
 if(p==='/api/admin/stats'&&m==='GET'){if(!need('viewer'))return;const c=async t=>(await one(`SELECT COUNT(*) n FROM ${t}`)).n;return send(res,200,{users:await c('users'),services:await c('services'),cases:await c('cases'),faqs:await c('faqs'),messages:await c('messages'),unread:(await one('SELECT COUNT(*) n FROM messages WHERE read=0')).n,activity:(await q('SELECT who,action,created FROM audit ORDER BY id DESC LIMIT 10'))});}
 let mt=p.match(/^\/api\/admin\/(services|cases|faqs)(?:\/(\d+))?$/);
 if(mt){const t=mt[1],id=mt[2],C=T[t];
  if(m==='GET'){if(!need('viewer'))return;return send(res,200,(await q(`SELECT * FROM ${t} ORDER BY ${C.order}`)));}
  if(!need('editor'))return;
  if(m==='DELETE'&&id){(await run(`DELETE FROM ${t} WHERE id=?`,id));(await log(u,`delete ${t} ${id}`));return send(res,200,{ok:true});}
  const b=await body(req),v=C.f.map(f=>['pos','published','featured'].includes(f)?(+b[f]||0):str(b[f],f==='body'?10000:500));
  try{
   if(m==='POST'&&!id){const cols=C.f.slice(),vals=v.slice();if(C.slug){cols.push('slug');vals.push(slugify(b.title)+'-'+crypto.randomBytes(2).toString('hex'))}
    if(!str(b.title||b.q))return send(res,400,{error:'Title/question required'});
    const r=(await run(`INSERT INTO ${t}(${cols})VALUES(${cols.map(()=>'?')})`,...vals));(await log(u,`create ${t}`));return send(res,200,{id:Number(r.lastInsertRowid)});}
   if(m==='PUT'&&id){(await run(`UPDATE ${t} SET ${C.f.map(f=>f+'=?')} WHERE id=?`,...v,id));(await log(u,`update ${t} ${id}`));return send(res,200,{ok:true});}
  }catch(e){return send(res,400,{error:'Save failed'})}}
 if(p==='/api/admin/messages'&&m==='GET'){if(!need('admin'))return;return send(res,200,(await q('SELECT * FROM messages ORDER BY id DESC')));}
 mt=p.match(/^\/api\/admin\/messages\/(\d+)$/);
 if(mt){if(!need('admin'))return;if(m==='DELETE'){(await run('DELETE FROM messages WHERE id=?',mt[1]));(await log(u,'delete message'));return send(res,200,{ok:true})}
  const b=await body(req);(await run('UPDATE messages SET read=?,archived=? WHERE id=?',+b.read||0,+b.archived||0,mt[1]));return send(res,200,{ok:true});}
 if(p==='/api/admin/settings'&&m==='PUT'){if(!need('editor'))return;const b=await body(req);for(const k of Object.keys((await settings())))if(k in b)(await run('UPDATE settings SET v=? WHERE k=?',str(b[k],500),k));(await log(u,'update settings'));return send(res,200,{ok:true});}
 if(p==='/api/admin/users'){if(!need('superadmin'))return;
  if(m==='GET')return send(res,200,(await q('SELECT id,email,role,active,last_login,created FROM users')));
  const b=await body(req);
  if(m==='POST'){const e=str(b.email,150).toLowerCase(),pw=str(b.password,200);if(!/^[^@\s]+@[^@\s]+$/.test(e)||pw.length<8||!(b.role in ROLE))return send(res,400,{error:'Valid email, role and password (8+ chars) required'});
   try{(await run('INSERT INTO users(email,pass,role) VALUES(?,?,?)',e,hash(pw),b.role))}catch{return send(res,400,{error:'Email exists'})}(await log(u,'create user '+e));return send(res,200,{ok:true});}
  if(m==='PUT'){const id=+b.id;if(id===u.id)return send(res,400,{error:'You cannot change your own role/status'});if(!(b.role in ROLE))return send(res,400,{error:'Bad role'});(await run('UPDATE users SET role=?,active=? WHERE id=?',b.role,+b.active?1:0,id));if(!+b.active)(await run('DELETE FROM sessions WHERE uid=?',id));(await log(u,'update user '+id));return send(res,200,{ok:true});}
  if(m==='DELETE'){const id=+url.searchParams.get('id');if(id===u.id)return send(res,400,{error:'Cannot delete yourself'});(await run('DELETE FROM users WHERE id=?',id));(await run('DELETE FROM sessions WHERE uid=?',id));(await log(u,'delete user '+id));return send(res,200,{ok:true});}}

 if(p==='/api/admin/seo'){if(m==='GET'){if(!need('viewer'))return;return send(res,200,await Promise.all((await pagesList()).map(async([pp,l])=>({label:l,...((await one('SELECT * FROM seo WHERE path=?',pp))||{}),path:pp}))));}
  if(m==='PUT'){if(!need('editor'))return;const b=await body(req);if(!(await pagesList()).some(x=>x[0]===b.path))return send(res,400,{error:'Unknown page'});
   (await run('INSERT OR REPLACE INTO seo(path,title,description,canonical,og_title,og_desc,og_image,noindex) VALUES(?,?,?,?,?,?,?,?)',b.path,str(b.title,200),str(b.description,400),str(b.canonical,300),str(b.og_title,200),str(b.og_desc,400),str(b.og_image,300),+b.noindex?1:0));(await log(u,'seo '+b.path));return send(res,200,{ok:true});}}
 if(p==='/api/admin/media'){if(m==='GET'){if(!need('viewer'))return;return send(res,200,(await q('SELECT * FROM media ORDER BY id DESC')));}
  if(m==='POST'){if(!need('editor'))return;const b=await body(req,4e6),buf=Buffer.from(String(b.data||''),'base64');
   const ext=buf.length<12?null:buf[0]===0x89&&buf[1]===0x50?'png':buf[0]===0xff&&buf[1]===0xd8?'jpg':buf.slice(0,4).toString()==='RIFF'&&buf.slice(8,12).toString()==='WEBP'?'webp':null;
   if(!ext||buf.length>2.5e6)return send(res,400,{error:'JPG, PNG or WebP up to 2.5 MB only'});
   const f=crypto.randomBytes(8).toString('hex')+'.'+ext;fs.mkdirSync(UPL,{recursive:true});fs.writeFileSync(path.join(UPL,f),buf);(await run('INSERT INTO media(file,alt) VALUES(?,?)',f,str(b.alt,200)));(await log(u,'upload '+f));return send(res,200,{file:f});}}
 mt=p.match(/^\/api\/admin\/media\/(\d+)$/);
 if(mt){if(!need('editor'))return;if(m==='DELETE'){const r=(await one('SELECT file FROM media WHERE id=?',mt[1]));if(r){fs.rmSync(path.join(UPL,r.file),{force:true});(await run('DELETE FROM media WHERE id=?',mt[1]))}return send(res,200,{ok:true})}
  const b=await body(req);(await run('UPDATE media SET alt=? WHERE id=?',str(b.alt,200),mt[1]));return send(res,200,{ok:true});}
 if(p==='/api/admin/audit'&&m==='GET'){if(!need('superadmin'))return;return send(res,200,(await q('SELECT * FROM audit ORDER BY id DESC LIMIT 200')));}
 send(res,404,{error:'Not found'});
}
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon'};
// Turns a database failure into a readable JSON error (no secrets) so setup problems are easy to see
const dbErr=e=>{if(!e||!e.sb)return{error:'Server error'};const m=String(e.message||''),c=e.code||'';
 let hint='Check the Supabase URL/key and that supabase/schema.sql was run.';
 if(c==='PGRST205'||c==='42P01'||/Could not find the table|does not exist/i.test(m))hint='Tables not found. Run the whole supabase/schema.sql in Supabase -> SQL Editor.';
 else if(c==='42501'||/permission denied|row-level security/i.test(m))hint='Permission denied. Re-run the whole supabase/schema.sql (it contains the GRANT and policy lines).';
 else if(e.status===401||e.status===403||/api key/i.test(m))hint='Supabase rejected the key. Check SUPABASE_URL / SUPABASE_KEY (or SUPABASE_SERVICE_KEY) on Vercel.';
 return{error:'Database error',code:c,detail:m.slice(0,200),hint}};
const server=http.createServer(async(req,res)=>{
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Frame-Options','DENY');res.setHeader('Referrer-Policy','same-origin');res.setHeader('Permissions-Policy','camera=(),microphone=(),geolocation=()');if(process.env.NODE_ENV==='production')res.setHeader('Strict-Transport-Security','max-age=31536000; includeSubDomains');
 res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'");
 const url=new URL(req.url,'http://x');
 try{
  const P=url.pathname.replace(/(.)\/$/,'$1');
  if(P==='/api/health'){try{await ready();await one('SELECT 1 x FROM settings');return send(res,200,{ok:true,driver:USE_SB?'supabase':'sqlite'})}catch(e){return send(res,503,dbErr(e))}}
  await ready();
  if(P.startsWith('/api/'))return await api(req,res,url);
  const S=(await settings()),base=(S.siteUrl||'').replace(/\/$/,'')||'http://'+req.headers.host;
  for(const l of S.redirects.split('\n')){const[a,b,c]=l.trim().split(/\s+/);if(a&&b&&a===P&&/^(\/|https?:\/\/)/.test(b)){res.writeHead(+c===302?302:301,{Location:b});return res.end()}}
  if(P==='/robots.txt')return sendBuf(req,res,Buffer.from((S.robots.trim()||'User-agent: *\nAllow: /\nDisallow: /gogorashed\nDisallow: /api/')+'\nSitemap: '+base+'/sitemap.xml\n'),'text/plain; charset=utf-8','public, max-age=300');
  if(P==='/sitemap.xml'){const noidx=new Set((await q('SELECT path FROM seo WHERE noindex=?',1)).map(r=>r.path));const pg=(await pagesList()).filter(([x])=>!noidx.has(x));return sendBuf(req,res,Buffer.from('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+pg.map(([x])=>`<url><loc>${A(base+(x==='/'?'/':x))}</loc></url>`).join('')+'</urlset>'),'application/xml; charset=utf-8','public, max-age=300');}
  if(P.startsWith('/uploads/')){const f=path.join(UPL,path.basename(P));if(!fs.existsSync(f))return send(res,404,{error:'Not found'});return sendBuf(req,res,fs.readFileSync(f),MIME[path.extname(f)]||'application/octet-stream','public, max-age=31536000, immutable');}
  const f=path.join(PUB,path.normalize(P).replace(/^(\.\.[\/\\])+/,''));
  if(P!=='/'&&P!=='/index.html'&&f.startsWith(PUB)&&fs.existsSync(f)&&fs.statSync(f).isFile())return sendBuf(req,res,fs.readFileSync(f),MIME[path.extname(f)]||'application/octet-stream','public, max-age=3600');
  const pg=(await pageHtml(P,S,base));return sendBuf(req,res,Buffer.from(pg.html),'text/html; charset=utf-8','no-cache',pg.code);
 }catch(e){console.error(e);if(!res.headersSent)send(res,e&&e.sb?503:500,dbErr(e))}
});
if(require.main===module)server.listen(PORT,()=>console.log('RASHED site: http://localhost:'+PORT));
module.exports=server;
