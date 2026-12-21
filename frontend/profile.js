/* ============================================================
   SwimFest — My profile   profile.js
   One page per swimmer on the parent's account:
     Overview  · stats, to-do list, coming-up meets, next race
     My meets  · every entry, its approval and payment
     Best times· fastest official time per race + recent races
     Details   · swimmer and parent details (edit pop-up)
   Laptops show the tabs as a side menu, phones as pill tabs.
   ============================================================ */
'use strict';

const $ = id => document.getElementById(id);
const escHtml = SF.esc;

// ── Age group: the swimmer's age on 31 December of the meet year ──
const MEET_YEAR = new Date().getFullYear();
const PF_CATEGORIES = [
  { label:'U-10', minAge:8,  maxAge:9  },
  { label:'U-12', minAge:10, maxAge:11 },
  { label:'U-14', minAge:12, maxAge:13 },
  { label:'U-16', minAge:14, maxAge:15 },
];
function pfDeriveCategory(dob) {
  if (!dob) return null;
  const age = MEET_YEAR - new Date(dob).getFullYear();
  const c = PF_CATEGORIES.find(x => age >= x.minAge && age <= x.maxAge);
  return c ? { label:c.label, age } : null;
}
let editGender = 'Boy';

// ── State ─────────────────────────────────────────────────────
const PICK_KEY = 'swimfest_pf_swimmer';
let SESSION = null;
let PARENT = { name:'', phone:'', email:'' };
let SWIMMERS = [];          // every swimmer row this account owns
let CUR = null;             // the swimmer on screen (row) or null
let REGISTRATIONS = [];     // every booking made by this account
let ENTRIES = [];           // the current swimmer's races (+ heat and result)
let LOAD_ERROR = '';

// Shape the edit pop-up and the details list read from
const PROFILE = {
  name:'', gender:'', dob:'', category:'', academy:'', academyCity:'', schoolName:'',
  nationality:'Indian', bloodGroup:'', serialNo:'', parentName:'', parentPhone:'', parentEmail:'',
  idLocked:false, hasSwimmer:false,
};

function initials(name){
  const t = (name||'?').trim();
  if (!t) return '?';
  return t.split(/\s+/).slice(0,2).map(w=>w[0]).join('').toUpperCase();
}
const firstName = n => String(n || '').trim().split(/\s+/)[0] || 'your swimmer';

// ── Dates ─────────────────────────────────────────────────────
function parseDay(d) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || ''));
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
}
function todayStart() { const t = new Date(); t.setHours(0,0,0,0); return t; }
function fmtDay(d) {
  const x = parseDay(d);
  return x ? x.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '';
}
function daysUntil(d) {
  const x = parseDay(d); if (!x) return null;
  return Math.round((x - todayStart()) / 86400000);
}
function inDays(n) {
  if (n == null) return '';
  if (n <= 0) return 'today';
  if (n === 1) return 'tomorrow';
  return `in ${n} days`;
}
function dateTile(d) {
  const x = parseDay(d);
  if (!x) return '<div class="pr-date is-tbc" aria-hidden="true"><b>TBC</b></div>';
  const wd = x.toLocaleDateString('en-IN', { weekday: 'short' }).toUpperCase();
  const mo = x.toLocaleDateString('en-IN', { month: 'short' }).toUpperCase();
  return `<div class="pr-date" aria-hidden="true"><small>${wd}</small><b>${x.getDate()}</b><i>${mo}</i></div>`;
}

// ── Times ─────────────────────────────────────────────────────
function clock(ms) {
  if (ms == null || !(ms > 0)) return '';
  const cs = Math.round(ms / 10), m = Math.floor(cs / 6000), s = Math.floor(cs / 100) % 60, h = cs % 100;
  return `${m}:${String(s).padStart(2,'0')}.${String(h).padStart(2,'0')}`;
}
const ord = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({1:'st',2:'nd',3:'rd'}[n % 10] || 'th'));

// ── Load: parent, swimmers, entries ───────────────────────────
async function loadAccount() {
  const s = SESSION;
  PARENT.name  = (s.name || '').replace(/\s*\(Parent\)$/i,'') || (s.email ? s.email.split('@')[0] : '');
  PARENT.email = s.email || '';
  PARENT.phone = s.phone || '';
  if (!window.sb || !s.userId) return;

  const { data: prof } = await window.sb.from('profiles').select('full_name, phone').eq('id', s.userId).maybeSingle();
  if (prof) {
    if (prof.full_name) PARENT.name = prof.full_name;
    if (prof.phone) PARENT.phone = prof.phone;
  }
  const { data: sw, error } = await window.sb.from('swimmers')
    .select('*, academies(academy_name, city)')
    .eq('owner_id', s.userId).order('created_at', { ascending: true });
  if (error) { LOAD_ERROR = "Couldn't load the swimmer's details. Check your connection and refresh."; console.warn('[SwimFest] swimmers:', error.message); return; }
  SWIMMERS = sw || [];
}

function pickSwimmer() {
  const want = new URLSearchParams(location.search).get('s') || (() => { try { return localStorage.getItem(PICK_KEY); } catch (_) { return null; } })();
  CUR = SWIMMERS.find(x => x.swimmer_id === want) || SWIMMERS[0] || null;
  fillProfile();
}

function fillProfile() {
  const sw = CUR;
  const ac = sw && sw.academies ? sw.academies : null;
  Object.assign(PROFILE, {
    name: sw ? sw.full_name : '',
    gender: sw ? sw.gender || '' : '',
    dob: sw ? sw.date_of_birth || '' : '',
    category: sw && sw.category ? `${sw.gender === 'Girl' ? 'Girls' : 'Boys'} ${sw.category}` : '',
    academy: ac ? ac.academy_name || '' : '',
    academyCity: ac ? ac.city || '' : '',
    schoolName: sw ? sw.school_name || '' : '',
    nationality: sw ? sw.nationality || 'Indian' : 'Indian',
    bloodGroup: sw ? sw.blood_group || '' : '',
    serialNo: sw ? sw.sfi_serial_no || '' : '',
    parentName: (sw && sw.parent_name) || PARENT.name,
    parentPhone: (sw && sw.parent_phone) || PARENT.phone,
    parentEmail: (sw && sw.parent_email) || PARENT.email,
    idLocked: !!(sw && sw.date_of_birth),
    hasSwimmer: !!sw,
  });
}

async function loadEntries() {
  ENTRIES = [];
  if (!window.sb || !CUR) return;
  const { data, error } = await window.sb.from('event_entries')
    .select('entry_id, event_name, tournament_id, seed_time_ms, tournaments ( title, start_date, end_date, city ), heat_rows ( event_no, heat_number, lane_number, finish_time_ms, status, dq_code, official_rank )')
    .eq('swimmer_id', CUR.swimmer_id);
  if (error) { console.warn('[SwimFest] races:', error.message); return; }
  ENTRIES = (data || []).map(e => {
    const t = e.tournaments || {};
    const h = (e.heat_rows || [])[0] || null;
    const done = !!h && (h.finish_time_ms != null || (h.status && h.status !== 'OK'));
    return {
      race: e.event_name, meetId: e.tournament_id, meet: t.title || 'Meet', city: t.city || '',
      start: t.start_date, end: t.end_date || t.start_date,
      heat: h ? h.heat_number : null, lane: h ? h.lane_number : null, eventNo: h ? h.event_no : null,
      done, ms: h ? h.finish_time_ms : null, status: h ? h.status || 'OK' : null, dq: h ? h.dq_code : null,
      place: h ? h.official_rank : null,
    };
  });
}

// ── Registrations (bookings) and approval decisions ───────────
const SEEN_KEY = uid => `swimfest_reg_seen_${uid}`;
let SEEN_BEFORE = 0;

async function loadRegistrations() {
  const s = SESSION;
  if (!window.sb || !s || !s.userId) return;
  try { SEEN_BEFORE = Number(localStorage.getItem(SEEN_KEY(s.userId))) || 0; } catch (_) {}
  const { data, error } = await window.sb.from('bookings')
    .select('*, tournaments(tournament_id, title, start_date, end_date, venue_name, city), swimmers(full_name), event_entries(event_name)')
    .eq('booked_by', s.userId)
    .order('created_at', { ascending: false });
  if (error) { console.warn('[SwimFest] my registrations:', error.message); return; }
  REGISTRATIONS = (data || []).map(b => {
    const t = b.tournaments || {};
    const decidedAt = b.decided_at ? new Date(b.decided_at).getTime() : 0;
    return {
      id: b.booking_id,
      meetId: t.tournament_id || b.tournament_id,
      meet: t.title || 'Meet',
      swimmerId: b.swimmer_id,
      swimmer: (b.swimmers || {}).full_name || '',
      start: t.start_date, end: t.end_date || t.start_date,
      where: [t.venue_name, t.city].filter(Boolean).join(', '),
      city: t.city || '',
      races: (b.event_entries || []).map(e => e.event_name),
      // RECEIVED: no approval column yet (don't claim it was approved).
      // An approved entry is only CONFIRMED once it's paid.
      status: !b.approval_status ? 'RECEIVED'
        : b.approval_status === 'APPROVED' && b.payment_status === 'PAID' ? 'CONFIRMED'
        : b.approval_status,
      amount: Number(b.total_amount) || 0,
      hasOrder: !!b.razorpay_order_id,
      reason: b.decision_notes || '',
      isNew: !!(b.approval_status && b.approval_status !== 'PENDING' && decidedAt > SEEN_BEFORE),
    };
  });
  try { localStorage.setItem(SEEN_KEY(s.userId), String(Date.now())); } catch (_) {}
}

// The current swimmer's entries (all of them if the account has no swimmer row)
const myRegs = () => CUR ? REGISTRATIONS.filter(r => r.swimmerId === CUR.swimmer_id) : REGISTRATIONS;
const isPast = r => { const n = daysUntil(r.end); return n != null && n < 0; };

const inr = n => '₹' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 });

// ── Pay for an approved entry (Razorpay) ─────────────────────
async function authToken() {
  try {
    const { data } = await window.sb.auth.getSession();
    return data && data.session ? data.session.access_token : null;
  } catch (_) { return null; }
}

async function payApi(path, payload) {
  const token = await authToken();
  if (!token) throw new Error('Your sign-in has expired. Sign in again, then pay.');
  const r = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  const out = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(out.error || `Error ${r.status}`);
  return out;
}

function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = resolve;
    s.onerror = () => reject(new Error('Could not load the payment window. Check your connection.'));
    document.head.appendChild(s);
  });
}

async function afterPayment(bookingId, extra) {
  const out = await payApi('/api/pay-verify', { booking_id: bookingId, ...extra });
  if (out.paid) {
    showToast('Payment received. Your entry is confirmed.', 'success');
    await loadRegistrations();
    renderAll();
  } else {
    showToast('Payment not completed yet. If money was taken, it will show here within a few minutes.', 'warn');
  }
}

async function startPayment(bookingId, btn) {
  const label = btn.innerHTML;
  btn.disabled = true;
  btn.textContent = 'Opening payment…';
  try {
    const [order] = await Promise.all([payApi('/api/pay-create', { booking_id: bookingId }), loadRazorpay()]);
    const rzp = new window.Razorpay({
      key: order.key_id,
      order_id: order.order_id,
      amount: order.amount,
      currency: order.currency,
      name: 'SwimFest',
      description: order.description,
      prefill: order.prefill,
      theme: { color: '#0057d9' },
      handler: resp => afterPayment(bookingId, {
        razorpay_payment_id: resp.razorpay_payment_id,
        razorpay_signature: resp.razorpay_signature,
      }).catch(e => showToast(e.message, 'warn')),
      modal: { ondismiss: () => { btn.disabled = false; btn.innerHTML = label; } },
    });
    rzp.on('payment.failed', r => showToast('Payment failed: ' + ((r.error && r.error.description) || 'try again'), 'warn'));
    rzp.open();
  } catch (e) {
    showToast(e.message, 'warn');
    btn.disabled = false;
    btn.innerHTML = label;
  }
}

// A payment started earlier (page closed mid-way) is picked up on the next visit
async function reconcilePayments() {
  const open = REGISTRATIONS.filter(r => r.status === 'APPROVED' && r.hasOrder);
  if (!open.length) return;
  let changed = false;
  for (const r of open) {
    try { const out = await payApi('/api/pay-verify', { booking_id: r.id }); if (out.paid) changed = true; } catch (_) {}
  }
  if (changed) { await loadRegistrations(); renderAll(); }
}

// ── Numbers ───────────────────────────────────────────────────
function stats() {
  const regs = myRegs().filter(r => r.status !== 'REJECTED');
  const swum = ENTRIES.filter(e => e.done);
  return {
    meets: regs.length,
    due: regs.filter(r => r.status === 'APPROVED').length,
    races: swum.length,
    medals: swum.filter(e => e.status === 'OK' && e.place >= 1 && e.place <= 3).length,
  };
}

function bestTimes() {
  const best = new Map();
  ENTRIES.filter(e => e.done && e.status === 'OK' && e.ms > 0).forEach(e => {
    const b = best.get(e.race);
    if (!b || e.ms < b.ms) best.set(e.race, e);
  });
  return [...best.values()].sort((a, b) => a.race.localeCompare(b.race));
}

function nextRace() {
  return ENTRIES
    .filter(e => !e.done && e.lane != null && (daysUntil(e.end) ?? 0) >= 0)
    .sort((a, b) => String(a.start).localeCompare(String(b.start)) || (a.eventNo || 0) - (b.eventNo || 0) || (a.heat || 0) - (b.heat || 0))[0] || null;
}

// ── Render: swimmer header / side menu ────────────────────────
function renderWho() {
  const name = PROFILE.name || PARENT.name || 'My profile';
  $('prAvatar').textContent = initials(name);
  $('prName').textContent = name;
  const bits = [];
  if (PROFILE.category) bits.push(`<b>${escHtml(PROFILE.category)}</b>`);
  if (PROFILE.academy) bits.push(escHtml(PROFILE.academy));
  else if (PROFILE.schoolName) bits.push(escHtml(PROFILE.schoolName));
  if (!CUR) bits.push('No swimmer added yet');
  $('prGroup').innerHTML = bits.join(' · ');
  $('prOverviewSub').textContent = CUR ? `Everything for ${firstName(PROFILE.name)} in one place.` : 'Enter a meet to add your swimmer.';

  // Switch links: side menu on laptops, under the name on phones
  const others = SWIMMERS.filter(s => !CUR || s.swimmer_id !== CUR.swimmer_id);
  $('prSwitchDesk').innerHTML = others.map(s =>
    `<button type="button" class="pr-side-link" data-switch="${escHtml(s.swimmer_id)}">Switch to ${escHtml(firstName(s.full_name))}</button>`).join('');
  $('prSwitchPhone').innerHTML = others.map(s =>
    `<button type="button" class="pr-link" data-switch="${escHtml(s.swimmer_id)}">Switch to ${escHtml(firstName(s.full_name))}</button>`).join(' ');
  document.title = `${CUR ? PROFILE.name + ' · ' : ''}My profile | SwimFest`;
}

function renderStats() {
  const st = stats();
  const tile = (n, label) => `<div class="pr-stat"><b>${n}</b><span>${label}</span></div>`;
  $('prStats').innerHTML = tile(st.meets, st.meets === 1 ? 'Meet entered' : 'Meets entered')
    + tile(st.due, st.due === 1 ? 'Payment due' : 'Payments due')
    + tile(st.races, st.races === 1 ? 'Race swum' : 'Races swum')
    + tile(st.medals, st.medals === 1 ? 'Medal' : 'Medals');
}

// ── Render: meets (table on laptops, list on phones) ─────────
function shortDay(d) {
  const x = parseDay(d);
  return x ? x.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }) : 'Dates TBC';
}
function meetState(r) {
  const entry = ENTRIES.find(e => e.meetId === r.meetId && e.lane != null && !e.done);
  let chip = '', short = '', action = '', note = '';
  if (r.status === 'APPROVED') {
    chip = `Approved · pay ${r.amount ? inr(r.amount) : ''}`; short = `Pay ${r.amount ? inr(r.amount) : ''}`;
    chip = `<span class="pr-chip pay">${chip}</span>`; short = `<span class="pr-chip pay">${short}</span>`;
    action = `<button type="button" class="pr-btn pr-btn-pay" data-pay="${escHtml(r.id)}">Pay now</button>`;
  } else if (r.status === 'CONFIRMED') {
    chip = `<span class="pr-chip ok">Paid${entry ? ` · Heat ${entry.heat} · Lane ${entry.lane}` : ''}</span>`;
    short = '<span class="pr-chip ok">Paid</span>';
    if (entry) action = `<a class="pr-link" href="heatsheets.html?t=${encodeURIComponent(r.meetId)}">Heat sheet</a>`;
  } else if (r.status === 'REJECTED') {
    chip = short = '<span class="pr-chip bad">Declined</span>';
    if (r.reason) note = `<p class="pr-meet-note bad"><b>Reason:</b> ${escHtml(r.reason)}</p>`;
    if (!isPast(r)) action = `<a class="pr-link" href="register.html?t=${encodeURIComponent(r.meetId)}">Fix and enter again</a>`;
  } else if (r.status === 'RECEIVED') {
    chip = short = '<span class="pr-chip wait">Entered</span>';
  } else {
    chip = '<span class="pr-chip wait">Waiting for approval</span>'; short = '<span class="pr-chip wait">Waiting</span>';
  }
  if (isPast(r) && r.status !== 'REJECTED') {
    chip = short = ''; action = `<a class="pr-link" href="event.html?id=${encodeURIComponent(r.meetId)}">Results</a>`;
  }
  return { entry, chip, short, action, note };
}

function meetsTable(regs) {
  return `<div class="pr-table-wrap pr-table-meets"><table class="pr-table">
    <thead><tr><th>Meet</th><th>Date</th><th>Races</th><th>Status</th><th><span class="sr-only">Action</span></th></tr></thead>
    <tbody>${regs.map(r => {
      const m = meetState(r);
      const who = !CUR && r.swimmer ? `<small>${escHtml(r.swimmer)}</small>` : '';
      return `<tr class="${r.isNew ? 'is-new' : ''}">
        <td><b>${escHtml(r.meet)}</b>${who}${m.note}</td>
        <td>${escHtml(shortDay(r.start))}</td>
        <td>${r.races.length || '—'}</td>
        <td>${r.isNew ? '<span class="pr-chip new">New</span>' : ''}${m.chip}</td>
        <td class="pr-td-act">${m.action}</td></tr>`;
    }).join('')}</tbody></table></div>`;
}

function meetsList(regs) {
  return `<div class="pr-mlist">${regs.map(r => {
    const m = meetState(r);
    const n = r.races.length;
    const bits = [shortDay(r.start)];
    if (m.entry && r.status === 'CONFIRMED') bits.push(`Heat ${m.entry.heat}`, `Lane ${m.entry.lane}`);
    else { if (r.city) bits.push(r.city); if (n) bits.push(`${n} race${n === 1 ? '' : 's'}`); }
    if (!CUR && r.swimmer) bits.unshift(r.swimmer);
    const side = m.short || (m.action && !m.action.includes('pr-btn') ? m.action : '');
    const big = m.action.includes('pr-btn') ? m.action : (m.short && m.action ? `<p>${m.action}</p>` : '');
    return `<div class="pr-mrow${r.isNew ? ' is-new' : ''}">
      <div class="pr-mrow-top"><b>${r.isNew ? '<span class="pr-chip new">New</span>' : ''}${escHtml(r.meet)}</b>${side}</div>
      <p>${escHtml(bits.join(' · '))}</p>${m.note}${big}</div>`;
  }).join('')}</div>`;
}

const meetsBoth = regs => meetsTable(regs) + meetsList(regs);

function wirePay(root) {
  root.querySelectorAll('[data-pay]').forEach(b => b.addEventListener('click', () => startPayment(b.dataset.pay, b)));
}

function renderMeets() {
  const regs = myRegs();
  const coming = regs.filter(r => !isPast(r)).sort((a, b) => String(a.start || '9').localeCompare(String(b.start || '9')));
  const past = regs.filter(isPast);
  const none = `<p class="pr-empty">No meets coming up. <a href="index.html#upcoming-tournaments">Find a meet</a></p>`;
  $('regList').innerHTML = coming.length ? meetsBoth(coming) : none;
  // A new parent already sees the "Enter your first meet" guide above on phones
  $('regList').closest('.pr-card').classList.toggle('pr-hide-phone', !regs.length);
  $('prPastCard').hidden = !past.length;
  $('prPastList').innerHTML = past.length ? meetsBoth(past) : '';
  $('prMeetsPreviewCard').hidden = !regs.length;
  $('prMeetsPreview').innerHTML = coming.length ? meetsTable(coming.slice(0, 5)) : none;
  [$('regList'), $('prPastList'), $('prMeetsPreview')].forEach(wirePay);
}

// ── Render: to-do list ────────────────────────────────────────
function renderTodo() {
  const items = [];
  myRegs().filter(r => r.status === 'APPROVED').forEach(r => items.push(
    `<div class="pr-todo"><div><b>Pay for ${escHtml(r.meet)}</b><p>Approved${r.amount ? ' · ' + inr(r.amount) : ''}. Pay to confirm the place.</p></div>
     <button type="button" class="pr-btn pr-btn-pay" data-pay="${escHtml(r.id)}">Pay</button></div>`));
  myRegs().filter(r => r.status === 'REJECTED' && !isPast(r)).forEach(r => items.push(
    `<div class="pr-todo"><div><b>Entry declined: ${escHtml(r.meet)}</b><p>${escHtml(r.reason || 'See the reason under My meets.')}</p></div>
     <a class="pr-link" href="register.html?t=${encodeURIComponent(r.meetId)}">Fix</a></div>`));
  if (CUR && !PROFILE.schoolName && !PROFILE.academy) items.push(
    `<div class="pr-todo"><div><b>Add a school or academy</b><p>Needed on meet entries.</p></div>
     <button type="button" class="pr-link" data-edit>Add</button></div>`);
  const box = $('prTodo');
  if (!items.length) { box.innerHTML = ''; return; }
  box.innerHTML = `<div class="pr-card"><div class="pr-card-head"><h3>To do<span class="pr-count">${items.length}</span></h3></div>${items.join('')}</div>`;
  wirePay(box);
}

// ── Render: next race strip / first-meet guide ────────────────
function nextHtml() {
  const nr = nextRace();
  if (nr) {
    return `<section class="pr-next" aria-label="Next race">
      <div class="pr-next-text"><p class="pr-eyebrow">Next race · ${escHtml(inDays(daysUntil(nr.start)))}</p>
        <p class="pr-next-race">${escHtml(nr.race)}</p>
        <p class="pr-next-meet">${escHtml(nr.meet)} · ${escHtml(shortDay(nr.start))}</p></div>
      <div class="pr-next-boxes">
        <div><small>Heat</small><b>${nr.heat}</b></div>
        <div><small>Lane</small><b>${nr.lane}</b></div>
        ${nr.eventNo ? `<div><small>Event</small><b>${nr.eventNo}</b></div>` : ''}
      </div>
      <a class="pr-next-cta" href="heatsheets.html?t=${encodeURIComponent(nr.meetId)}">See heat sheet</a></section>`;
  }
  const paid = myRegs().filter(r => r.status === 'CONFIRMED' && !isPast(r))
    .sort((a, b) => String(a.start).localeCompare(String(b.start)))[0];
  if (paid) {
    return `<section class="pr-next" aria-label="Next meet">
      <div class="pr-next-text"><p class="pr-eyebrow">Next meet · ${escHtml(inDays(daysUntil(paid.start)))}</p>
        <p class="pr-next-race">${escHtml(paid.meet)}</p>
        <p class="pr-next-meet">${escHtml(shortDay(paid.start))}${paid.city ? ' · ' + escHtml(paid.city) : ''}</p>
        <p class="pr-next-wait">Heat and lane appear here once the organizer makes the heat sheets.</p></div></section>`;
  }
  if (!myRegs().length) {
    return `<section class="pr-card pr-start" aria-label="Enter your first meet">
      <h3>Enter your first meet</h3>
      <p>It takes about 5 minutes. Keep the birth certificate or Aadhaar photo ready.</p>
      <ol class="pr-steps">
        <li><span>1</span><div><b>Pick a meet</b><p>Open meets are on the home page.</p></div></li>
        <li><span>2</span><div><b>Choose races</b><p>No best time yet? Leave it blank.</p></div></li>
        <li><span>3</span><div><b>Pay once approved</b><p>The organizer checks the entry first.</p></div></li>
      </ol>
      <a href="index.html#upcoming-tournaments" class="pr-btn">Find a meet</a></section>`;
  }
  return '';
}
function renderNext() {
  const html = nextHtml();
  $('prNext').innerHTML = html;
  $('prNextPhone').innerHTML = html;
}

// ── Render: best times + recent races ─────────────────────────
function renderTimes() {
  const pbs = bestTimes();
  const who = firstName(PROFILE.name);
  $('pbGrid').innerHTML = pbs.length
    ? pbs.map(p => `<div class="pr-pb"><small>${escHtml(p.race)}</small><b>${clock(p.ms)}</b><span>${escHtml(p.meet)}</span></div>`).join('')
    : `<div class="pr-card"><p class="pr-empty">Best times appear here after ${escHtml(who)}'s first meet.</p></div>`;

  const done = ENTRIES.filter(e => e.done).sort((a, b) => String(b.start).localeCompare(String(a.start)));
  $('historyBody').innerHTML = done.length ? done.map(e => {
    const result = e.status !== 'OK' ? `${e.status}${e.dq ? ' ' + e.dq : ''}` : clock(e.ms) || '—';
    const medal = e.status === 'OK' && e.place >= 1 && e.place <= 3;
    return `<tr><td><b>${escHtml(e.race)}</b></td>
      <td>${escHtml(e.meet)}<small>${escHtml(fmtDay(e.start))}</small></td>
      <td class="pr-time">${escHtml(result)}</td>
      <td class="pr-place${medal ? ' medal' : ''}">${e.place && e.status === 'OK' ? ord(e.place) : '—'}</td></tr>`;
  }).join('') : '<tr><td colspan="4" style="color:var(--sf-muted);">No races swum yet.</td></tr>';
}

// ── Render: details ───────────────────────────────────────────
function fmtDob(dob){ if(!dob) return ''; const [y,m,d]=dob.split('-'); return `${d}/${m}/${y}`; }

function renderDetails() {
  const row = (label, value, opts = {}) => `<div><dt>${escHtml(label)}${opts.locked ? '<span class="pr-lock">(locked)</span>' : ''}</dt>
    <dd class="${value ? '' : 'missing'}">${escHtml(value || opts.empty || 'Not added')}</dd></div>`;
  const cat = pfDeriveCategory(PROFILE.dob);
  $('prSwimmerDetails').innerHTML = CUR ? [
    row('Full name', PROFILE.name),
    row('Gender', PROFILE.gender, { locked: PROFILE.idLocked }),
    row('Date of birth', fmtDob(PROFILE.dob), { locked: PROFILE.idLocked }),
    row('Age group', PROFILE.category || (cat ? cat.label : '')),
    row('School', PROFILE.schoolName),
    row('Academy', PROFILE.academy, { empty: 'None' }),
    row('Blood group', PROFILE.bloodGroup),
    row('SFI serial no.', PROFILE.serialNo, { empty: 'None' }),
  ].join('') : `<div><dt>No swimmer yet</dt><dd class="missing">Added when you enter a meet</dd></div>`;
  $('prParentDetails').innerHTML = [
    row('Name', PROFILE.parentName),
    row('Mobile', PROFILE.parentPhone),
    row('Email', PROFILE.parentEmail),
  ].join('');
}

// One-time notice at the top of the page for decisions made since the last visit
function renderDecisionNotice() {
  const fresh = myRegs().filter(r => r.isNew);
  const host = $('prNotice');
  host.innerHTML = '';
  if (!fresh.length) return;
  const approved = fresh.filter(r => r.status === 'APPROVED' || r.status === 'CONFIRMED');
  const declined = fresh.filter(r => r.status === 'REJECTED');
  if (!approved.length && !declined.length) return;
  const line = r => `<li>${escHtml(r.meet)}${r.races.length ? ` (${r.races.length} race${r.races.length === 1 ? '' : 's'})` : ''}</li>`;
  const box = document.createElement('div');
  box.className = 'pf-decision-notice ' + (declined.length ? 'bad' : 'ok');
  box.setAttribute('role', 'status');
  box.innerHTML = `
    <div>
      ${approved.length ? `<strong>Approved. Pay to confirm the place:</strong><ul>${approved.map(line).join('')}</ul>` : ''}
      ${declined.length ? `<strong${approved.length ? ' style="display:block;margin-top:8px;"' : ''}>Declined. See the reason under My meets:</strong><ul>${declined.map(line).join('')}</ul>` : ''}
    </div>
    <button type="button" class="pf-decision-close" aria-label="Dismiss"><i class="fas fa-times"></i></button>`;
  box.querySelector('.pf-decision-close').addEventListener('click', () => box.remove());
  host.appendChild(box);
}

function renderAll() {
  renderWho(); renderStats(); renderTodo(); renderMeets(); renderNext(); renderTimes(); renderDetails();
}

// ── Tabs ──────────────────────────────────────────────────────
// Laptop: overview · meets · times · swimmer · parent
// Phone:  meets · times · details (= swimmer + parent)
const PHONE = window.matchMedia('(max-width: 860px)');
const TABS = ['overview', 'meets', 'times', 'swimmer', 'parent', 'details'];
let TAB = 'overview';
function fitTab(tab) {
  if (tab === 'registrations') tab = 'meets';
  if (!TABS.includes(tab)) tab = PHONE.matches ? 'meets' : 'overview';
  if (PHONE.matches && (tab === 'overview')) tab = 'meets';
  if (PHONE.matches && (tab === 'swimmer' || tab === 'parent')) tab = 'details';
  if (!PHONE.matches && tab === 'details') tab = 'swimmer';
  return tab;
}
function showTab(tab, push) {
  TAB = tab = fitTab(tab);
  document.querySelectorAll('.pr-tab').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
  const visible = tab === 'details' ? ['swimmer', 'parent'] : [tab];
  document.querySelectorAll('.pr-panel').forEach(p => { p.hidden = !visible.includes(p.dataset.panel); });
  if (push) {
    history.replaceState(null, '', tab === 'overview' ? location.pathname + location.search : '#' + tab);
    if (PHONE.matches) document.querySelector('.pr-tabs').scrollIntoView({ block: 'nearest' });
    else window.scrollTo({ top: 0 });
  }
}
function initTabs() {
  const all = [...document.querySelectorAll('.pr-tab')];
  const shown = () => all.filter(b => b.offsetParent !== null);
  all.forEach(b => {
    b.addEventListener('click', () => showTab(b.dataset.tab, true));
    b.addEventListener('keydown', e => {
      const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      const list = shown(), i = list.indexOf(b);
      const n = list[(i + d + list.length) % list.length];
      n.focus(); showTab(n.dataset.tab, true);
    });
  });
  document.querySelectorAll('[data-goto]').forEach(b => b.addEventListener('click', () => showTab(b.dataset.goto, true)));
  PHONE.addEventListener('change', () => showTab(TAB, false));
  showTab(location.hash.slice(1), false);
}

// ── Switch swimmer ────────────────────────────────────────────
async function switchSwimmer(id) {
  CUR = SWIMMERS.find(s => s.swimmer_id === id) || CUR;
  try { localStorage.setItem(PICK_KEY, CUR.swimmer_id); } catch (_) {}
  fillProfile();
  await loadEntries();
  renderAll();
  renderDecisionNotice();
}

// ── Academy list for the edit pop-up ──────────────────────────
let ACADEMY_LIST = [];
async function populateEditAcademy() {
  const sel = $('editAcademy');
  if (!sel) return;
  if (ACADEMY_LIST.length === 0 && window.sb) {
    try {
      const { data } = await window.sb
        .from('academies').select('academy_id, academy_name, city').eq('status','APPROVED_ACTIVE').order('academy_name');
      if (data) ACADEMY_LIST = data;
    } catch (_) {}
  }
  // Keep the swimmer's current academy even if it isn't in the active list
  const names = ACADEMY_LIST.map(a => a.academy_name);
  if (PROFILE.academy && !names.includes(PROFILE.academy)) names.unshift(PROFILE.academy);
  sel.innerHTML = '<option value="">None</option>' +
    names.map(n => `<option value="${escHtml(n)}" ${n === PROFILE.academy ? 'selected' : ''}>${escHtml(n)}</option>`).join('');
}

// ── Edit pop-up ───────────────────────────────────────────────
window.closeEdit = function(){ const m=$('editModal'); m.classList.remove('active'); m.style.display='none'; };

function openEdit() {
  $('editName').value        = PROFILE.hasSwimmer ? PROFILE.name : '';
  $('editParentName').value  = PROFILE.parentName || '';
  $('editPhone').value       = (PROFILE.parentPhone || '').replace(/^\+?91(?=\d{10}$)/, '');
  $('editEmail').value       = PROFILE.parentEmail || '';
  $('editSerial').value      = PROFILE.serialNo || '';
  $('editSchool').value      = PROFILE.schoolName || '';
  $('editNationality').value = PROFILE.nationality || 'Indian';
  $('editBloodGroup').value  = PROFILE.bloodGroup || '';
  $('editDob').value         = PROFILE.dob || '';
  editGender = (PROFILE.gender === 'Girl') ? 'Girl' : 'Boy';
  document.querySelectorAll('.pf-gender-btn').forEach(b => b.classList.toggle('active', b.dataset.gender === editGender));

  // Locked once saved: the age group depends on them
  const locked = !!PROFILE.idLocked;
  document.querySelectorAll('.pf-gender-btn').forEach(b => { b.disabled = locked; });
  const dobEl = $('editDob');
  dobEl.disabled = locked;
  const dobBtn = dobEl.nextElementSibling && dobEl.nextElementSibling.classList.contains('sfd-btn') ? dobEl.nextElementSibling : null;
  if (dobBtn) dobBtn.disabled = locked;
  $('editLockNote').hidden = !locked;

  updateEditDerived();
  populateEditAcademy();
  const m=$('editModal'); m.classList.add('active'); m.style.display='flex';
}

window.saveProfile = async function(){
  const dob = PROFILE.idLocked ? PROFILE.dob : $('editDob').value;
  const gender = PROFILE.idLocked ? PROFILE.gender : editGender;
  const cat = pfDeriveCategory(dob);
  const problem = (id, msg) => { showToast(msg, 'warn'); const el = $(id); if (el) el.focus(); };

  const swimmerName = $('editName').value.trim();
  const parentName  = $('editParentName').value.trim();
  const phoneDigits = $('editPhone').value.replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');
  const email       = $('editEmail').value.trim();
  if (!swimmerName) return problem('editName', "Enter the swimmer's full name.");
  if (!parentName) return problem('editParentName', "Enter the parent or guardian's name.");
  if (!phoneDigits) return problem('editPhone', "Enter the parent's mobile number.");
  if (!/^[6-9]\d{9}$/.test(phoneDigits)) return problem('editPhone', 'Enter a 10-digit Indian mobile number, e.g. 98765 43210.');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return problem('editEmail', 'Enter a valid email address, e.g. name@example.com.');
  if (!dob) return problem('editDob', "Enter the swimmer's date of birth.");
  if (!cat) return problem('editDob', 'Swimmers must be 8 to 15 years old (U-10 to U-16).');

  const userId = SESSION ? SESSION.userId : null;
  if (!window.sb || !userId) return showToast("Couldn't save: you're not signed in. Sign in again and retry.", 'warn');

  const saveBtn = $('editSaveBtn');
  const label = saveBtn.innerHTML;
  saveBtn.disabled = true; saveBtn.textContent = 'Saving…';
  const done = () => { saveBtn.disabled = false; saveBtn.innerHTML = label; };

  const academyName = $('editAcademy').value;
  let academyId = null;
  if (academyName) {
    const known = ACADEMY_LIST.find(a => a.academy_name === academyName);
    academyId = known ? known.academy_id : (CUR && PROFILE.academy === academyName ? CUR.academy_id : null);
  }
  const payload = {
    owner_id: userId, full_name: swimmerName, gender,
    date_of_birth: dob, category: cat.label,
    sfi_serial_no: $('editSerial').value.trim() || null,
    parent_name: parentName, parent_phone: '+91' + phoneDigits, parent_email: email || null,
    academy_id: academyId, school_name: $('editSchool').value.trim() || null,
    nationality: $('editNationality').value || 'Indian', blood_group: $('editBloodGroup').value || null,
  };
  try {
    const q = CUR
      ? window.sb.from('swimmers').update(payload).eq('swimmer_id', CUR.swimmer_id)
      : window.sb.from('swimmers').insert(payload);
    const { data: saved, error } = await q.select('*, academies(academy_name, city)').single();
    if (error) throw error;
    // The account belongs to the parent: keep their name and phone in step
    const { error: pErr } = await window.sb.from('profiles').update({ full_name: parentName, phone: payload.parent_phone }).eq('id', userId);
    if (pErr) console.warn('[SwimFest] parent profile:', pErr.message);
    const i = SWIMMERS.findIndex(s => s.swimmer_id === saved.swimmer_id);
    if (i >= 0) SWIMMERS[i] = saved; else SWIMMERS.push(saved);
    CUR = saved;
    PARENT.name = parentName; PARENT.phone = payload.parent_phone;
    fillProfile();
  } catch (e) {
    console.error('[SwimFest] profile save error:', e.message);
    done();
    const dup = /duplicate|unique/i.test(e.message || '') && /sfi|serial/i.test(e.message || '');
    showToast(dup ? 'That SFI serial number is already used by another swimmer.' : "Couldn't save your changes. Check your connection and try again.", 'warn');
    return;
  }
  done();
  closeEdit();
  renderAll();
  showToast('Details saved.', 'success');
};

function initEditExtras() {
  document.querySelectorAll('.pf-gender-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.pf-gender-btn').forEach(b=>b.classList.remove('active'));
      btn.classList.add('active');
      editGender = btn.dataset.gender;
      updateEditDerived();
    });
  });
  const dobEl = $('editDob');
  if (dobEl) {
    dobEl.max = `${MEET_YEAR - 8}-12-31`;
    dobEl.addEventListener('change', updateEditDerived);
  }
}

function updateEditDerived() {
  const dob = $('editDob').value;
  const box = $('editDerived');
  if (!dob) { box.style.display='none'; return; }
  const cat = pfDeriveCategory(dob);
  if (!cat) { box.style.display=''; box.innerHTML = `<span class="pd-pill err">Not U-10 to U-16</span>`; return; }
  box.style.display='';
  box.innerHTML = `<span class="pd-pill">Age ${cat.age}</span>
    <span class="pd-pill cat">${editGender==='Girl'?'Girls':'Boys'} ${cat.label}</span>`;
}

// ── Sign out ──────────────────────────────────────────────────
function signOut() {
  if (window.SwimAuth) window.SwimAuth.logout();
  showToast('Signed out.', 'info');
  setTimeout(() => { window.location.href = 'index.html'; }, 600);
}

function showToast(msg, type = 'info') { SF.toast(msg, type); }

// ── Start ─────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  const session = window.SwimAuth && window.SwimAuth.requireLogin();
  if (!session) return;
  // Staff and organizers have their own profile pages
  if (session.role === 'super_admin') { window.location.replace('saprofile.html'); return; }
  if (session.role === 'organizer') { window.location.replace('orgprofile.html'); return; }
  if (session.role === 'event_manager') { window.location.replace('admin.html'); return; }
  SESSION = session;

  initTabs();
  initEditExtras();
  $('logoutBtn').addEventListener('click', signOut);
  $('logoutBtn2').addEventListener('click', signOut);
  $('editProfileBtn').addEventListener('click', openEdit);
  $('editModal').addEventListener('click', e => { if (e.target === $('editModal')) closeEdit(); });
  document.addEventListener('click', e => {
    const sw = e.target.closest('[data-switch]');
    if (sw) { switchSwimmer(sw.dataset.switch); return; }
    if (e.target.closest('[data-edit]')) openEdit();
  });

  try {
    await loadAccount();
    pickSwimmer();
    await Promise.all([loadRegistrations(), loadEntries()]);
  } catch (e) {
    console.warn('[SwimFest] profile load:', e && e.message);
    LOAD_ERROR = LOAD_ERROR || "Couldn't load everything. Check your connection and refresh.";
  }
  renderAll();
  renderDecisionNotice();
  if (LOAD_ERROR) showToast(LOAD_ERROR, 'warn');
  reconcilePayments();
});
