/* ============================================================
   SwimFest — import mock data from excel/ into Supabase
     npm run excel:check     read and check every file, save nothing
     npm run excel:import    check, then save (stops before saving if any row is wrong)
     npm run excel:undo      delete everything earlier imports added
     npm run db:status       test the connection and count rows per table
   Options:  --file <name>   only this file in excel/
   Files: excel/*.xlsx | *.xls | *.csv
     .xlsx/.xls: each sheet named after a table (users, academies, …)
     .csv:       the file name is the table, e.g. swimmers.csv
   Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env or
   backend/.env (the service key skips row-level security: keep
   it on your computer, never in the frontend or in git).
   What was imported is remembered in excel/.imported.json so
   later files can point at it (ref:KEY) and undo can remove it.
   ============================================================ */
'use strict';
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const XLSX = require('xlsx');
const { createClient } = require('@supabase/supabase-js');
const TABLES = require('./tables');

const ROOT = path.resolve(__dirname, '../..');
const DIR = path.join(ROOT, 'excel');
const STATE_FILE = path.join(DIR, '.imported.json');
const args = process.argv.slice(2);
const MODE = args.includes('--undo') ? 'undo' : args.includes('--status') ? 'status' : args.includes('--import') ? 'import' : 'check';
const ONLY = (() => { const i = args.indexOf('--file'); return i >= 0 ? args[i + 1] : null; })();

// ── Connection ───────────────────────────────────────────────
for (const f of [path.join(ROOT, '.env'), path.join(ROOT, 'backend/.env')]) {
  if (fs.existsSync(f)) try { process.loadEnvFile(f); } catch (_) { /* older Node: set the variables yourself */ }
}
const URL_ = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL_ || !KEY) {
  console.error('\nMissing Supabase settings.\n'
    + '  Add this line to backend/.env (or a .env in the project folder):\n'
    + '    SUPABASE_SERVICE_ROLE_KEY=<your service_role key>\n'
    + '  Find it in Supabase → Project Settings → API Keys: the Secret key (sb_secret_…) or, under Legacy API Keys, service_role.\n');
  process.exit(1);
}
const sb = createClient(URL_, KEY, { auth: { persistSession: false, autoRefreshToken: false } });

const ORDER = TABLES.map(t => t.table);
const DEF = Object.fromEntries(TABLES.map(t => [t.table, t]));
const loadState = () => { try { return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')); } catch (_) { return { refs: {}, rows: [] }; } };
const saveState = s => fs.writeFileSync(STATE_FILE, JSON.stringify(s, null, 2));

// ── Live table layout (columns, types, required, enums) ──────
async function liveSpec() {
  // New "sb_secret_…" keys go only in the apikey header; old service_role JWTs (eyJ…) also as the bearer token
  const headers = { apikey: KEY, Accept: 'application/openapi+json' };
  if (KEY.startsWith('eyJ')) headers.Authorization = 'Bearer ' + KEY;
  const r = await fetch(URL_ + '/rest/v1/', { headers });
  if (!r.ok) throw new Error(`Supabase said ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return (await r.json()).definitions || {};
}

// ── Reading files ────────────────────────────────────────────
function readFiles() {
  if (!fs.existsSync(DIR)) return [];
  const files = fs.readdirSync(DIR).filter(f => /\.(xlsx|xls|csv)$/i.test(f) && !f.startsWith('~$'))
    .filter(f => !ONLY || f === ONLY);
  const sheets = [];
  for (const f of files) {
    const wb = XLSX.readFile(path.join(DIR, f), { cellDates: true });
    const isCsv = /\.csv$/i.test(f);
    for (const name of wb.SheetNames) {
      const table = (isCsv ? f.replace(/\.csv$/i, '') : name).trim().toLowerCase();
      if (!DEF[table] && !isCsv) continue;                       // e.g. the "How to fill" sheet
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { defval: null, raw: true });
      // Header "title*" → "title"; skip rows with nothing in them
      const clean = rows.map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [String(k).replace(/\*\s*$/, '').trim(), v])))
        .filter(r => Object.values(r).some(v => v !== null && String(v).trim() !== ''));
      if (clean.length) sheets.push({ file: f, sheet: isCsv ? f : name, table, rows: clean });
    }
  }
  return sheets.sort((a, b) => idx(a.table) - idx(b.table));
}
const idx = t => (ORDER.indexOf(t) === -1 ? 999 : ORDER.indexOf(t));

// ── Turning cells into database values ───────────────────────
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
function parseTimeMs(v) {
  if (v === null || v === '') return null;
  if (typeof v === 'number') return v < 1000 ? Math.round(v * 1000) : Math.round(v);
  const t = String(v).trim().toUpperCase();
  if (!t || t === 'NT') return null;
  const m = /^(?:(\d{1,2}):)?(\d{1,2})(?:[.,](\d{1,3}))?$/.exec(t);
  if (!m) throw new Error(`"${v}" is not a time like 00:34.50`);
  return Number(m[1] || 0) * 60000 + Number(m[2]) * 1000 + (m[3] ? Number((m[3] + '00').slice(0, 3)) : 0);
}
function coerce(v, prop, col) {
  if (v === null || v === undefined || (typeof v === 'string' && v.trim() === '')) return null;
  if (typeof v === 'string') v = v.trim();
  const fmt = String(prop.format || ''), type = prop.type;
  if (/_ms$/.test(col)) return parseTimeMs(v);
  if (type === 'boolean') {
    const s = String(v).toLowerCase();
    if (['yes', 'y', 'true', '1'].includes(s) || v === true) return true;
    if (['no', 'n', 'false', '0'].includes(s) || v === false) return false;
    throw new Error(`"${v}" should be yes or no`);
  }
  if (type === 'integer') { const n = Number(v); if (!Number.isInteger(n)) throw new Error(`"${v}" should be a whole number`); return n; }
  if (type === 'number') { const n = Number(String(v).replace(/[₹,\s]/g, '')); if (!Number.isFinite(n)) throw new Error(`"${v}" should be a number`); return n; }
  if (type === 'array') return Array.isArray(v) ? v : String(v).split(/[;\n]/).map(s => s.trim()).filter(Boolean);
  if (fmt === 'date') {
    if (v instanceof Date) return ymd(v);
    let y, mo, d;
    let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(v);
    if (m) [, y, mo, d] = m;
    else if ((m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(v))) [, d, mo, y] = m;   // 25/12/2026 (day first)
    const dt = m && new Date(Number(y), Number(mo) - 1, Number(d));
    if (!dt || dt.getMonth() !== Number(mo) - 1 || dt.getDate() !== Number(d)) throw new Error(`"${v}" is not a real date (use YYYY-MM-DD or DD/MM/YYYY)`);
    return ymd(dt);
  }
  if (/timestamp/.test(fmt)) {
    if (v instanceof Date) return v.toISOString();
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return `${v}T23:59:59+05:30`;   // a deadline day lasts until midnight IST
    const d = new Date(v); if (isNaN(d)) throw new Error(`"${v}" is not a date/time`); return d.toISOString();
  }
  if (fmt === 'jsonb' || fmt === 'json') { try { return typeof v === 'string' ? JSON.parse(v) : v; } catch (_) { return [String(v)]; } }
  if (Array.isArray(prop.enum) && !prop.enum.includes(String(v))) {
    const hit = prop.enum.find(e => e.toLowerCase() === String(v).toLowerCase());
    if (hit) return hit;
    throw new Error(`"${v}" is not allowed; use one of: ${prop.enum.join(', ')}`);
  }
  if (v instanceof Date) return ymd(v);
  return String(v);
}
const phone = v => { const d = String(v ?? '').replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, ''); return d ? (/^[6-9]\d{9}$/.test(d) ? '+91' + d : String(v)) : null; };

// ── Check every row; nothing is saved here ───────────────────
function prepare(sheets, spec, state) {
  const problems = [], plan = [];
  const newRefs = new Set();
  sheets.forEach(s => s.rows.forEach(r => { if (r._ref) newRefs.add(String(r._ref).trim()); }));
  const isUuid = v => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

  for (const s of sheets) {
    const where = n => `${s.file}${s.sheet !== s.file ? ` › ${s.sheet}` : ''} row ${n + 2}`;
    if (!DEF[s.table] && !spec[s.table]) { problems.push(`${s.file}: there is no table called "${s.table}"`); continue; }
    if (s.table === 'users') {
      s.rows.forEach((r, i) => {
        if (!r.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(r.email).trim())) problems.push(`${where(i)}: email is missing or not an email`);
        if (!r.full_name) problems.push(`${where(i)}: full_name is required`);
        if (r.role && !['swimmer', 'organizer', 'event_manager', 'super_admin'].includes(String(r.role).trim())) problems.push(`${where(i)}: role "${r.role}" should be swimmer, organizer, event_manager or super_admin`);
        if (r.phone && !/^\+91[6-9]\d{9}$/.test(phone(r.phone) || '')) problems.push(`${where(i)}: phone "${r.phone}" is not a 10-digit Indian mobile`);
        const unknown = Object.keys(r).filter(k => !DEF.users.cols.some(([c]) => c === k));
        if (unknown.length) problems.push(`${where(i)}: unknown column(s) ${unknown.join(', ')}`);
      });
      plan.push({ ...s, records: s.rows });
      continue;
    }
    const def = spec[s.table];
    if (!def) { problems.push(`${s.file}: table "${s.table}" isn't in the database (or the service key can't see it)`); continue; }
    const props = def.properties || {};
    // Required = NOT NULL with no default (the database fills in defaulted columns itself)
    const required = (def.required || []).filter(c => !/<pk\/>/.test(props[c]?.description || '') && props[c]?.default === undefined);
    const records = [];
    s.rows.forEach((r, i) => {
      const rec = {}, ref = r._ref ? String(r._ref).trim() : null;
      for (const [col, raw] of Object.entries(r)) {
        if (col === '_ref') continue;
        const prop = props[col];
        if (!prop) { problems.push(`${where(i)}: "${s.table}" has no column "${col}"`); continue; }
        let v = raw;
        if (typeof v === 'string' && /^ref:/i.test(v.trim())) {
          const key = v.trim().slice(4).trim();
          if (!state.refs[key] && !newRefs.has(key)) { problems.push(`${where(i)}: ${col} points at ref:${key}, which no row has as its _ref`); continue; }
          rec[col] = { $ref: key }; continue;
        }
        try {
          v = coerce(v, prop, col);
          if (v !== null && /phone|mobile/.test(col)) v = phone(v);
          if (v !== null && prop.format === 'uuid' && !isUuid(v)) throw new Error(`"${v}" should be ref:KEY or an id`);
          if (v !== null) rec[col] = v;
        } catch (e) { problems.push(`${where(i)}: ${col}: ${e.message}`); }
      }
      required.filter(c => !(c in rec)).forEach(c => problems.push(`${where(i)}: ${c} is required`));
      records.push({ rec, ref, n: i });
    });
    plan.push({ ...s, records });
  }
  return { problems, plan };
}

// ── Save ─────────────────────────────────────────────────────
async function findUserId(email) {
  for (let page = 1; page < 50; page++) {
    const { data, error } = await sb.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    const u = data.users.find(x => (x.email || '').toLowerCase() === email.toLowerCase());
    if (u) return u.id;
    if (data.users.length < 1000) return null;
  }
  return null;
}

async function importUsers(sheet, state) {
  for (const r of sheet.records) {
    const email = String(r.email).trim().toLowerCase();
    const role = r.role ? String(r.role).trim() : 'swimmer';
    const ph = phone(r.phone);
    const password = r.password ? String(r.password) : crypto.randomBytes(9).toString('base64url') + 'a1!';
    let id = null, created = false;
    const { data, error } = await sb.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: r.full_name, phone: ph || '', role } });
    if (error) {
      if (!/already|registered|exists/i.test(error.message)) throw new Error(`users ${email}: ${error.message}`);
      id = await findUserId(email);
      if (!id) throw new Error(`users ${email}: exists but couldn't be found`);
      console.log(`  users: ${email} already exists, reusing it`);
    } else { id = data.user.id; created = true; }
    // The sign-up trigger made the profile; make sure it says what the sheet says
    const { error: pe } = await sb.from('profiles').upsert({ id, full_name: r.full_name, phone: ph, role }, { onConflict: 'id' });
    if (pe) console.warn(`  users ${email}: profile not updated (${pe.message})`);
    if (r._ref) state.refs[String(r._ref).trim()] = { table: 'users', id };
    if (created) state.rows.push({ table: 'users', pk: 'id', id, email, password: r.password ? undefined : password });
    saveState(state);
  }
  console.log(`  users: ${sheet.records.length} done`);
}

async function importTable(sheet, state) {
  const pk = (DEF[sheet.table] && DEF[sheet.table].pk) || 'id';
  const resolve = rec => Object.fromEntries(Object.entries(rec).map(([k, v]) => {
    if (v && typeof v === 'object' && '$ref' in v) {
      const hit = state.refs[v.$ref];
      if (!hit) throw new Error(`${sheet.table}: ref:${v.$ref} isn't imported yet (is its sheet below this one?)`);
      return [k, hit.id];
    }
    return [k, v];
  }));
  const batch = 200;
  for (let i = 0; i < sheet.records.length; i += batch) {
    const part = sheet.records.slice(i, i + batch);
    const { data, error } = await sb.from(sheet.table).insert(part.map(p => resolve(p.rec))).select(pk);
    if (error) throw new Error(`${sheet.table} (rows ${part[0].n + 2}–${part[part.length - 1].n + 2}): ${error.message}${error.details ? ' · ' + error.details : ''}`);
    data.forEach((row, j) => {
      const id = row[pk];
      state.rows.push({ table: sheet.table, pk, id });
      if (part[j].ref) state.refs[part[j].ref] = { table: sheet.table, id };
    });
    saveState(state);
  }
  console.log(`  ${sheet.table}: ${sheet.records.length} added`);
}

// ── Commands ─────────────────────────────────────────────────
async function run() {
  if (MODE === 'status') {
    console.log(`Connected to ${URL_}`);
    for (const t of ORDER.filter(t => t !== 'users').concat('profiles')) {
      const { count, error } = await sb.from(t).select('*', { count: 'exact', head: true });
      console.log(`  ${t.padEnd(14)} ${error ? 'error: ' + error.message : count}`);
    }
    const st = loadState();
    console.log(`Imported from excel/ so far: ${st.rows.length} row(s).`);
    return;
  }

  if (MODE === 'undo') {
    const st = loadState();
    if (!st.rows.length) { console.log('Nothing to undo: excel/.imported.json lists no imported rows.'); return; }
    const rows = [...st.rows].sort((a, b) => idx(b.table) - idx(a.table));
    let gone = 0;
    for (const r of rows) {
      const { error } = r.table === 'users' ? await sb.auth.admin.deleteUser(r.id) : await sb.from(r.table).delete().eq(r.pk, r.id);
      if (error && !/not.?found/i.test(error.message)) console.warn(`  ${r.table} ${r.id}: ${error.message}`); else gone++;
    }
    saveState({ refs: {}, rows: [] });
    console.log(`Removed ${gone} of ${rows.length} imported row(s).`);
    return;
  }

  const sheets = readFiles();
  if (!sheets.length) { console.log(`No data found. Put .xlsx or .csv files in ${path.relative(process.cwd(), DIR) || 'excel'}/ (see excel/README.md).`); return; }
  const spec = await liveSpec();
  const state = loadState();
  const { problems, plan } = prepare(sheets, spec, state);

  console.log('\nFound:');
  plan.forEach(p => console.log(`  ${p.table.padEnd(14)} ${String(p.records.length).padStart(5)} row(s)  from ${p.file}${p.sheet !== p.file ? ' › ' + p.sheet : ''}`));
  if (problems.length) {
    // Same problem on many rows → one line with the row numbers
    const groups = new Map();
    problems.forEach(p => {
      const m = /^(.*) row (\d+): (.*)$/.exec(p);
      const k = m ? `${m[1]}: ${m[3]}` : p;
      if (!groups.has(k)) groups.set(k, []);
      if (m) groups.get(k).push(m[2]);
    });
    console.log(`\n${problems.length} problem(s) to fix first:`);
    [...groups].slice(0, 100).forEach(([k, rows]) => console.log('  - ' + k + (rows.length ? `  (row${rows.length > 1 ? 's' : ''} ${rows.length > 8 ? rows.slice(0, 8).join(', ') + ` … ${rows.length} rows` : rows.join(', ')})` : '')));
    process.exitCode = 1;
    return;
  }
  if (MODE === 'check') {
    console.log('\nFirst row of each table, as it will be saved:');
    plan.forEach(p => {
      const r = p.records[0];
      const shown = p.table === 'users' ? { email: r.email, full_name: r.full_name, role: r.role || 'swimmer', phone: phone(r.phone) } : r.rec;
      console.log(`  ${p.table}: ${JSON.stringify(shown, (k, v) => (v && typeof v === 'object' && '$ref' in v ? `ref:${v.$ref}` : v))}`);
    });
    console.log('\nEverything looks right. Run  npm run excel:import  to save it.');
    return;
  }

  console.log('\nSaving…');
  try {
    for (const s of plan) await (s.table === 'users' ? importUsers(s, state) : importTable(s, state));
    console.log('\nDone. To remove everything imported:  npm run excel:undo');
  } catch (e) {
    console.error(`\nStopped: ${e.message}\nRows saved before this point are listed in excel/.imported.json (npm run excel:undo removes them).`);
    process.exitCode = 1;
  }
}

run().catch(e => { console.error(e.message || e); process.exitCode = 1; });
