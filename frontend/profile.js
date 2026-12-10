/* ============================================================
   SwimFest — Swimmer Profile   profile.js
   ============================================================ */
'use strict';

const $ = id => document.getElementById(id);
const escHtml = SF.esc;
// ── Age category derivation ───────────────────────────────────
const MEET_YEAR = 2026;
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

// ── Live profile object — starts empty, filled from the account ──
const PROFILE = {
  name       : '',
  swimmerId  : '—',
  gender     : '—',
  dob        : '',
  category   : '—',
  academy    : '',
  coach      : '',
  schoolName : '',
  nationality: 'Indian',
  bloodGroup : '',
  parentName : '',
  parentPhone: '',
  parentEmail: '',
  serialNo   : '',
  city       : 'Tamil Nadu',
  state      : 'Tamil Nadu',
  stats      : { events:0, medals:0, pb:0, tournaments:0 },
};

// New accounts start with no history — populated from DB later.
let PERSONAL_BESTS = [];
let HISTORY        = [];
let REGISTRATIONS  = [];

// ── Render header ─────────────────────────────────────────────
function initials(name){
  const t = (name||'?').trim();
  if (!t) return '?';
  return t.split(' ').slice(0,2).map(w=>w[0]).join('').toUpperCase();
}

// ── Load real account data (session + Supabase profile) ───────
async function loadAccount() {
  const s = window.SwimAuth ? window.SwimAuth.getSession() : null;
  if (!s) return;

  // From the login session
  PROFILE.name        = (s.name || '').replace(/\s*\(Parent\)$/i,'') || (s.email ? s.email.split('@')[0] : 'Swimmer');
  PROFILE.parentName  = PROFILE.name;
  PROFILE.parentEmail = s.email || '';
  PROFILE.parentPhone = s.phone || '';

  // Enrich from Supabase profiles table (if available + logged in via Supabase)
  if (window.sb && s.userId) {
    try {
      const { data: prof } = await window.sb
        .from('profiles').select('full_name, phone, role').eq('id', s.userId).single();
      if (prof) {
        if (prof.full_name) { PROFILE.name = prof.full_name; PROFILE.parentName = prof.full_name; }
        if (prof.phone)     PROFILE.parentPhone = prof.phone;
      }

      // If a swimmer record already exists for this account, load it
      const { data: sw } = await window.sb
        .from('swimmers').select('*').eq('owner_id', s.userId).limit(1).maybeSingle();
      if (sw) {
        PROFILE.name        = sw.full_name || PROFILE.name;
        PROFILE.idLocked    = !!sw.date_of_birth;
        PROFILE.hasSwimmer  = true;   // gender + DOB decide the age group: locked once saved
        PROFILE.swimmerId   = sw.swimmer_id ? sw.swimmer_id.slice(0,8).toUpperCase() : PROFILE.swimmerId;
        PROFILE.gender      = sw.gender || PROFILE.gender;
        PROFILE.dob         = sw.date_of_birth || PROFILE.dob;
        PROFILE.category    = sw.category ? `${sw.gender==='Girl'?'Girls':'Boys'} ${sw.category}` : PROFILE.category;
        PROFILE.serialNo    = sw.sfi_serial_no || PROFILE.serialNo;
        PROFILE.schoolName  = sw.school_name || PROFILE.schoolName;
        PROFILE.nationality = sw.nationality || PROFILE.nationality;
        PROFILE.bloodGroup  = sw.blood_group || PROFILE.bloodGroup;
        PROFILE.parentName  = sw.parent_name  || PROFILE.parentName;
        PROFILE.parentPhone = sw.parent_phone || PROFILE.parentPhone;
        PROFILE.parentEmail = sw.parent_email || PROFILE.parentEmail;
        PROFILE.status      = sw.status || 'APPROVED_ACTIVE';
        PROFILE.rejectionNotes = sw.rejection_notes || '';
      }
    } catch (_) { /* table may be empty for a new user — fine */ }
  }
}

function renderHeader() {
  $('pfAvatar').textContent    = initials(PROFILE.name);
  $('pfName').textContent      = PROFILE.name;
  $('pfCategory').textContent  = PROFILE.category;
  $('pfSwimmerId').textContent = PROFILE.swimmerId;
  $('pfAcademy').textContent   = PROFILE.academy || 'Unattached';
  const locEl = $('pfLocation');
  if (locEl) locEl.textContent = `${PROFILE.city || 'Tamil Nadu'}, ${PROFILE.state || 'Tamil Nadu'}`;
  $('statEvents').textContent      = PROFILE.stats.events;
  $('statMedals').textContent      = PROFILE.stats.medals;
  $('statPB').textContent          = PROFILE.stats.pb;
  $('statTournaments').textContent = PROFILE.stats.tournaments;

  // Accounts need no approval, so the pill only changes for a swimmer an
  // admin declined under the old verification flow (event entries are
  // approved instead; see My registrations)
  const vEl = document.querySelector('.pf-verified');
  if (vEl && PROFILE.status === 'REJECTED') {
    vEl.className = 'pf-verified rejected';
    vEl.title = PROFILE.rejectionNotes ? `Declined: ${PROFILE.rejectionNotes}` : 'Verification Declined by Admin';
    vEl.style.cssText = 'background:#fde8e8;color:var(--danger);border:1px solid #fca5a5;';
    vEl.innerHTML = '<i class="fas fa-times-circle"></i> Verification Declined';
  }
}

// ── Render Personal Bests ─────────────────────────────────────
function renderPBs() {
  if (!PERSONAL_BESTS.length) {
    $('pbGrid').innerHTML = `<div style="grid-column:1/-1;padding:28px;text-align:center;color:var(--gray);font-size:0.85rem;">
      <i class="fas fa-stopwatch" style="font-size:1.6rem;display:block;margin-bottom:8px;color:var(--gray-light);"></i>
      No personal best times yet. Compete in an event to set your first record!</div>`;
    return;
  }
  $('pbGrid').innerHTML = PERSONAL_BESTS.map(pb => `
    <div class="pf-pb-item">
      <div class="pf-pb-event">${escHtml(pb.event)}</div>
      <div class="pf-pb-time">${escHtml(pb.time)}</div>
      <div class="pf-pb-sub">
        <i class="fas fa-trophy" style="color:#b7791f;font-size:0.65rem;"></i> ${escHtml(pb.meet)}
        ${pb.improve ? `<span class="pb-improve"><i class="fas fa-arrow-down"></i> ${escHtml(pb.improve)}</span>` : ''}
      </div>
    </div>`).join('');
}

// ── Render History ────────────────────────────────────────────
function rankCell(rank){
  if (rank === null) return '<span style="color:var(--gray)">—</span>';
  const cls = rank===1?'rank-gold':rank===2?'rank-silver':rank===3?'rank-bronze':'';
  const medal = rank<=3 ? '<i class="fas fa-medal"></i>' : '';
  const ord = rank===1?'st':rank===2?'nd':rank===3?'rd':'th';
  return `<span class="pf-rank ${cls}">${medal} ${rank}${ord}</span>`;
}

function renderHistory(filter='') {
  const rows = HISTORY.filter(h => !filter || h.stroke === filter);
  const tbody = $('historyBody');
  if (rows.length === 0) {
    const msg = HISTORY.length === 0
      ? 'No event history yet. Register for a tournament to get started.'
      : 'No events match this filter.';
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:24px;color:var(--gray);">${msg}</td></tr>`;
    return;
  }
  tbody.innerHTML = rows.map(h => {
    const isNT = h.time.toUpperCase()==='NT' || h.status!=='OK';
    const timeDisp = h.status==='OK' ? `<span class="pf-h-time">${escHtml(h.time)}</span>` : `<span class="pf-h-time nt">${h.status==='DNS'?'—':h.time}</span>`;
    const statusCls = `status-${h.status.toLowerCase()}`;
    return `<tr>
      <td class="pf-h-event">${escHtml(h.event)}</td>
      <td style="color:var(--gray);font-size:0.78rem;">${escHtml(h.tournament)}</td>
      <td>${timeDisp}</td>
      <td>${rankCell(h.rank)}</td>
      <td><span class="pf-status ${statusCls}">${escHtml(h.status)}</span></td>
    </tr>`;
  }).join('');
}

// ── Render Detail List ────────────────────────────────────────
function fmtDob(dob){ if(!dob) return 'Not set'; const [y,m,d]=dob.split('-'); return `${d}/${m}/${y}`; }

function renderDetails() {
  const age = PROFILE.dob ? (2026 - new Date(PROFILE.dob).getFullYear()) + ' yrs' : 'Not set';
  const rows = [
    { label:'Gender',        value:PROFILE.gender || 'Not set', locked:true },
    { label:'Date of Birth', value:fmtDob(PROFILE.dob), locked:true },
    { label:'Competition Age', value:age },
    { label:'Category',      value:PROFILE.category || 'Not set' },
    { label:'School / Inst.',value:PROFILE.schoolName || '—' },
    { label:'Nationality',   value:PROFILE.nationality || 'Indian' },
    { label:'Blood Group',   value:PROFILE.bloodGroup || '—' },
    { label:'SFI Serial No.', value:PROFILE.serialNo || '—' },
    { label:'Parent / Guardian', value:PROFILE.parentName || '—' },
    { label:'Contact',       value:PROFILE.parentPhone || '—' },
    { label:'Email',         value:PROFILE.parentEmail || '—' },
    { label:'City / State',  value:`${PROFILE.city || '—'}, ${PROFILE.state}` },
  ];
  $('detailList').innerHTML = rows.map(r => `
    <div class="pf-detail-row">
      <span class="pf-detail-label">${escHtml(r.label)}${r.locked?'<span class="pf-locked-badge"><i class="fas fa-lock"></i></span>':''}</span>
      <span class="pf-detail-value">${escHtml(r.value)}</span>
    </div>`).join('');
}

// ── My registrations: each meet entry and its approval decision ──
// Decisions the parent hasn't seen yet are highlighted once (per browser)
const SEEN_KEY = uid => `swimfest_reg_seen_${uid}`;
let SEEN_BEFORE = 0;     // decisions after this time are "new" on this visit

function fmtDay(d) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || ''));
  return m ? new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '';
}

async function loadRegistrations() {
  const s = window.SwimAuth ? window.SwimAuth.getSession() : null;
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
      swimmer: (b.swimmers || {}).full_name || '',
      when: [fmtDay(t.start_date), fmtDay(t.end_date)].filter(Boolean).join(' – '),
      where: [t.venue_name, t.city].filter(Boolean).join(', '),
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
  // Confirmed meets count toward the "Tournaments" stat
  PROFILE.stats.tournaments = REGISTRATIONS.filter(r => r.status === 'CONFIRMED' || r.status === 'RECEIVED').length;
  try { localStorage.setItem(SEEN_KEY(s.userId), String(Date.now())); } catch (_) {}
}

const REG_STATUS = {
  RECEIVED: { cls: 'reg-upcoming',  label: 'Registered',           icon: 'clipboard-check', color: '#2563eb' },
  PENDING:   { cls: 'reg-pending',   label: 'Waiting for approval', icon: 'clock',        color: '#d97706' },
  APPROVED:  { cls: 'reg-upcoming',  label: 'Approved · pay to confirm', icon: 'indian-rupee-sign', color: '#2563eb' },
  CONFIRMED: { cls: 'reg-confirmed', label: 'Confirmed',            icon: 'check',        color: '#16a34a' },
  REJECTED:  { cls: 'reg-declined',  label: 'Declined',             icon: 'times',        color: '#dc2626' },
};

const inr = n => '₹' + Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// ── Pay for an approved entry (Razorpay) ─────────────────────
async function authToken() {
  try {
    const { data } = await window.sb.auth.getSession();
    return data && data.session ? data.session.access_token : null;
  } catch (_) { return null; }
}

async function payApi(path, payload) {
  const token = await authToken();
  if (!token) throw new Error('Your sign-in has expired. Log in again, then pay.');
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
    renderHeader();
    renderRegistrations();
  } else {
    showToast('Payment not completed yet. If money was taken, it will show here within a few minutes.', 'warn');
  }
}

async function startPayment(bookingId, btn) {
  const label = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Opening payment…';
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
      theme: { color: '#0b5cad' },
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
  if (changed) { await loadRegistrations(); renderHeader(); renderRegistrations(); }
}

function renderRegistrations() {
  if (!REGISTRATIONS.length) {
    $('regList').innerHTML = `<div style="padding:24px;text-align:center;color:var(--gray);font-size:0.85rem;">
      <i class="fas fa-clipboard-list" style="font-size:1.6rem;display:block;margin-bottom:8px;color:var(--gray-light);"></i>
      No registrations yet.
      <a href="register.html" style="display:inline-block;margin-top:10px;color:var(--primary);font-weight:600;">Register for an event →</a></div>`;
    return;
  }
  $('regList').innerHTML = REGISTRATIONS.map(r => {
    const st = REG_STATUS[r.status] || REG_STATUS.PENDING;
    return `
    <div class="pf-reg-item${r.isNew ? ' is-new' : ''}">
      <div class="pf-reg-icon" style="background:${st.color};"><i class="fas fa-${st.icon}"></i></div>
      <div class="pf-reg-info">
        <div class="pf-reg-name">${escHtml(r.meet)}${r.isNew ? '<span class="pf-reg-new">New</span>' : ''}</div>
        <div class="pf-reg-date"><i class="fas fa-calendar-alt"></i> ${escHtml(r.when || 'Dates to be announced')}${r.where ? ' · ' + escHtml(r.where) : ''}</div>
        ${r.swimmer || r.races.length ? `<div class="pf-reg-races">${escHtml(r.swimmer)}${r.swimmer && r.races.length ? ': ' : ''}${escHtml(r.races.join(', '))}</div>` : ''}
        ${r.status === 'PENDING' ? '<div class="pf-reg-races">The organisers are checking the documents.</div>' : ''}
        ${r.status === 'APPROVED' ? `<div class="pf-reg-races">Approved. Pay now to confirm the place.</div>
          <button type="button" class="pf-reg-pay" data-pay="${escHtml(r.id)}"><i class="fas fa-lock"></i> Pay ${r.amount ? inr(r.amount) : ''} to confirm</button>` : ''}
        ${r.status === 'CONFIRMED' ? '<div class="pf-reg-races">Paid. See you at the pool!</div>' : ''}
        ${r.status === 'REJECTED' && r.reason ? `<div class="pf-reg-reason"><b>Reason:</b> ${escHtml(r.reason)}</div>` : ''}
        ${r.status === 'REJECTED' ? `<a class="pf-reg-again" href="register.html?t=${encodeURIComponent(r.meetId)}">Fix and register again →</a>` : ''}
      </div>
      <span class="pf-reg-status ${st.cls}">${st.label}</span>
    </div>`;
  }).join('');
  $('regList').querySelectorAll('[data-pay]').forEach(b => b.addEventListener('click', () => startPayment(b.dataset.pay, b)));
}

// One-time notice at the top of the page for decisions made since the last visit
function renderDecisionNotice() {
  const fresh = REGISTRATIONS.filter(r => r.isNew);
  if (!fresh.length) return;
  const approved = fresh.filter(r => r.status === 'APPROVED');
  const declined = fresh.filter(r => r.status === 'REJECTED');
  const line = r => `<li>${escHtml(r.swimmer ? r.swimmer + ' · ' : '')}${escHtml(r.meet)}${r.races.length ? ` (${r.races.length} race${r.races.length === 1 ? '' : 's'})` : ''}</li>`;
  const box = document.createElement('div');
  box.className = 'pf-decision-notice ' + (declined.length ? 'bad' : 'ok');
  box.setAttribute('role', 'status');
  box.innerHTML = `
    <i class="fas fa-${declined.length ? 'circle-exclamation' : 'circle-check'}" aria-hidden="true"></i>
    <div>
      ${approved.length ? `<strong>Approved for ${approved.length === 1 ? 'this meet' : 'these meets'}. Pay under My registrations to confirm:</strong><ul>${approved.map(line).join('')}</ul>` : ''}
      ${declined.length ? `<strong${approved.length ? ' style="display:block;margin-top:8px;"' : ''}>Declined. See the reason under My registrations:</strong><ul>${declined.map(line).join('')}</ul>` : ''}
    </div>
    <button type="button" class="pf-decision-close" aria-label="Dismiss"><i class="fas fa-times"></i></button>`;
  box.querySelector('.pf-decision-close').addEventListener('click', () => box.remove());
  const main = document.querySelector('.pf-grid');
  if (main && main.parentNode) main.parentNode.insertBefore(box, main);
}

// ── Render Academy Card ───────────────────────────────────────
function renderAcademy() {
  const card = $('academyCard');
  if (!PROFILE.academy) {
    card.innerHTML = `<div style="padding:24px;text-align:center;color:var(--gray);font-size:0.85rem;">
      <i class="fas fa-building" style="font-size:1.6rem;display:block;margin-bottom:8px;color:var(--gray-light);"></i>
      Not affiliated with any academy.</div>`;
    return;
  }
  const initials2 = PROFILE.academy.split(' ').slice(0,2).map(w=>w[0]).join('').toUpperCase();
  card.innerHTML = `
    <div class="pf-academy-logo">${initials2}</div>
    <div class="pf-academy-name">${escHtml(PROFILE.academy)}</div>
    <div class="pf-academy-loc"><i class="fas fa-map-marker-alt"></i> ${escHtml(PROFILE.city)}, ${escHtml(PROFILE.state)}</div>
    ${PROFILE.coach ? `<div class="pf-academy-coach">Coach: <strong>${escHtml(PROFILE.coach)}</strong></div>` : ''}
    <a href="academy.html" class="pf-btn pf-btn-outline" style="width:100%;justify-content:center;">
      <i class="fas fa-external-link-alt"></i> View Academy Profile
    </a>`;
}

// ── Populate edit academy dropdown ────────────────────────────
let ACADEMY_LIST = [];  // loaded from Supabase

async function populateEditAcademy() {
  const sel = $('editAcademy');
  if (!sel) return;
  // Load academies from Supabase once
  if (ACADEMY_LIST.length === 0 && window.sb) {
    try {
      const { data } = await window.sb
        .from('academies').select('academy_name, city').eq('status','APPROVED_ACTIVE').order('academy_name');
      if (data) ACADEMY_LIST = data;
    } catch (_) {}
  }
  sel.innerHTML = '<option value="">None / Unattached</option>' +
    ACADEMY_LIST.map(a=>`<option value="${escHtml(a.academy_name)}" ${a.academy_name===PROFILE.academy?'selected':''}>${escHtml(a.academy_name)}</option>`).join('');
}

// ── Edit modal ────────────────────────────────────────────────
window.closeEdit = function(){ const m=$('editModal'); m.classList.remove('active'); m.style.display='none'; };

window.saveProfile = async function(){
  // Gender and date of birth can't change once saved (they decide the age group)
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
  if (phoneDigits && !/^[6-9]\d{9}$/.test(phoneDigits)) return problem('editPhone', 'Enter a 10-digit Indian mobile number, e.g. 98765 43210.');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return problem('editEmail', 'Enter a valid email address, e.g. yourname@gmail.com.');
  if (dob && !cat) return problem('editDob', 'Swimmers must be 8 to 15 years old (U-10 to U-16).');

  const saveBtn = $('editSaveBtn');
  if (saveBtn) { saveBtn.disabled = true; saveBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Saving…'; }

  PROFILE.name        = swimmerName;
  PROFILE.gender      = gender;
  PROFILE.dob         = dob || PROFILE.dob;
  PROFILE.category    = cat ? `${gender==='Girl'?'Girls':'Boys'} ${cat.label}` : PROFILE.category;
  PROFILE.parentPhone = phoneDigits ? '+91' + phoneDigits : '';
  PROFILE.parentEmail = email;
  PROFILE.serialNo    = $('editSerial').value.trim();
  PROFILE.schoolName  = $('editSchool')?.value.trim() || '';
  PROFILE.nationality = $('editNationality')?.value || 'Indian';
  PROFILE.bloodGroup  = $('editBloodGroup')?.value || '';
  PROFILE.parentName  = parentName;
  PROFILE.academy     = $('editAcademy').value;

  const ac = ACADEMY_LIST.find(a=>a.academy_name===PROFILE.academy);
  if (ac) { PROFILE.city = ac.city || PROFILE.city; }
  PROFILE.coach = '';

  // Persist to Supabase (create swimmer row if none exists)
  const session = window.SwimAuth ? window.SwimAuth.getSession() : null;
  const userId  = session ? session.userId : null;
  if (window.sb && userId) {
    try {
      let academyId = ac ? await getAcademyId(PROFILE.academy) : null;
      const payload = {
        owner_id: userId, full_name: PROFILE.name, gender: PROFILE.gender,
        date_of_birth: PROFILE.dob || null, category: cat ? cat.label : null,
        sfi_serial_no: PROFILE.serialNo || null, parent_name: PROFILE.parentName,
        parent_phone: PROFILE.parentPhone, parent_email: PROFILE.parentEmail,
        academy_id: academyId, school_name: PROFILE.schoolName || null,
        nationality: PROFILE.nationality || 'Indian', blood_group: PROFILE.bloodGroup || null,
      };
      // Does a swimmer row already exist for this account?
      const { data: existing } = await window.sb.from('swimmers')
        .select('swimmer_id').eq('owner_id', userId).limit(1).maybeSingle();
      if (existing) {
        await window.sb.from('swimmers').update(payload).eq('swimmer_id', existing.swimmer_id);
      } else {
        await window.sb.from('swimmers').insert(payload);
      }
      // The account belongs to the parent: keep their name and phone in step
      await window.sb.from('profiles').update({ full_name: PROFILE.parentName, phone: PROFILE.parentPhone }).eq('id', userId);
      if (PROFILE.dob) PROFILE.idLocked = true;
    } catch (e) {
      console.error('[SwimFest] profile save error:', e.message);
      if (saveBtn) { saveBtn.disabled = false; saveBtn.innerHTML = '<i class="fas fa-save"></i> Save changes'; }
      showToast("Couldn't save your changes. Check your connection and try again.", 'warn');
      return;
    }
  }

  if (saveBtn) { saveBtn.disabled = false; saveBtn.innerHTML = '<i class="fas fa-save"></i> Save changes'; }
  closeEdit();
  renderHeader(); renderDetails(); renderAcademy();
  showToast('Profile saved.','success');
};

async function getAcademyId(name) {
  if (!window.sb || !name) return null;
  try {
    const { data } = await window.sb.from('academies').select('academy_id').eq('academy_name', name).maybeSingle();
    return data ? data.academy_id : null;
  } catch (_) { return null; }
}

// ── Edit modal: gender toggle + DOB derive + open ─────────────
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
  if (!cat) { box.style.display=''; box.innerHTML = `<span class="pd-pill err"><i class="fas fa-exclamation-triangle"></i> Not U-10 to U-16</span>`; return; }
  box.style.display='';
  box.innerHTML = `<span class="pd-pill"><i class="fas fa-birthday-cake"></i> Age ${cat.age}</span>
    <span class="pd-pill cat">${editGender==='Girl'?'Girls':'Boys'} ${cat.label}</span>`;
}

// ── Logout ────────────────────────────────────────────────────
function initLogout() {
  $('logoutBtn').addEventListener('click', () => {
    if (window.SwimAuth) window.SwimAuth.logout();
    showToast('Signed out. Redirecting…','info');
    setTimeout(()=>{ window.location.href='index.html'; }, 800);
  });
}

// ── Toast ─────────────────────────────────────────────────────
function showToast(msg, type = 'info') { SF.toast(msg, type); }


// ── Bootstrap ─────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  // Auth guard — must be logged in to view profile
  const session = window.SwimAuth && window.SwimAuth.requireLogin();
  if (!session) return;
  // If a super admin or staff lands on the swimmer profile, redirect to their role profile
  if (session.role === 'super_admin') { window.location.replace('saprofile.html'); return; }
  if (session.role === 'organizer') { window.location.replace('orgprofile.html'); return; }
  if (session.role === 'event_manager') { window.location.replace('admin.html'); return; }

  await loadAccount();   // pull real account data from session + Supabase
  await loadRegistrations();   // meet entries + approval decisions

  renderHeader();
  renderDecisionNotice();
  renderPBs();
  renderHistory();
  renderDetails();
  renderRegistrations();
  if (location.hash === '#registrations' && $('regList')) $('regList').scrollIntoView({ behavior: 'smooth', block: 'start' });
  reconcilePayments();
  renderAcademy();
  populateEditAcademy();
  initLogout();
  initEditExtras();

  $('editProfileBtn').addEventListener('click', () => {
    // No swimmer saved yet: don't pre-fill the parent's own name as the swimmer
    $('editName').value        = PROFILE.hasSwimmer ? PROFILE.name : '';
    $('editParentName').value  = PROFILE.parentName || '';
    $('editPhone').value       = (PROFILE.parentPhone || '').replace(/^\+?91(?=\d{10}$)/, '');
    $('editEmail').value       = PROFILE.parentEmail;
    $('editSerial').value      = PROFILE.serialNo && PROFILE.serialNo !== '—' ? PROFILE.serialNo : '';
    $('editSchool').value      = PROFILE.schoolName || '';
    $('editNationality').value = PROFILE.nationality || 'Indian';
    $('editBloodGroup').value  = PROFILE.bloodGroup || '';
    $('editDob').value         = PROFILE.dob || '';

    // Set gender toggle to current gender (default Boy)
    editGender = (PROFILE.gender === 'Girl') ? 'Girl' : 'Boy';
    document.querySelectorAll('.pf-gender-btn').forEach(b =>
      b.classList.toggle('active', b.dataset.gender === editGender));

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
  });
  $('editModal').addEventListener('click', e => { if (e.target === $('editModal')) closeEdit(); });

  $('historyFilter').addEventListener('change', function(){ renderHistory(this.value); });

  // Mobile menu toggle
  const mBtn = $('mobileMenuBtn'), mMenu = $('mobileMenu');
  if (mBtn && mMenu) mBtn.addEventListener('click', () => mMenu.classList.toggle('active'));
});
