// Database layer. Same SQL-style API (q / one / run, all async) over two drivers:
//  - Supabase (PostgREST over HTTPS, no dependencies)  -> used on Vercel / production
//  - node:sqlite file or :memory:                       -> local dev & tests (set DB_DRIVER=sqlite or DB_FILE)
const path = require('path');
const SB_URL = (process.env.SUPABASE_URL || 'https://rgpifoqwceranyqcbvpb.supabase.co').replace(/\/$/, '');
// SUPABASE_SERVICE_KEY (secret key, server only) is preferred; the publishable key is the fallback.
const SB_KEY = process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_KEY || 'sb_publishable_G2oCAfYha1V82_BIKk4pvQ_5ps9apwL';
const USE_SB = process.env.DB_DRIVER ? process.env.DB_DRIVER === 'supabase' : !process.env.DB_FILE;

const PK = { settings: 'k', seo: 'path' };
const POSITIONAL = { settings: ['k', 'v'], sessions: ['token', 'uid', 'exp'] };

function parse(sql, args) {
  sql = sql.replace(/\s+/g, ' ').trim();
  let m, i = 0;
  const next = () => args[i++];
  const conds = (w) => (w ? w.split(/ AND /i).map(c => { const x = c.trim().match(/^(\w+)\s*(=|>)\s*(\?|-?\d+|'[^']*')$/); if (!x) throw new Error('Unsupported WHERE: ' + c); return [x[1], x[2] === '=' ? 'eq' : 'gt', x[3] === '?' ? next() : x[3][0] === "'" ? x[3].slice(1, -1) : +x[3]]; }) : []);
  if ((m = sql.match(/^SELECT (.+?) FROM (\w+)(?: WHERE (.+?))?(?: ORDER BY (\w+)( DESC)?)?(?: LIMIT (\d+))?$/i))) {
    let count = null, cols = [];
    for (const c of m[1].split(',').map(s => s.trim())) {
      let x;
      if ((x = c.match(/^COUNT\(\*\)\s+(\w+)$/i))) count = x[1];
      else if (/^\d+\s+\w+$/.test(c)) cols.push('id');          // "SELECT 1 x" existence check
      else if ((x = c.match(/^(\w+)\s+(\w+)$/))) cols.push(x[2] + ':' + x[1]); // alias
      else cols.push(c);
    }
    return { op: 'select', table: m[2], select: cols.join(',') || '*', count, where: conds(m[3]), order: m[4] ? m[4] + (m[5] ? '.desc' : '.asc') : null, limit: m[6] ? +m[6] : null, literal: /^\d+\s+\w+$/.test(m[1].trim()) ? m[1].trim().split(/\s+/)[1] : null };
  }
  if ((m = sql.match(/^INSERT(?: OR (IGNORE|REPLACE))? INTO (\w+)\s*(?:\(([^)]*)\))?\s*VALUES\s*\(([^)]*)\)$/i))) {
    const table = m[2], cols = m[3] ? m[3].split(',').map(s => s.trim()) : POSITIONAL[table];
    if (!cols) throw new Error('No column list for ' + table);
    const row = {}; cols.forEach(c => { row[c] = next(); });
    return { op: 'insert', table, row, mode: m[1] ? m[1].toUpperCase() : null };
  }
  if ((m = sql.match(/^UPDATE (\w+) SET (.+?) WHERE (.+)$/i))) {
    const row = {}; m[2].split(',').forEach(s => { const x = s.trim().match(/^(\w+)=\?$/); if (!x) throw new Error('Unsupported SET'); row[x[1]] = next(); });
    return { op: 'update', table: m[1], row, where: conds(m[3]) };
  }
  if ((m = sql.match(/^DELETE FROM (\w+) WHERE (.+)$/i))) return { op: 'delete', table: m[1], where: conds(m[2]) };
  throw new Error('Unsupported SQL: ' + sql);
}

async function rest(p, method, qs, body, extra = {}) {
  const h = { apikey: SB_KEY, 'Content-Type': 'application/json', ...extra };
  if (SB_KEY.startsWith('eyJ')) h.Authorization = 'Bearer ' + SB_KEY; // legacy JWT keys only
  let r;
  try { r = await fetch(`${SB_URL}/rest/v1/${p}${qs ? '?' + qs : ''}`, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }); }
  catch (x) { const e = new Error('Cannot reach Supabase: ' + (x.cause && x.cause.code || x.message)); e.sb = true; throw e; }
  const t = await r.text(); let j; try { j = t ? JSON.parse(t) : null; } catch { j = t; }
  if (!r.ok) { const e = new Error((j && (j.message || j.hint)) || ('Supabase HTTP ' + r.status)); e.sb = true; e.status = r.status; e.code = j && j.code; throw e; }
  return { j, r };
}
const wq = (where) => where.map(([c, op, v]) => `${c}=${op}.${v === null ? 'null' : encodeURIComponent(String(v))}`);

async function sbExec(sql, args) {
  const P = parse(sql, args);
  if (P.op === 'select') {
    const qs = [`select=${P.count ? '*' : encodeURIComponent(P.select).replace(/%2C/g, ',').replace(/%3A/g, ':').replace(/%2A/g, '*')}`, ...wq(P.where)];
    if (P.order) qs.push('order=' + P.order);
    if (P.limit) qs.push('limit=' + P.limit);
    if (P.count) {
      const { r } = await rest(P.table, 'GET', qs.join('&') + '&limit=1', undefined, { Prefer: 'count=exact' });
      return [{ [P.count]: +(r.headers.get('content-range') || '*/0').split('/')[1] || 0 }];
    }
    const { j } = await rest(P.table, 'GET', qs.join('&'));
    if (P.literal) return j.map(() => ({ [P.literal]: 1 }));
    return j;
  }
  if (P.op === 'insert') {
    const qs = [], pr = ['return=representation'];
    if (P.mode) { qs.push('on_conflict=' + PK[P.table]); pr.push(P.mode === 'IGNORE' ? 'resolution=ignore-duplicates' : 'resolution=merge-duplicates'); }
    const { j } = await rest(P.table, 'POST', qs.join('&'), P.row, { Prefer: pr.join(',') });
    return { lastInsertRowid: j && j[0] && j[0].id };
  }
  if (P.op === 'update') { await rest(P.table, 'PATCH', wq(P.where).join('&'), P.row, { Prefer: 'return=minimal' }); return {}; }
  if (P.op === 'delete') { await rest(P.table, 'DELETE', wq(P.where).join('&'), undefined, { Prefer: 'return=minimal' }); return {}; }
}

let q, one, run;
if (USE_SB) {
  q = (s, ...a) => sbExec(s, a);
  one = async (s, ...a) => { const r = await sbExec(/ LIMIT /i.test(s) || /COUNT\(/i.test(s) ? s : s + ' LIMIT 1', a); return r[0]; };
  run = (s, ...a) => sbExec(s, a);
} else {
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(process.env.DB_FILE || path.join(process.env.VERCEL ? '/tmp' : __dirname, 'data.db'));
  db.exec(`PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,email TEXT UNIQUE,pass TEXT,role TEXT,active INT DEFAULT 1,last_login TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,uid INT,exp INT);
CREATE TABLE IF NOT EXISTS services(id INTEGER PRIMARY KEY,slug TEXT UNIQUE,title TEXT,description TEXT,icon TEXT,body TEXT,pos INT DEFAULT 0,published INT DEFAULT 1);
CREATE TABLE IF NOT EXISTS cases(id INTEGER PRIMARY KEY,slug TEXT UNIQUE,title TEXT,category TEXT,description TEXT,m1 TEXT,m2 TEXT,m3 TEXT,body TEXT,published INT DEFAULT 1,featured INT DEFAULT 0);
CREATE TABLE IF NOT EXISTS faqs(id INTEGER PRIMARY KEY,q TEXT,a TEXT,pos INT DEFAULT 0,published INT DEFAULT 1);
CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY,name TEXT,email TEXT,service TEXT,message TEXT,read INT DEFAULT 0,archived INT DEFAULT 0,created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS settings(k TEXT PRIMARY KEY,v TEXT);
CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY,who TEXT,action TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS seo(path TEXT PRIMARY KEY,title TEXT,description TEXT,canonical TEXT,og_title TEXT,og_desc TEXT,og_image TEXT,noindex INT DEFAULT 0);
CREATE TABLE IF NOT EXISTS media(id INTEGER PRIMARY KEY,file TEXT,alt TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP);`);
  q = async (s, ...a) => db.prepare(s).all(...a);
  one = async (s, ...a) => db.prepare(s).get(...a);
  run = async (s, ...a) => db.prepare(s).run(...a);
}
module.exports = { q, one, run, USE_SB, SB_URL };
