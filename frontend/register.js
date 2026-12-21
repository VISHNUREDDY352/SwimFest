/* ============================================================
   SwimFest — Registration Wizard  (Chapters 4 + 5)
   register.js — Full business logic
   ============================================================ */

'use strict';

// ─── Constants ────────────────────────────────────────────────
// Defaults; applyMeet() replaces them with the chosen meet's own values
let TOURNAMENT_YEAR     = new Date().getFullYear();
let BASE_FEE            = 800;
let RELAY_FEE           = 300;
let PLATFORM_FEE        = 50;      // online-payment meets only (Option A)
let MAX_INDIV_EVENTS    = 3;       // the meet's own race limit (max_individual_events), set in applyMeet

const TOURNAMENT_NAME   = 'Select a Tournament';
const TOURNAMENT_VENUE  = '—';
const TOURNAMENT_DATES  = '—';
const REG_CLOSE_DATE    = '—';

// Age category map
const CATEGORIES = [
  { label: 'U-10', yobStart: 2016, yobEnd: 2017, minAge: 8,  maxAge: 9  },
  { label: 'U-12', yobStart: 2014, yobEnd: 2015, minAge: 10, maxAge: 11 },
  { label: 'U-14', yobStart: 2012, yobEnd: 2013, minAge: 12, maxAge: 13 },
  { label: 'U-16', yobStart: 2010, yobEnd: 2011, minAge: 14, maxAge: 15 },
];

// Event master list
const EVENT_MASTER = window.SWIMFEST_EVENT_MASTER;   // events.js

// ─── App State ────────────────────────────────────────────────
const state = {
  currentStep    : 1,
  meet           : null,   // the tournaments row being registered for
  submitting     : false,
  tournamentName : TOURNAMENT_NAME,
  tournamentVenue: TOURNAMENT_VENUE,
  tournamentDates: TOURNAMENT_DATES,
  regCloseDate   : REG_CLOSE_DATE,

  swimmerData : {
    fullName       : '',
    gender         : 'Boy',
    dob            : '',
    yob            : null,
    competitionAge : null,
    category       : null,
    serialNo       : '',
    parentContact  : '',
    schoolName     : '',
    nationality    : 'Indian',
    academy        : '',
    coach          : '',
    bloodGroup     : '',
    idRef          : '',
  },

  selectedEvents : {},   // { id: { name, seedTime } }
  imSelected     : false,
  imSeedTime     : '',
  relaySelected  : false,

  // Declaration state machine (Rule 5.1)
  declarations   : { 1: false, 2: false, 3: false, 4: false },

  // Mandatory documents: files chosen now, and paths already stored for this swimmer.
  // Age proof on file is reused; the undertaking is signed afresh for every meet.
  docFiles       : { age_proof: null, undertaking: null },
  docsOnFile     : { age_proof: null },

  // Payment gateway state
  paymentState   : 'idle', // idle | processing | success | failed
  bookingRefNo   : null,
  bookingApproval: null,   // PENDING until an Admin / Super Admin approves
};

// ─── Utilities ────────────────────────────────────────────────
// In-app message popup (SF.Dialog) instead of the browser's alert()
function notify(title, html) {
  if (window.SF && SF.Dialog) {
    SF.Dialog.open({ title, body: html, actions: [{ label: 'OK', primary: true }] });
  } else {
    const tmp = document.createElement('div');
    tmp.innerHTML = html;
    alert(title + '\n\n' + tmp.textContent);
  }
}

function generateBookingRef() {
  return `BK-${TOURNAMENT_YEAR}-` + Math.floor(10000 + Math.random() * 90000);
}

function formatCurrency(n) {
  return '₹' + Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2 });
}

/** Rule 5.2: Total = BASE + RELAY? + PLATFORM */
function calcSubtotal()   { return BASE_FEE + (state.relaySelected ? RELAY_FEE : 0); }
function calcGrandTotal() { return calcSubtotal() + PLATFORM_FEE; }

function isValidSeedTime(val) {
  if (!val) return false;
  const v = val.trim().toUpperCase();
  if (v === 'NT') return true;
  return /^(\d{1,2}:)?\d{1,2}\.\d{1,3}$/.test(v);
}

function deriveCategory(dob) {
  if (!dob) return null;
  const yob     = new Date(dob).getFullYear();
  const compAge = TOURNAMENT_YEAR - yob;
  return CATEGORIES.find(c => compAge >= c.minAge && compAge <= c.maxAge) || null;
}

// Races switched on for this meet (Create a meet), or null for older
// meets saved before races were stored — those offer every race.
function offeredRaces() {
  const list = state.meet && state.meet.events_offered;
  return Array.isArray(list) && list.length ? new Set(list) : null;
}

function getFilteredEvents(gender, category) {
  const offered = offeredRaces();
  return EVENT_MASTER.filter(e => e.gender === gender && e.category === category && (!offered || offered.has(e.name)));
}

function countSelectedEvents() { return Object.keys(state.selectedEvents).length; }

function genderLabel(g) { return g === 'Girl' ? 'GIRLS' : 'BOYS'; }
function catLabel(g, c) { return `${genderLabel(g)} ${c}`; }

function formatDate(dateStr) {
  if (!dateStr) return '—';
  const [y, m, d] = dateStr.split('-');
  return `${d}/${m}/${y}`;
}

const escHtml = SF.esc;

// ─── DOM helpers ──────────────────────────────────────────────
const $  = id  => document.getElementById(id);
const $$ = sel => document.querySelectorAll(sel);

function show(id) { const e = $(id); if (e) e.style.display = ''; }
function hide(id) { const e = $(id); if (e) e.style.display = 'none'; }

function showError(el, msg) {
  clearError(el);
  el.classList.add('error');
  const div = document.createElement('div');
  div.className = 'field-error';
  div.dataset.errorFor = el.id;
  div.innerHTML = `<i class="fas fa-exclamation-circle"></i> ${msg}`;
  el.parentNode.insertBefore(div, el.nextSibling);
}

function clearError(el) {
  el.classList.remove('error');
  el.parentNode.querySelector(`[data-error-for="${el.id}"]`)?.remove();
}

function clearAllErrors() {
  $$('.field-error').forEach(e => e.remove());
  $$('.reg-input.error, .reg-select.error').forEach(e => e.classList.remove('error'));
}

// ─── Stepper ──────────────────────────────────────────────────
function updateStepper(step) {
  [1, 2, 3].forEach(n => {
    const el     = $(`step-indicator-${n}`);
    const circle = el.querySelector('.step-circle');
    el.classList.remove('active', 'completed');
    if (n < step)  { el.classList.add('completed'); circle.innerHTML = '<i class="fas fa-check"></i>'; }
    if (n === step){ el.classList.add('active');    circle.textContent = n; }
    if (n > step)  { circle.textContent = n; }
  });
  $$('.step-connector').forEach((c, i) => c.classList.toggle('completed', i + 1 < step));
}

function goToStep(n) {
  state.currentStep = n;
  ['1','2','3','Processing','Failed','Success'].forEach(s => {
    const el = $(`step${s}`);
    if (el) el.style.display = 'none';
  });
  const target = $(`step${n}`);
  if (target) {
    target.style.display = '';
    window.scrollTo({ top: target.getBoundingClientRect().top + window.scrollY - 80, behavior: 'smooth' });
  }
  updateStepper(n);
  if (n === 2) renderEventGrid();
  if (n === 3) renderCheckout();
}

// ─── STEP 1 ───────────────────────────────────────────────────
function initStep1() {
  $('dob').min = `${TOURNAMENT_YEAR - 15}-01-01`;
  $('dob').max = `${TOURNAMENT_YEAR - 8}-12-31`;

  $$('.gender-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      $$('.gender-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.swimmerData.gender = btn.dataset.gender;
      // Re-derive category label if DOB already set
      if ($('dob').value) onDobChange();
    });
  });

  $('dob').addEventListener('change', onDobChange);
  $('step1Next').addEventListener('click', validateStep1);
}

function onDobChange() {
  const dob = $('dob').value;
  hide('derivedMetrics'); hide('ineligibleMsg');
  if (!dob) return;
  const cat = deriveCategory(dob);
  const yob = new Date(dob).getFullYear();
  const age = TOURNAMENT_YEAR - yob;
  if (!cat) { show('ineligibleMsg'); return; }
  $('derivedYob').textContent      = yob;
  $('derivedAge').textContent      = age;
  $('derivedCategory').textContent = catLabel(state.swimmerData.gender, cat.label);
  show('derivedMetrics');
  Object.assign(state.swimmerData, { dob, yob, competitionAge: age, category: cat.label });
}

function validateStep1() {
  clearAllErrors();
  let ok = true;

  const name = $('fullName').value.trim();
  if (!name) { showError($('fullName'), 'Full name is required.'); ok = false; }

  const dob = $('dob').value;
  if (!dob) {
    showError($('dob'), 'Date of birth is required.'); ok = false;
  } else {
    const cat = deriveCategory(dob);
    if (!cat) { showError($('dob'), 'Age not within eligible range (U-10 to U-16).'); ok = false; }
    else {
      Object.assign(state.swimmerData, {
        dob, yob: new Date(dob).getFullYear(),
        competitionAge: TOURNAMENT_YEAR - new Date(dob).getFullYear(),
        category: cat.label,
      });
    }
  }

  // Indian mobile: 10 digits starting 6–9, saved as +91XXXXXXXXXX
  const phoneDigits = $('parentContact').value.replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');
  const phone = '+91' + phoneDigits;
  if (!phoneDigits) { showError($('parentContact'), 'Parent / Guardian mobile is required.'); ok = false; }
  else if (!/^[6-9]\d{9}$/.test(phoneDigits)) { showError($('parentContact'), 'Enter a 10-digit Indian mobile number, e.g. 98765 43210.'); ok = false; }

  // School OR Academy validation: At least ONE is mandatory ("any one is pakka")
  const school = $('schoolName')?.value.trim() || '';
  const academy = $('affiliatedAcademy')?.value || '';
  if (!school && !academy) {
    // One message, under the school box; the academy box is only outlined
    showError($('schoolName'), 'Enter the school or pick an academy. At least one is needed.');
    $('affiliatedAcademy').classList.add('error');
    ok = false;
  }

  if (!ok) return;

  Object.assign(state.swimmerData, {
    fullName: name, dob,
    serialNo: $('serialNo').value.trim(),
    parentContact: phone,
    schoolName: school,
    nationality: $('nationality')?.value || 'Indian',
    academy: academy,
    coach: $('assignedCoach')?.value || '',
    bloodGroup: $('bloodGroup')?.value || '',
    idRef: $('idRef')?.value.trim() || '',
  });

  // Reset downstream state
  state.selectedEvents = {};
  state.imSelected = false; state.imSeedTime = '';
  state.relaySelected = false;
  state.declarations = { 1:false, 2:false, 3:false, 4:false };

  goToStep(2);
}

// ─── STEP 2 ───────────────────────────────────────────────────
function renderEventGrid() {
  const { gender, category } = state.swimmerData;
  $('tagGender').textContent   = genderLabel(gender);
  $('tagCategory').textContent = `Age group ${category}`;

  const events = getFilteredEvents(gender, category);
  const list   = $('eventsList');
  list.innerHTML = events.length ? '' :
    `<div class="event-row"><span class="seed-placeholder-text">This meet has no individual races for ${escHtml(catLabel(gender, category))}.</span></div>`;

  // Individual Medley only when the meet offers it
  const offered = offeredRaces();
  const imOffered = !offered || offered.has('100m Individual Medley');
  if (!imOffered) { state.imSelected = false; state.imSeedTime = ''; }
  $('imSection').style.display = imOffered ? '' : 'none';
  $('imList').style.display    = imOffered ? '' : 'none';

  events.forEach(ev => {
    const isSelected  = !!state.selectedEvents[ev.id];
    const isCapped    = !isSelected && countSelectedEvents() >= MAX_INDIV_EVENTS;
    const savedSeed   = state.selectedEvents[ev.id]?.seedTime || '';
    const isNT        = savedSeed.toUpperCase() === 'NT';

    const row = document.createElement('div');
    row.className = ['event-row', isSelected ? 'selected-row' : '', isCapped ? 'disabled-row' : ''].join(' ').trim();
    row.dataset.eventId = ev.id;

    row.innerHTML = `
      <label class="event-check-label">
        <input type="checkbox" class="event-checkbox" data-event-id="${ev.id}"
               ${isSelected ? 'checked' : ''} ${isCapped ? 'disabled' : ''}>
        <span class="event-name">${ev.name}</span>
      </label>
      <div class="event-right">
        ${isCapped
          ? `<span class="disabled-reason">Max ${MAX_INDIV_EVENTS} events selected</span>`
          : isSelected
            ? `<div class="seed-time-group">
                 <input type="text" class="seed-input${isNT ? ' nt-mode' : ''}"
                        data-seed-for="${ev.id}" placeholder="e.g. 00:34.50 or NT"
                        maxlength="10" value="${escHtml(savedSeed)}">
               </div>`
            : `<span class="seed-placeholder-text">Select to enter seed time</span>`
        }
      </div>`;

    row.querySelector('.event-checkbox').addEventListener('change', e =>
      onEventCheck(ev.id, ev.name, e.target.checked));

    const seedInput = row.querySelector(`[data-seed-for="${ev.id}"]`);
    if (seedInput) {
      seedInput.addEventListener('input', () => onSeedInput(ev.id, seedInput));
      seedInput.addEventListener('blur',  () => onSeedBlur(ev.id, seedInput));
    }
    list.appendChild(row);
  });

  updateEventCounter();
  syncIMRow();
  syncRelayRow();
  updateStep2FeeSummary();
}

function onEventCheck(id, name, checked) {
  if (checked) {
    if (countSelectedEvents() >= MAX_INDIV_EVENTS) return;
    state.selectedEvents[id] = { name, seedTime: '' };
  } else {
    delete state.selectedEvents[id];
  }
  renderEventGrid();
}

function onSeedInput(id, input) {
  const v = input.value.trim().toUpperCase();
  input.classList.toggle('nt-mode', v === 'NT');
  if (state.selectedEvents[id]) state.selectedEvents[id].seedTime = input.value.trim();
}

function onSeedBlur(id, input) {
  if (input.value.trim().toUpperCase() === 'NT') {
    input.value = 'NT'; input.classList.add('nt-mode');
  }
  if (state.selectedEvents[id]) state.selectedEvents[id].seedTime = input.value.trim();
}

function updateEventCounter() {
  const n  = countSelectedEvents();
  const el = $('eventCounter');
  el.textContent = `${n} / ${MAX_INDIV_EVENTS} selected`;
  el.style.background = n === MAX_INDIV_EVENTS ? 'var(--primary)' : 'var(--accent-light)';
  el.style.color      = n === MAX_INDIV_EVENTS ? 'var(--white)'   : 'var(--primary)';
}

function syncIMRow() {
  const cb = $('imCheckbox');
  cb.checked = state.imSelected;
  if (state.imSelected) { show('imSeedGroup'); $('imSeedTime').value = state.imSeedTime; }
  else                  { hide('imSeedGroup'); }

  cb.onchange = () => {
    state.imSelected = cb.checked;
    cb.checked ? show('imSeedGroup') : hide('imSeedGroup');
  };
  $('imSeedTime').oninput = () => {
    state.imSeedTime = $('imSeedTime').value.trim();
    $('imSeedTime').classList.toggle('nt-mode', state.imSeedTime.toUpperCase() === 'NT');
  };
}

function syncRelayRow() {
  const cb = $('relayCheckbox');
  cb.checked = state.relaySelected;
  cb.onchange = () => {
    state.relaySelected = cb.checked;
    state.relaySelected ? show('relayFeeRow') : hide('relayFeeRow');
    updateStep2FeeSummary();
  };
}

function updateStep2FeeSummary() {
  $('totalAmount').textContent = formatCurrency(calcSubtotal());
  state.relaySelected ? show('relayFeeRow') : hide('relayFeeRow');
}

function validateStep2() {
  const errors = [];
  Object.entries(state.selectedEvents).forEach(([, ev]) => {
    if (!ev.seedTime) errors.push(`${ev.name} — seed time required`);
    else if (!isValidSeedTime(ev.seedTime)) errors.push(`${ev.name} — invalid time (use minutes:seconds.hundredths, e.g. 00:34.50, or NT)`);
  });
  if (state.imSelected) {
    const v = $('imSeedTime').value.trim();
    if (v && !isValidSeedTime(v)) errors.push('100m IM — invalid seed time format');
    else if (!v) { state.imSeedTime = 'NT'; }
  }
  if (errors.length) {
    notify('Check the seed times', `<ul style="margin:0;padding-left:18px;">${errors.map(e => `<li>${escHtml(e)}</li>`).join('')}</ul>`);
    return;
  }
  if (countSelectedEvents() === 0) {
    notify('Pick an event', '<p style="margin:0;">Select at least one individual event to continue.</p>');
    return;
  }
  if (countSelectedEvents() < MAX_INDIV_EVENTS) {
    $('subCapCount').textContent = countSelectedEvents();
    $('subCapMsg').innerHTML =
      `Your ${formatCurrency(BASE_FEE)} entry fee covers up to <strong>${MAX_INDIV_EVENTS}</strong> individual races. ` +
      `You've selected <strong>${countSelectedEvents()}</strong>. Proceed or add more?`;
    openModal('subCapModal');
    return;
  }
  goToStep(3);
}

// ─── STEP 3 — renderCheckout ──────────────────────────────────
function renderCheckout() {
  const d = state.swimmerData;

  /* ── A. Booking Summary ── */
  $('bsSwimmerName').textContent = d.fullName || '—';
  $('bsSwimmerMeta').innerHTML   =
    `${genderLabel(d.gender)} ${d.category}`;
  $('bsAcademy').innerHTML = `${d.academy ? escHtml(d.academy) : 'Unattached'}${d.schoolName ? '<br><span style="font-size:0.75rem;color:var(--gray);">School: ' + escHtml(d.schoolName) + '</span>' : ''}`;
  $('bsCoach').textContent   = d.coach   ? `Coach: ${d.coach}` : 'No coach';

  /* ── B. Itemized Cart ── */
  const eventEntries = Object.values(state.selectedEvents);
  let cartHtml = '';
  eventEntries.forEach((ev, i) => {
    const seed  = ev.seedTime || 'NT';
    const isNT  = seed.toUpperCase() === 'NT';
    cartHtml += `
      <div class="cart-event-row">
        <span class="cart-event-number">${i + 1}</span>
        <span class="cart-event-name">${escHtml(d.gender === 'Girl' ? 'Girls' : 'Boys')} ${escHtml(d.category)} ${escHtml(ev.name)}</span>
        <span class="cart-event-seed${isNT ? ' nt-seed' : ''}">
          <i class="fas fa-stopwatch"></i> Seed: ${escHtml(seed)}
        </span>
      </div>`;
  });

  if (state.imSelected) {
    const imSeed = state.imSeedTime || 'NT';
    const isNT   = imSeed.toUpperCase() === 'NT';
    cartHtml += `
      <div class="cart-event-row">
        <span class="cart-event-number">${eventEntries.length + 1}</span>
        <span class="cart-event-name">100m Individual Medley</span>
        <span class="cart-event-im-tag">IM — Included</span>
        <span class="cart-event-seed${isNT ? ' nt-seed' : ''}">
          <i class="fas fa-stopwatch"></i> Seed: ${escHtml(imSeed)}
        </span>
      </div>`;
  }

  if (!cartHtml) {
    cartHtml = `<div style="padding:14px 20px;color:var(--gray);font-size:0.85rem;">No individual events selected.</div>`;
  }

  $('cartEventsList').innerHTML = cartHtml;

  // Slots badge
  const slotsEl = $('cartSlotsBadge');
  if (slotsEl) slotsEl.textContent = `${eventEntries.length} of ${MAX_INDIV_EVENTS} events used`;
  if (slotsEl) slotsEl.classList.toggle('full', eventEntries.length === MAX_INDIV_EVENTS);

  // Relay row
  if (state.relaySelected) {
    $('cartRelaySub').textContent = `${genderLabel(d.gender)} 4×50m Relay`;
    show('cartRelayRow');
  } else {
    hide('cartRelayRow');
  }

  // Fee totals
  const subtotal   = calcSubtotal();
  const grandTotal = calcGrandTotal();
  $('cartSubtotal').textContent  = formatCurrency(subtotal);
  $('cartGrandTotal').textContent = formatCurrency(grandTotal);
  $('footerTotal').textContent    = formatCurrency(grandTotal);

  /* ── B2. Mandatory documents ── */
  syncDocs();

  /* ── C. Declarations — re-sync ── */
  syncDeclarations();

  /* ── D. Retry button ── */
  $('retryPayBtn').onclick = () => {
    hide('stepFailed');
    show('step3');
    $('step3').scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
}

// ─── Mandatory documents ─────────────────────────────────────
const DOC_UI = {
  age_proof  : { input: 'docAgeFile',         status: 'docAgeStatus',         btn: 'docAgeBtnText',         row: 'docRowAge' },
  undertaking: { input: 'docUndertakingFile', status: 'docUndertakingStatus', btn: 'docUndertakingBtnText', row: 'docRowUndertaking' },
};

function syncDocs() {
  Object.entries(DOC_UI).forEach(([kind, ui]) => {
    const input = $(ui.input);
    if (!input || input.dataset.bound) return;
    input.dataset.bound = '1';
    input.addEventListener('change', () => {
      const file = input.files && input.files[0];
      const err  = file && window.SwimDocs ? window.SwimDocs.check(file) : '';
      state.docFiles[kind] = file && !err ? file : null;
      renderDocStatus(kind, err);
      refreshDeclUI();
    });
  });
  loadDocsOnFile();
  Object.keys(DOC_UI).forEach(k => renderDocStatus(k));
}

// Age proof already uploaded for this swimmer (same account + name) can be reused
async function loadDocsOnFile() {
  state.docsOnFile.age_proof = null;
  const session = window.SwimAuth ? window.SwimAuth.getSession() : null;
  if (!window.sb || !session || !session.userId || !state.swimmerData.fullName) return;
  try {
    const { data } = await window.sb.from('swimmers').select('*')
      .eq('owner_id', session.userId).eq('full_name', state.swimmerData.fullName).maybeSingle();
    state.docsOnFile.age_proof = (data && data.age_proof_path) || null;
  } catch (_) {}
  renderDocStatus('age_proof');
  refreshDeclUI();
}

function renderDocStatus(kind, err) {
  const ui = DOC_UI[kind];
  const el = $(ui.status);
  if (!el) return;
  const file = state.docFiles[kind];
  const onFile = state.docsOnFile[kind];
  if (err) {
    el.className = 'doc-upload-status err';
    el.textContent = err;
  } else if (file) {
    el.className = 'doc-upload-status ok';
    el.textContent = `✓ ${file.name}`;
  } else if (onFile) {
    el.className = 'doc-upload-status ok';
    el.textContent = '✓ Already on file. Choose a file only to replace it.';
  } else {
    el.className = 'doc-upload-status';
    el.textContent = '';
  }
  $(ui.btn).textContent = file || onFile ? 'Replace' : 'Choose file';
  $(ui.row).classList.toggle('doc-missing', false);
}

const docReady = kind => !!(state.docFiles[kind] || state.docsOnFile[kind]);
const allDocsReady = () => Object.keys(DOC_UI).every(docReady);

// ─── Declaration State Machine (Rule 5.1) ────────────────────
function syncDeclarations() {
  // Attach listeners once (guard via dataset)
  $$('.decl-checkbox').forEach(cb => {
    if (cb.dataset.bound) return;
    cb.dataset.bound = '1';
    cb.addEventListener('change', onDeclChange);
  });

  // Restore any prior state
  Object.keys(state.declarations).forEach(k => {
    const cb = $(`decl${k}`);
    if (cb) cb.checked = state.declarations[k];
  });

  refreshDeclUI();
}

function onDeclChange(e) {
  const key = parseInt(e.target.dataset.decl);
  state.declarations[key] = e.target.checked;
  refreshDeclUI();
}

function refreshDeclUI() {
  const count  = Object.values(state.declarations).filter(Boolean).length;
  const allSet = count === 4;

  // Progress bar
  const docsMissing = Object.keys(DOC_UI).filter(k => !docReady(k)).length;
  $('declProgressText').textContent = `${count} of 4 declarations accepted` +
    (docsMissing ? ` · ${docsMissing} document${docsMissing === 1 ? '' : 's'} still to upload` : '');
  if ($('declProgressFill')) $('declProgressFill').style.width = `${count * 25}%`;

  // Gate the submit button: every declaration ticked AND both documents attached
  const ready = allSet && allDocsReady();
  const btn = $('confirmPay');
  btn.disabled = !ready;
  btn.classList.toggle('unlocked', ready);

  // Highlight unchecked declarations in amber when attempted
  $$('.declaration-item').forEach(item => {
    const cb  = item.querySelector('.decl-checkbox');
    const key = parseInt(cb.dataset.decl);
    item.classList.toggle('decl-pending', !state.declarations[key]);
  });
}

function allDeclarationsAccepted() {
  return Object.values(state.declarations).every(Boolean);
}

// ─── Payment Gateway State Engine (Rule 5.3) ─────────────────
function initiatePayment() {
  // Swimmer accounts need no approval. The registration itself is saved as
  // PENDING and goes to the Admin / Super Admin approval queue.
  if (!allDocsReady()) {
    Object.entries(DOC_UI).forEach(([kind, ui]) => {
      if (!docReady(kind)) $(ui.row).classList.add('doc-missing');
    });
    $('docsCard') && $('docsCard').scrollIntoView({ behavior:'smooth', block:'center' });
    return;
  }

  if (!allDeclarationsAccepted()) {
    // Flash unchecked boxes
    $$('.declaration-item').forEach(item => {
      const cb = item.querySelector('.decl-checkbox');
      if (!cb.checked) {
        item.style.background = '#fff3cd';
        setTimeout(() => { item.style.background = ''; }, 800);
      }
    });
    $('declarationsCard') && $('declarationsCard').scrollIntoView({ behavior:'smooth', block:'center' });
    return;
  }

  if (state.submitting) return;
  state.submitting = true;
  state.paymentState = 'processing';
  hide('step3');
  show('stepProcessing');
  window.scrollTo({ top: 0, behavior: 'smooth' });

  // No online payment yet: the registration is saved with payment pending
  state.bookingRefNo = generateBookingRef();
  saveRegistrationToDB()
    .then(handleSaveSuccess)
    .catch(e => {
      console.error('[SwimFest] registration save failed:', e);
      handlePaymentFailure(e.message);
    })
    .finally(() => { state.submitting = false; });
}

// ── SUCCESS ──
function handleSaveSuccess() {
  state.paymentState = 'saved';
  hide('stepProcessing');
  renderSuccessReceipt();
  show('stepSuccess');
  updateStepper(4);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ── Persist swimmer + booking + event_entries to Supabase ─────
// "00:39.20" → 39200 ms ("00:39.2" → 39200); NT → null
function seedTimeToMs(t) {
  if (!t || t.trim().toUpperCase() === 'NT') return null;
  // "00:34.50", "0:34.5", "34.50" and "00:34.505" (rounded to hundredths) all work
  const m = t.trim().match(/^(?:(\d{1,2}):)?(\d{1,2})\.(\d{1,3})$/);
  if (!m) return null;
  const hundredths = Math.round(parseInt(m[3].padEnd(3, '0')) / 10);
  return parseInt(m[1] || '0')*60000 + parseInt(m[2])*1000 + hundredths * 10;
}

function parseEventName(name) {
  // "50m Freestyle" → { distance:50, stroke:'Freestyle' }
  const m = name.match(/(\d+)m\s+(.+)/i);
  return m ? { distance: parseInt(m[1]), stroke: m[2] } : { distance: null, stroke: name };
}

// Optional details a database may not have columns for yet. If the API says one
// is missing, drop it and retry rather than failing the whole registration.
const OPTIONAL_SWIMMER_COLS = ['school_name', 'nationality', 'blood_group', 'id_ref', 'sfi_serial_no', 'academy_id'];

async function writeSwimmer(run, row) {
  row = { ...row };
  for (let i = 0; i <= OPTIONAL_SWIMMER_COLS.length; i++) {
    const res = await run(row);
    const m = res.error && /could not find the '([a-z_]+)' column/i.exec(res.error.message || '');
    if (!m || !OPTIONAL_SWIMMER_COLS.includes(m[1]) || !(m[1] in row)) return res;
    console.warn(`[SwimFest] swimmers.${m[1]} missing in the database; saved without it`);
    delete row[m[1]];
  }
  return run(row);
}

async function saveRegistrationToDB() {
  if (!window.sb) throw new Error('Not connected to the database. Refresh the page and try again.');
  const session = window.SwimAuth ? window.SwimAuth.getSession() : null;
  const userId  = session ? session.userId : null;
  if (!userId) throw new Error('Your sign-in has expired. Log in again, then register.');
  const tournamentId = state.meet && state.meet.tournament_id;
  if (!tournamentId) throw new Error('No meet selected. Go back and pick a meet.');
  const d = state.swimmerData;

  // 1. Resolve academy_id (optional)
  let academyId = null;
  if (d.academy) {
    try {
      const { data: ac } = await window.sb.from('academies')
        .select('academy_id').eq('academy_name', d.academy).maybeSingle();
      if (ac) academyId = ac.academy_id;
    } catch (_) {}
  }

  // 2. Upsert swimmer (find existing for this account+name, else create)
  let swimmerId = null;
  try {
    let existing = null;
    if (userId) {
      const { data } = await window.sb.from('swimmers')
        .select('*').eq('owner_id', userId).eq('full_name', d.fullName).maybeSingle();
      existing = data;
    }
    if (existing) {
      swimmerId = existing.swimmer_id;
      const { error: upErr } = await writeSwimmer(row => window.sb.from('swimmers').update(row).eq('swimmer_id', swimmerId), {
        gender: d.gender, date_of_birth: d.dob, category: d.category,
        sfi_serial_no: d.serialNo || null, parent_name: d.fullName,
        parent_phone: d.parentContact, parent_email: session ? session.email : null,
        academy_id: academyId, school_name: d.schoolName || null,
        nationality: d.nationality || 'Indian', blood_group: d.bloodGroup || null,
        id_ref: d.idRef || null,
      });
      if (upErr) throw upErr;
    } else {
      // The swimmer account needs no approval; this registration does (see bookings)
      const { data, error } = await writeSwimmer(row => window.sb.from('swimmers').insert(row).select('*').single(), {
        owner_id: userId,
        full_name: d.fullName, gender: d.gender, date_of_birth: d.dob,
        category: d.category, sfi_serial_no: d.serialNo || null,
        parent_name: d.fullName, parent_phone: d.parentContact,
        parent_email: session ? session.email : null, academy_id: academyId,
        school_name: d.schoolName || null, nationality: d.nationality || 'Indian',
        blood_group: d.bloodGroup || null, id_ref: d.idRef || null,
      });
      if (error) throw error;
      swimmerId = data.swimmer_id;
    }
  } catch (e) { throw new Error('Could not save the swimmer\'s details: ' + e.message); }

  // 2b. Upload the mandatory documents and record them on the swimmer
  try {
    const docUpdate = {};
    for (const kind of Object.keys(DOC_UI)) {
      const file = state.docFiles[kind];
      if (file) docUpdate[window.SwimDocs.KINDS[kind].col] = await window.SwimDocs.upload(file, userId, swimmerId, kind);
      else if (!state.docsOnFile[kind]) throw new Error(`${window.SwimDocs.KINDS[kind].label} is missing.`);
    }
    if (Object.keys(docUpdate).length) {
      const { error } = await window.sb.from('swimmers').update(docUpdate).eq('swimmer_id', swimmerId);
      if (error) throw error;
      if (docUpdate.age_proof_path) state.docsOnFile.age_proof = docUpdate.age_proof_path;
    }
  } catch (e) { throw new Error('Could not upload the documents: ' + e.message); }

  // 3. One registration per swimmer per meet. A declined one can be replaced
  //    by a corrected registration (its races are removed with it).
  const { data: dupe } = await window.sb.from('bookings')
    .select('*').eq('tournament_id', tournamentId).eq('swimmer_id', swimmerId).limit(1);
  if (dupe && dupe.length) {
    if (dupe[0].approval_status !== 'REJECTED') throw new Error(`${d.fullName} is already registered for this meet.`);
    const { error: delErr } = await window.sb.from('bookings').delete().eq('booking_id', dupe[0].booking_id);
    if (delErr) throw new Error('Could not replace the declined registration: ' + delErr.message);
  }

  // 4. Create booking
  let bookingId = null;
  try {
    const { data, error } = await window.sb.from('bookings').insert({
      tournament_id: tournamentId, swimmer_id: swimmerId, booked_by: userId,
      base_fee: BASE_FEE, relay_fee: state.relaySelected ? RELAY_FEE : 0,
      platform_fee: PLATFORM_FEE, total_amount: calcGrandTotal(),
      relay_selected: state.relaySelected, im_selected: state.imSelected,
      payment_status: 'PENDING', payment_ref: null,
      booking_ref: state.bookingRefNo,
    }).select('*').single();
    if (error) throw error;
    bookingId = data.booking_id;
    // Parent registrations start PENDING until an Admin / Super Admin approves.
    // (No column yet means the database doesn't track approval.)
    state.bookingApproval = data.approval_status || 'APPROVED';
  } catch (e) { throw new Error('Could not save the registration: ' + e.message); }

  // 5. Insert event entries
  const rows = [];
  Object.values(state.selectedEvents).forEach(ev => {
    const p = parseEventName(ev.name);
    rows.push({
      booking_id: bookingId, swimmer_id: swimmerId, tournament_id: tournamentId,
      event_name: ev.name, stroke: p.stroke, distance: p.distance,
      category: d.category, gender: d.gender,
      seed_time_ms: seedTimeToMs(ev.seedTime), is_relay: false, is_im: false,
    });
  });
  if (state.imSelected) {
    rows.push({
      booking_id: bookingId, swimmer_id: swimmerId, tournament_id: tournamentId,
      event_name: '100m Individual Medley', stroke: 'Medley', distance: 100,
      category: d.category, gender: d.gender,
      seed_time_ms: seedTimeToMs(state.imSeedTime), is_relay: false, is_im: true,
    });
  }
  if (state.relaySelected) {
    rows.push({
      booking_id: bookingId, swimmer_id: swimmerId, tournament_id: tournamentId,
      event_name: '4×50m Freestyle Relay', stroke: 'Freestyle', distance: 50,
      category: d.category, gender: d.gender,
      seed_time_ms: null, is_relay: true, is_im: false,
    });
  }
  if (rows.length) {
    const { error } = await window.sb.from('event_entries').insert(rows);
    if (error) {
      // Don't leave a booking with no races behind
      await window.sb.from('bookings').delete().eq('booking_id', bookingId);
      throw new Error('Could not save the races: ' + error.message);
    }
  }

  console.info(`[SwimFest] Registration saved ✓ swimmer=${swimmerId} booking=${bookingId} entries=${rows.length}`);
}

// ── FAILURE callback ──
function handlePaymentFailure(reason) {
  state.paymentState = 'failed';
  hide('stepProcessing');
  $('failureReason').textContent = reason || 'Payment could not be processed. Please try again.';
  show('stepFailed');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ─── Success Receipt (Rule 5.4) ───────────────────────────────
function renderSuccessReceipt() {
  const d    = state.swimmerData;
  const ref  = state.bookingRefNo;
  const grand = calcGrandTotal();

  // Banner: say plainly that the entry is waiting for approval, and where to see the decision
  const pending = state.bookingApproval === 'PENDING';
  const title = document.querySelector('#stepSuccess .success-banner-title');
  if (title) title.textContent = pending ? 'Sent for approval' : 'Registration received';
  let note = $('successPendingNote');
  if (pending && !note && title) {
    note = document.createElement('p');
    note.id = 'successPendingNote';
    note.className = 'success-banner-sub';
    title.parentNode.appendChild(note);
  }
  if (note) {
    note.innerHTML = pending
      ? 'The organisers will check the documents. Once approved, you\'ll get an email and can pay to confirm the entry under <a href="profile.html#registrations" style="color:inherit;font-weight:700;text-decoration:underline;">My registrations</a> on your profile. Nothing is charged until then.'
      : '';
    note.style.display = pending ? '' : 'none';
  }
  $('successRefNo').textContent = ref;
  $('receiptRef').textContent   = ref;

  // Swimmer details grid
  const swimmerFields = [
    { label: 'Full Name',       value: d.fullName },
    { label: 'Category',        value: catLabel(d.gender, d.category) },
    { label: 'Date of Birth',   value: formatDate(d.dob) },
    { label: 'Parent Contact',  value: d.parentContact },
    { label: 'School',          value: d.schoolName || '—' },
    { label: 'Academy',         value: d.academy    || 'None / Unattached' },
    { label: 'Nationality',     value: d.nationality || 'Indian' },
    { label: 'Blood Group',     value: d.bloodGroup || '—' },
    { label: 'Serial / ID No.', value: d.serialNo || d.idRef || '—' },
    { label: 'Coach',           value: d.coach      || 'No coach' },
  ];
  $('receiptSwimmerDetails').innerHTML = swimmerFields.map(f => `
    <div class="receipt-field">
      <div class="receipt-field-label">${f.label}</div>
      <div class="receipt-field-value">${escHtml(f.value)}</div>
    </div>`).join('');

  // Tournament details
  const tourFields = [
    { label: 'Tournament', value: state.tournamentName || TOURNAMENT_NAME },
    { label: 'Venue',      value: state.tournamentVenue || TOURNAMENT_VENUE },
    { label: 'Dates',      value: state.tournamentDates || TOURNAMENT_DATES },
    { label: 'Entries close', value: state.regCloseDate || REG_CLOSE_DATE },
  ];
  $('receiptTournamentDetails').innerHTML = tourFields.map(f => `
    <div class="receipt-field">
      <div class="receipt-field-label">${f.label}</div>
      <div class="receipt-field-value">${escHtml(f.value)}</div>
    </div>`).join('');

  // Events list
  const evEntries = Object.values(state.selectedEvents);
  let evHtml = '';
  evEntries.forEach((ev, i) => {
    const seed = ev.seedTime || 'NT';
    evHtml += `
      <div class="receipt-event-row">
        <span class="receipt-event-num">${i + 1}</span>
        <span class="receipt-event-name">
          ${escHtml(d.gender === 'Girl' ? 'Girls' : 'Boys')} ${escHtml(d.category)} ${escHtml(ev.name)}
        </span>
        <span class="receipt-event-seed">${escHtml(seed)}</span>
      </div>`;
  });
  if (state.imSelected) {
    const imSeed = state.imSeedTime || 'NT';
    evHtml += `
      <div class="receipt-event-row">
        <span class="receipt-event-num">${evEntries.length + 1}</span>
        <span class="receipt-event-name">100m Individual Medley (IM)</span>
        <span class="receipt-event-seed">${escHtml(imSeed)}</span>
      </div>`;
  }
  if (state.relaySelected) {
    evHtml += `
      <div class="receipt-event-row">
        <span class="receipt-event-num" style="background:var(--warning)">R</span>
        <span class="receipt-event-name">4×50m Freestyle Relay Entry</span>
        <span class="receipt-event-seed" style="background:#fff3cd;color:#856404;">Add-on</span>
      </div>`;
  }
  $('receiptEventsList').innerHTML = evHtml || '<div style="padding:10px 20px;color:var(--gray);font-size:0.84rem;">—</div>';

  // Fee summary
  const subtotal = calcSubtotal();
  let feeHtml = `
    <div class="receipt-fee-row">
      <span>Entry fee (up to ${MAX_INDIV_EVENTS} races)</span>
      <span>${formatCurrency(BASE_FEE)}</span>
    </div>`;
  if (state.relaySelected) {
    feeHtml += `
    <div class="receipt-fee-row">
      <span>Relay (${genderLabel(d.gender)} 4×50m)</span>
      <span>${formatCurrency(RELAY_FEE)}</span>
    </div>`;
  }
  feeHtml += `
    <div class="receipt-fee-row">
      <span>Subtotal</span>
      <span>${formatCurrency(subtotal)}</span>
    </div>${PLATFORM_FEE ? `
    <div class="receipt-fee-row">
      <span>Platform fee (incl. GST)</span>
      <span>${formatCurrency(PLATFORM_FEE)}</span>
    </div>` : ''}
    <div class="receipt-fee-row receipt-fee-total">
      <span>Total to pay</span>
      <span>${formatCurrency(grand)}</span>
    </div>`;
  $('receiptFeeSummary').innerHTML = feeHtml;

  // How to pay depends on the meet's payment option
  $('payNoteText').textContent = isOfflineMeet()
    ? 'The host collects entry fees for this meet. Pay them directly (cash, bank transfer or UPI) and keep this booking reference.'
    : 'What happens next: 1) the organizer checks the entry and documents, 2) we email you when it is approved, 3) pay online from My profile (Razorpay: UPI, card or net banking) to confirm the place. Keep this booking reference.';
}

// Exposed for print button in HTML
function printReceipt() {
  window.print();
}

// ─── Sub-cap Modal ────────────────────────────────────────────
function openModal(id) {
  const m = $(id);
  if (!m) return;
  m.classList.add('active');
  m.style.display = 'flex';
}

function closeModal(id) {
  const m = $(id);
  if (!m) return;
  m.classList.remove('active');
  m.style.display = 'none';
}

function initSubCapModal() {
  $('subCapClose').addEventListener('click',   () => closeModal('subCapModal'));
  $('subCapGoBack').addEventListener('click',  () => closeModal('subCapModal'));
  $('subCapProceed').addEventListener('click', () => { closeModal('subCapModal'); goToStep(3); });
  $('subCapModal').addEventListener('click',   e => { if (e.target === $('subCapModal')) closeModal('subCapModal'); });
}

// ─── Nav Buttons ──────────────────────────────────────────────
function initNavButtons() {
  $('step2Back').addEventListener('click', () => goToStep(1));
  $('step2Next').addEventListener('click', validateStep2);
  $('step3Back').addEventListener('click', () => goToStep(2));
  $('confirmPay').addEventListener('click', initiatePayment);
}

// ─── The meet being registered for ───────────────────────────
function isOfflineMeet() {
  return !!(state.meet && state.meet.gateway_option === 'OPTION_B_NO_GATEWAY');
}

function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Why entries are closed, or '' when the meet is open
function closedReason(meet) {
  if (!meet) return 'That meet could not be found.';
  if (meet.status !== 'PUBLISHED') return `Entries for ${meet.title} are closed.`;
  const deadline = meet.registration_deadline ? String(meet.registration_deadline).slice(0, 10) : null;
  if (deadline && deadline < todayIso()) return `Entries for ${meet.title} closed on ${fmtPickDate(deadline)}.`;
  return '';
}

function applyMeet(meet) {
  state.meet            = meet;
  state.tournamentName  = meet.title;
  state.tournamentVenue = [meet.venue_name, meet.city].filter(Boolean).join(', ') || '—';
  state.tournamentDates = `${fmtPickDate(meet.start_date)} – ${fmtPickDate(meet.end_date)}`;
  state.regCloseDate    = meet.registration_deadline ? fmtPickDate(meet.registration_deadline) : '—';

  if (meet.start_date) TOURNAMENT_YEAR = new Date(meet.start_date).getFullYear();
  BASE_FEE     = meet.reg_fee_amount   != null ? Number(meet.reg_fee_amount)   : 800;
  RELAY_FEE    = meet.relay_add_on_fee != null ? Number(meet.relay_add_on_fee) : 300;
  PLATFORM_FEE = isOfflineMeet() ? 0 : (meet.platform_fee != null ? Number(meet.platform_fee) : 50);
  MAX_INDIV_EVENTS = Number(meet.max_individual_events) > 0 ? Number(meet.max_individual_events) : 3;
  document.querySelectorAll('.capN').forEach(el => { el.textContent = MAX_INDIV_EVENTS; });

  $('tournamentName').textContent = meet.title;
  const metaEl = document.querySelector('.reg-tour-meta');
  if (metaEl) {
    metaEl.innerHTML = `<span><i class="fas fa-map-marker-alt"></i> ${escHtml(state.tournamentVenue)}</span><span><i class="fas fa-calendar-alt"></i> ${escHtml(state.tournamentDates)}</span>`;
  }
  renderFeeLabels();
}

// Fill every fee shown on the page from the meet's fees
function renderFeeLabels() {
  const set = (id, v) => { const e = $(id); if (e) e.textContent = v; };
  set('pkgFee',      formatCurrency(BASE_FEE));
  set('relayFeeTag', RELAY_FEE ? `+ ${formatCurrency(RELAY_FEE)} per team` : 'No extra fee');
  set('sumBaseFee',  formatCurrency(BASE_FEE));
  set('sumRelayFee', formatCurrency(RELAY_FEE));
  set('cartBaseFee', formatCurrency(BASE_FEE));
  set('cartRelayFee', formatCurrency(RELAY_FEE));
  set('cartPlatformFee', formatCurrency(PLATFORM_FEE));
  const platformRow = $('cartPlatformFee') && $('cartPlatformFee').closest('.cart-fee-row');
  if (platformRow) platformRow.style.display = PLATFORM_FEE ? '' : 'none';
  const offered = offeredRaces();
  const imNote = $('pkgImNote');
  if (imNote) imNote.style.display = !offered || offered.has('100m Individual Medley') ? '' : 'none';
}

// ?t=<tournament_id> (preferred) or the older ?tournament=<title>
async function loadMeetFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const id     = params.get('t');
  const title  = params.get('tournament');
  if (!id && !title) return { requested: false };
  if (!window.sb) return { requested: true, meet: null };
  let q = window.sb.from('tournaments').select('*');
  q = id ? q.eq('tournament_id', id)
         : q.eq('title', title).order('start_date', { ascending: false });
  const { data, error } = await q.limit(5);
  if (error) console.warn('[SwimFest] meet load:', error.message);
  const rows = data || [];
  // A title can match several meets; prefer one that is open for entries
  const meet = rows.find(m => !closedReason(m)) || rows[0] || null;
  return { requested: true, meet };
}

// ─── Tournament Picker (when no tournament pre-selected) ──────
function fmtPickDate(d) {
  if (!d) return '';
  return new Date(d).toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'numeric' });
}

async function showTournamentPicker(notice) {
  const picker = $('tournamentPicker');
  const wrap   = $('wizardWrap');
  picker.style.display = '';
  wrap.style.display   = 'none';

  const grid = $('pickerGrid');
  let list = [];

  if (window.sb) {
    try {
      const { data } = await window.sb.from('tournaments')
        .select('*').eq('status', 'PUBLISHED').order('start_date');
      // Only meets still taking entries
      if (data) list = data.filter(t => !closedReason(t));
    } catch (e) { console.warn('[SwimFest] picker load:', e.message); }
  }

  // "Host an Event" CTA card — always shown at the end of the picker
  const hostCardHtml = `
    <div class="reg-pick-card reg-pick-host" id="pickerHostCard">
      <div class="reg-pick-poster reg-pick-host-poster"><i class="fas fa-plus-circle"></i></div>
      <div class="reg-pick-body">
        <span class="reg-pick-status" style="background:#fff4e5;color:#b45309;">Organiser</span>
        <div class="reg-pick-name">Host Your Own Event</div>
        <div class="reg-pick-meta">
          <p><i class="fas fa-building"></i> Create &amp; manage your own swimming meet</p>
          <p><i class="fas fa-info-circle"></i> Sign in as an organizer to get started</p>
        </div>
        <button class="reg-pick-btn" style="background:var(--secondary,#063e91);">Host an Event <i class="fas fa-arrow-right"></i></button>
      </div>
    </div>`;

  const noticeHtml = notice
    ? `<div class="reg-picker-empty" style="grid-column:1/-1;"><i class="fas fa-circle-info"></i> ${escHtml(notice)} Pick another meet below.</div>`
    : '';
  if (!list.length) {
    grid.innerHTML = noticeHtml + `<div class="reg-picker-empty">
      <i class="fas fa-calendar-times"></i>
      No open tournaments right now. Check back soon!</div>` + hostCardHtml;
  } else {
    grid.innerHTML = noticeHtml + list.map((t, i) => `
    <div class="reg-pick-card" data-id="${escHtml(t.tournament_id)}">
      <div class="reg-pick-poster t${i % 4}"><i class="fas fa-trophy"></i></div>
      <div class="reg-pick-body">
        <span class="reg-pick-status">Entries Open</span>
        <div class="reg-pick-name">${escHtml(t.title)}</div>
        <div class="reg-pick-meta">
          <p><i class="fas fa-map-marker-alt"></i> ${escHtml(t.venue_name)}, ${escHtml(t.city)}</p>
          <p><i class="fas fa-calendar-alt"></i> ${fmtPickDate(t.start_date)} – ${fmtPickDate(t.end_date)}</p>
          <p><i class="fas fa-rupee-sign"></i> ₹${Number(t.reg_fee_amount ?? 800).toLocaleString('en-IN')} entry fee</p>
        </div>
        <button class="reg-pick-btn">Register for this <i class="fas fa-arrow-right"></i></button>
      </div>
    </div>`).join('') + hostCardHtml;
  }

  // Tournament card click → choose tournament and start wizard
  grid.querySelectorAll('.reg-pick-card[data-id]').forEach(card => {
    card.addEventListener('click', () => {
      const meet = list.find(t => t.tournament_id === card.dataset.id);
      if (meet) chooseTournament(meet);
    });
  });

  // Host card click → create-event flow (login-gated)
  const host = document.getElementById('pickerHostCard');
  if (host) host.addEventListener('click', () => {
    const loggedIn = window.SwimAuth && window.SwimAuth.isLoggedIn();
    window.location.href = loggedIn ? 'orgcreate.html' : 'login.html?returnTo=orgcreate.html&reason=login_required';
  });
}

function chooseTournament(meet) {
  applyMeet(meet);
  // Came via the picker → back buttons return to the picker
  setBackTargets('picker');
  $('tournamentPicker').style.display = 'none';
  $('wizardWrap').style.display = '';
  startWizard();
}

// ── Configure the two "back" links based on entry path ────────
function setBackTargets(mode) {
  const top   = $('backTop');
  const step1 = $('backStep1');
  if (mode === 'event') {
    // Came from the event details page → return there
    const evUrl = state.meet ? `event.html?id=${encodeURIComponent(state.meet.tournament_id)}` : 'event.html';
    if (top)   { top.setAttribute('href', evUrl);   top.innerHTML   = '<i class="fas fa-arrow-left"></i> Back to meet'; }
    if (step1) { step1.setAttribute('href', evUrl); step1.innerHTML = '<i class="fas fa-arrow-left"></i> Back to meet'; }
  } else {
    // Came via the tournament picker (hero banner / generic register)
    // → return to the picker instead of a specific event page
    if (top)   { top.setAttribute('href', '#'); top.innerHTML = '<i class="fas fa-arrow-left"></i> Change meet'; top.onclick = backToPicker; }
    if (step1) { step1.setAttribute('href', '#'); step1.innerHTML = '<i class="fas fa-arrow-left"></i> Change meet'; step1.onclick = backToPicker; }
  }
}

function backToPicker(e) {
  if (e) e.preventDefault();
  $('wizardWrap').style.display = 'none';
  showTournamentPicker();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ─── Rule 6.2: Dynamic Academy & Coach Dropdowns ─────────────
// Reads from window.SWIMFEST_ACADEMIES / window.SWIMFEST_COACHES
// populated by academy.js which is loaded first.

let ACADEMIES_CACHE = [];
let COACHES_CACHE   = [];

async function populateAcademyDropdown() {
  const sel = $('affiliatedAcademy');
  if (!sel) return;

  if (window.sb) {
    try {
      const { data: acs } = await window.sb.from('academies')
        .select('academy_id, academy_name, city').eq('status','APPROVED_ACTIVE').order('academy_name');
      if (acs) ACADEMIES_CACHE = acs;
      const { data: cs } = await window.sb.from('coaches')
        .select('coach_id, full_name, designation, academy_id').eq('status','APPROVED_ACTIVE');
      if (cs) COACHES_CACHE = cs;
    } catch (e) { console.warn('[SwimFest] academy/coach load:', e.message); }
  }

  ACADEMIES_CACHE.forEach(a => {
    const opt = document.createElement('option');
    opt.value = a.academy_name;
    opt.dataset.id = a.academy_id;
    opt.textContent = `${a.academy_name} (${a.city})`;
    sel.appendChild(opt);
  });
}

function populateCoachDropdown(academyName) {
  const sel = $('assignedCoach');
  sel.innerHTML = '<option value="">None / Self-Coached</option>';
  if (!academyName) return;

  const academy = ACADEMIES_CACHE.find(a => a.academy_name === academyName);
  if (!academy) return;

  const linked = COACHES_CACHE.filter(c => c.academy_id === academy.academy_id);
  linked.forEach(c => {
    const opt = document.createElement('option');
    opt.value = c.full_name;
    opt.textContent = `${c.full_name} — ${c.designation}`;
    sel.appendChild(opt);
  });
  if (linked.length === 1) sel.value = linked[0].full_name;
}

async function initAcademyCoachLinking() {
  // Filling in either one clears the "at least one" error on both
  // (attached once, before the academy list loads)
  const school = $('schoolName'), academy = $('affiliatedAcademy');
  if (!school.dataset.pairBound) {
    school.dataset.pairBound = '1';
    const clearSchoolAcademy = () => { clearError(school); clearError(academy); };
    school.addEventListener('input', clearSchoolAcademy);
    academy.addEventListener('change', clearSchoolAcademy);
  }

  await populateAcademyDropdown();
  $('affiliatedAcademy').addEventListener('change', function () {
    populateCoachDropdown(this.value);
    state.swimmerData.coach   = '';
    state.swimmerData.academy = this.value;
  });
}

// ─── Wizard init (runs once a tournament is chosen) ───────────
let wizardStarted = false;
function startWizard() {
  renderFeeLabels();
  if (wizardStarted) { goToStep(1); return; }   // switching meets restarts at step 1
  wizardStarted = true;
  const session = window.SwimAuth ? window.SwimAuth.getSession() : null;
  prefillFromSession(session);
  initStep1();
  initAcademyCoachLinking();
  initSubCapModal();
  initNavButtons();
  updateStepper(1);
}

// ─── Bootstrap ────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  // ── AUTH GUARD: must be logged in to register for a tournament ──
  const session = window.SwimAuth && window.SwimAuth.requireLogin();
  if (!session) return; // redirected to login — stop initializing

  const params = new URLSearchParams(window.location.search);
  const from = params.get('from');   // 'event' when coming from a details page

  loadMeetFromUrl().then(({ requested, meet }) => {
    const reason = requested ? closedReason(meet) : '';
    if (requested && !reason) {
      // A specific open meet was passed in the URL → go straight to the wizard.
      // Back button behaviour depends on where they came from.
      applyMeet(meet);
      setBackTargets(from === 'event' ? 'event' : 'picker');
      $('tournamentPicker').style.display = 'none';
      $('wizardWrap').style.display = '';
      startWizard();
    } else {
      // No meet, or its entries are closed → pick an open meet first
      showTournamentPicker(reason);
    }
  });
});

// ─── Prefill Step 1 from logged-in session ────────────────────
function prefillFromSession(session) {
  if (!session) return;
  // Only prefill for swimmer/parent accounts
  const nameEl  = document.getElementById('fullName');
  const phoneEl = document.getElementById('parentContact');
  // The swimmer's name is never pre-filled from the account: the account
  // usually belongs to the parent, and a parent's name in the heat sheet
  // has to be corrected by hand later.
  void nameEl;
  if (phoneEl && !phoneEl.value && session.phone) {
    phoneEl.value = String(session.phone).replace(/[^\d]/g, '').replace(/^(91|0)(?=\d{10}$)/, '');
  }
}
