/* ============================================================
   SwimFest — turn a simple swimmer roster into import sheets
   npm run excel:roster

   Reads every .xlsx/.csv in excel/roster/ laid out like:
     SFI UID | TIME | NAME | GENDER | DOB | ACADEMY | CITY | STATE |
     FREESTYLE | BUTTERFLY | BACKSTROKE | BREASTSTROKE | MEDLEY
   (a YES in a stroke column = entered in that race; rows without
   a NAME, such as a totals row, are skipped)
   and writes excel/roster_import.xlsx for the normal importer:
     academies → one mock meet → swimmers → bookings → event_entries
   Then:  npm run excel:check  →  npm run excel:import
   Change the meet and race choices in MEET / RACES below.
   ============================================================ */
'use strict';
const path = require('path');
const fs = require('fs');
const XLSX = require('xlsx');

const ROOT = path.resolve(__dirname, '../..');
const IN_DIR = process.env.ROSTER_DIR || path.join(ROOT, 'excel/roster');
const OUT = path.join(ROOT, 'excel/roster_import.xlsx');

// ── The mock meet every swimmer is entered into ──────────────
const MEET = {
  _ref: 'MOCK_MEET',
  title: 'SwimFest Mock Open 2026',
  host_organization: 'SwimFest (mock data)',
  state: 'Tamil Nadu', city: 'Chennai', venue_name: 'Anna University Swimming Pool',
  pool_length: '50m', lane_count: 8,
  start_date: '2026-12-27', end_date: '2026-12-28', registration_deadline: '2026-12-20',
  reg_fee_amount: 800, relay_add_on_fee: 300, platform_fee: 50,
  max_individual_events: 5, allow_swim_up: 'no', status: 'PUBLISHED',
};
// Roster column → race entered for a YES
const RACES = {
  FREESTYLE: { event_name: '50m Freestyle', stroke: 'Freestyle', distance: 50 },
  BUTTERFLY: { event_name: '50m Butterfly', stroke: 'Butterfly', distance: 50 },
  BACKSTROKE: { event_name: '50m Backstroke', stroke: 'Backstroke', distance: 50 },
  BREASTSTROKE: { event_name: '50m Breaststroke', stroke: 'Breaststroke', distance: 50 },
  MEDLEY: { event_name: '100m Individual Medley', stroke: 'Individual Medley', distance: 100, is_im: 'yes' },
};
const DEFAULT_GENDER = 'Boy';            // used when a roster row's GENDER is empty (set to '' to require it)
const PARENT_PHONE = '+910000000000';      // clearly fake: the roster has no phone numbers
const STATES = { TN: 'Tamil Nadu', KA: 'Karnataka', KL: 'Kerala', AP: 'Andhra Pradesh', TS: 'Telangana', PY: 'Puducherry', PONDY: 'Puducherry', PONDICHERRY: 'Puducherry', MH: 'Maharashtra' };
const CITIES = { banglore: 'Bengaluru', bangalore: 'Bengaluru', pondy: 'Puducherry', pondicherry: 'Puducherry', trichy: 'Tiruchirappalli' };
const GENDERS = { boy: 'Boy', b: 'Boy', m: 'Boy', male: 'Boy', girl: 'Girl', g: 'Girl', f: 'Girl', female: 'Girl' };

// Age on 31 December of the meet's year → age group (same rule as the site)
const GROUPS = [['U-10', 8, 9], ['U-12', 10, 11], ['U-14', 12, 13], ['U-16', 14, 15]];
const meetYear = Number(MEET.start_date.slice(0, 4));

const pad = n => String(n).padStart(2, '0');
function dob(v) {
  if (v instanceof Date) return `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}`;
  const s = String(v ?? '').trim();
  let m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(s);
  if (m) return `${m[3]}-${pad(m[2])}-${pad(m[1])}`;
  m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  return m ? s : null;
}
const yes = v => /^(yes|y|1|true|x|✓)$/i.test(String(v ?? '').trim());
const clean = s => String(s ?? '').replace(/\s+/g, ' ').trim();
const key = s => clean(s).toUpperCase().replace(/[^A-Z0-9 ]/g, '');

if (!fs.existsSync(IN_DIR)) { console.log('Put the roster in excel/roster/ first.'); process.exit(1); }
const files = fs.readdirSync(IN_DIR).filter(f => /\.(xlsx|xls|csv)$/i.test(f) && !f.startsWith('~$'));
if (!files.length) { console.log('No roster files in excel/roster/.'); process.exit(1); }

const rows = [];
files.forEach(f => {
  const wb = XLSX.readFile(path.join(IN_DIR, f), { cellDates: true });
  wb.SheetNames.forEach(sn => XLSX.utils.sheet_to_json(wb.Sheets[sn], { defval: '', raw: true }).forEach((r, i) => {
    const o = {};
    Object.entries(r).forEach(([k, v]) => { o[key(k)] = v; });
    if (clean(o.NAME)) rows.push({ ...o, _where: `${f} › ${sn} row ${i + 2}` });
  }));
});

const problems = [];
const academies = new Map(), swimmers = [], bookings = [], entries = [];
rows.forEach((r, i) => {
  const name = clean(r.NAME);
  const gender = clean(r.GENDER) ? GENDERS[clean(r.GENDER).toLowerCase()] : (DEFAULT_GENDER || undefined);
  const d = dob(r.DOB);
  if (!gender) problems.push(`${r._where} (${name}): GENDER is ${clean(r.GENDER) ? `"${clean(r.GENDER)}", use Boy or Girl` : 'empty'}`);
  if (!d) problems.push(`${r._where} (${name}): DOB "${clean(r.DOB)}" isn't a date like 03-06-2013`);
  const age = d ? meetYear - Number(d.slice(0, 4)) : null;
  const group = GROUPS.find(([, lo, hi]) => age >= lo && age <= hi);
  if (d && !group) problems.push(`${r._where} (${name}): age ${age} in ${meetYear} is outside U-10 to U-16`);
  const acName = clean(r.ACADEMY);
  if (!acName) problems.push(`${r._where} (${name}): ACADEMY is empty`);
  const races = Object.keys(RACES).filter(c => yes(r[c]));
  if (!races.length) problems.push(`${r._where} (${name}): no stroke marked YES`);

  let ac = academies.get(acName.toLowerCase());
  if (!ac && acName) {
    const city = clean(r.CITY);
    ac = {
      _ref: `AC${academies.size + 1}`, academy_name: acName, city: CITIES[city.toLowerCase()] || city,
      state: STATES[clean(r.STATE).toUpperCase()] || clean(r.STATE) || 'Tamil Nadu', status: 'APPROVED_ACTIVE',
    };
    academies.set(acName.toLowerCase(), ac);
  }
  const sref = `SW${i + 1}`, bref = `BK${i + 1}`;
  const category = group ? group[0] : '';
  swimmers.push({
    _ref: sref, full_name: name, gender: gender || '', date_of_birth: d || '', category,
    sfi_serial_no: clean(r['SFI UID']), parent_phone: PARENT_PHONE, academy_id: ac ? `ref:${ac._ref}` : '', status: 'APPROVED_ACTIVE',
  });
  const fee = Number(MEET.reg_fee_amount) + Number(MEET.platform_fee);
  bookings.push({
    _ref: bref, tournament_id: `ref:${MEET._ref}`, swimmer_id: `ref:${sref}`, base_fee: MEET.reg_fee_amount, platform_fee: MEET.platform_fee,
    total_amount: fee, payment_status: 'PENDING', approval_status: 'APPROVED', booking_ref: `MOCK-${String(i + 1).padStart(4, '0')}`,
  });
  races.forEach(c => entries.push({
    booking_id: `ref:${bref}`, swimmer_id: `ref:${sref}`, tournament_id: `ref:${MEET._ref}`,
    ...RACES[c], category, gender: gender || '', seed_time_ms: 'NT',
  }));
});

if (problems.length) {
  console.log(`\n${rows.length} swimmer(s) read. ${problems.length} problem(s) to fix in the roster first:`);
  problems.slice(0, 80).forEach(p => console.log('  - ' + p));
  if (problems.length > 80) console.log(`  … and ${problems.length - 80} more`);
  process.exit(1);
}

const wb = XLSX.utils.book_new();
const sheet = (name, list) => XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(list), name);
sheet('academies', [...academies.values()]);
sheet('tournaments', [{ ...MEET, events_offered: [...new Set(Object.values(RACES).map(r => r.event_name))].join('; ') }]);
sheet('swimmers', swimmers.map(s => Object.fromEntries(Object.entries(s).filter(([, v]) => v !== ''))));
sheet('bookings', bookings);
sheet('event_entries', entries);
XLSX.writeFile(wb, OUT);

const byGroup = swimmers.reduce((a, s) => ((a[s.category] = (a[s.category] || 0) + 1), a), {});
console.log(`\nWrote ${path.relative(ROOT, OUT)}:`);
console.log(`  ${academies.size} academies, 1 meet (${MEET.title}, ${MEET.start_date}), ${swimmers.length} swimmers, ${bookings.length} registrations, ${entries.length} race entries`);
console.log(`  Age groups: ${Object.entries(byGroup).map(([g, n]) => `${g} ${n}`).join(', ')}`);
console.log('Next:  npm run excel:check   then   npm run excel:import');
