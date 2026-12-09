/* ============================================================
   SwimFest — Super Admin → Logs   salogs.js
   Two ways to read everything that happened:
     Events  one card per meet: its details, entry numbers and
             the full timeline of what was done to it, with an
             Edit button that changes the meet in place.
     People  one card per person: role, contact, sign-ins and
             devices, and every action they took.
   Sources: system_audit_logs (staff actions, registrations and,
   with backend/db/activity_logs.sql, sign-ups, new meets, status
   changes and payments), login_logs (sign-ins), tournaments,
   bookings and profiles. Loaded after superadmin.js and uses its
   ALL_MEETS, histKind(), IS_OWNER and showToast().
   ============================================================ */
'use strict';

(function () {
  const $ = id => document.getElementById(id);
  const esc = SF.esc;
  const PAGE = 24;
  const ROLE_WORD = { swimmer: 'Parent / swimmer', organizer: 'Organizer', event_manager: 'Admin', super_admin: 'Super Admin' };
  const STATUS_WORD = {
    DRAFT: 'Draft', PENDING_APPROVAL: 'Waiting for approval', PUBLISHED: 'Published', CLOSED: 'Entries closed', LOCKED: 'Player list locked',
    CLOSURE_REQUESTED: 'Closure requested', COMPLETED: 'Completed', REJECTED_DRAFT: 'Sent back', WITHDRAWN: 'Withdrawn',
  };
  const STATUS_TONE = { PUBLISHED: 'ok', COMPLETED: 'info', LOCKED: 'info', PENDING_APPROVAL: 'warn', CLOSURE_REQUESTED: 'warn', REJECTED_DRAFT: 'bad', WITHDRAWN: 'bad' };

  let VIEW = 'events', SHOWN = PAGE, seq = 0, loaded = false;
  let AUDIT = [], LOGINS = [], MEETS = [], PEOPLE = {}, BOOK = {}, EVENT_CARDS = [], USER_CARDS = [];
  const OPEN = new Set();       // cards whose full timeline is open

  // ── Helpers ────────────────────────────────────────────────
  const when = d => new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: 'numeric', minute: '2-digit' });
  const day = d => d ? SF.fmt.date(d) : '—';
  const initials = s => String(s || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase() || '?';
  function deviceOf(ua) {
    ua = String(ua || '');
    if (!ua) return '';
    const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung Internet'
      : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
    const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad|iPod/.test(ua) ? 'iPhone / iPad' : /Windows/.test(ua) ? 'Windows'
      : /Mac OS X/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
    return os ? `${browser} on ${os}` : browser;
  }
  const EXTRA_KIND = {
    MEET_CREATED: ['Created the meet', 'meets'], MEET_STATUS_CHANGED: ['Meet status changed', 'meets'], MEET_EDITED: ['Edited the meet', 'meets'],
    USER_SIGNED_UP: ['Created an account', 'team'], PAYMENT_RECEIVED: ['Paid an entry fee', 'approvals'], SWIMMER_ADDED: ['Added a swimmer', 'entries'],
  };
  function kindOf(l) {
    if (EXTRA_KIND[l.action_type]) return EXTRA_KIND[l.action_type];
    return typeof window.histKind === 'function' ? window.histKind(l) : [String(l.action_type || 'Activity'), 'meets'];
  }
  const personName = id => (id && PEOPLE[id] && (PEOPLE[id].full_name || PEOPLE[id].email)) || (id ? 'Unknown person' : 'System');

  // Which meet an audit entry belongs to: by id, or by the "Meet title: …" prefix staff notes use
  function meetOf(l, byTitle) {
    if (l.target_entity === 'TOURNAMENT' && l.target_entity_id) return String(l.target_entity_id);
    const notes = String(l.notes || '');
    const m = /^(.+?)(?::| · )/.exec(notes);
    if (m && byTitle[m[1].trim().toLowerCase()]) return byTitle[m[1].trim().toLowerCase()];
    return null;
  }

  // ── Load ───────────────────────────────────────────────────
  async function load() {
    if (!window.sb || !$('lgGrid')) return;
    const my = ++seq;
    const days = Number($('lgRange').value) || 30;
    const since = new Date(Date.now() - days * 864e5).toISOString();
    $('lgGrid').innerHTML = '<p class="sf-sub">Loading…</p>';
    $('lgMore').hidden = true;
    try {
      const meetsP = (typeof ALL_MEETS !== 'undefined' && ALL_MEETS.length) ? Promise.resolve(ALL_MEETS)
        : window.sb.from('tournaments').select('*').order('start_date', { ascending: false }).then(r => r.data || []);
      const auditP = SF.db.fetchAll(() => window.sb.from('system_audit_logs')
        .select('log_id, admin_id, action_type, target_entity, target_entity_id, notes, created_at, ip_address')
        .gte('created_at', since).order('created_at', { ascending: false }));
      const loginP = SF.db.fetchAll(() => window.sb.from('login_logs').select('*')
        .gte('logged_in_at', since).order('logged_in_at', { ascending: false })).catch(() => []);
      const bookP = SF.db.fetchAll(() => window.sb.from('bookings')
        .select('booking_id, tournament_id, approval_status, payment_status').order('booking_id')).catch(() =>
        SF.db.fetchAll(() => window.sb.from('bookings').select('booking_id, tournament_id, payment_status').order('booking_id')).catch(() => []));
      const [meets, audit, logins, books] = await Promise.all([meetsP, auditP, loginP, bookP]);
      if (my !== seq) return;
      MEETS = meets; AUDIT = audit; LOGINS = logins;

      BOOK = {};
      books.forEach(b => {
        const k = String(b.tournament_id);
        const c = BOOK[k] || (BOOK[k] = { total: 0, approved: 0, pending: 0, paid: 0 });
        c.total++;
        if (b.approval_status === 'APPROVED') c.approved++;
        if (b.approval_status === 'PENDING') c.pending++;
        if (b.payment_status === 'PAID') c.paid++;
      });

      // Everyone we need a name for
      const ids = new Set();
      AUDIT.forEach(l => l.admin_id && ids.add(l.admin_id));
      LOGINS.forEach(l => l.user_id && ids.add(l.user_id));
      MEETS.forEach(m => m.created_by && ids.add(m.created_by));
      const missing = [...ids].filter(id => !PEOPLE[id]);
      if (missing.length) {
        const ps = await SF.db.inChunks(missing, chunk => window.sb.from('profiles').select('*').in('id', chunk)).catch(() => []);
        ps.forEach(p => { PEOPLE[p.id] = { ...p }; });
      }
      LOGINS.forEach(l => {
        if (!l.user_id) return;
        const p = PEOPLE[l.user_id] || (PEOPLE[l.user_id] = { id: l.user_id });
        if (!p.email && l.email) p.email = l.email;
        if (!p.full_name && l.full_name) p.full_name = l.full_name;
        if (!p.role && l.role) p.role = l.role;
      });
      if (my !== seq) return;
      build();
      loaded = true;
      render();
    } catch (e) {
      if (my !== seq) return;
      $('lgGrid').innerHTML = `<div class="sf-note sf-note-bad" role="alert">Couldn't load logs: ${esc(e.message || e)}</div>`;
    }
  }

  // ── Build the cards' data ──────────────────────────────────
  function build() {
    const byTitle = {};
    MEETS.forEach(m => { if (m.title) byTitle[m.title.trim().toLowerCase()] = String(m.tournament_id); });

    // Events
    const perMeet = {};
    AUDIT.forEach(l => {
      const id = meetOf(l, byTitle);
      if (!id) return;
      (perMeet[id] || (perMeet[id] = [])).push(l);
    });
    Object.values(perMeet).forEach(list => list.sort((x, y) => String(y.created_at).localeCompare(String(x.created_at))));
    EVENT_CARDS = MEETS.map(m => {
      const id = String(m.tournament_id);
      const logs = perMeet[id] || [];
      return { m, id, logs, last: logs[0] ? logs[0].created_at : (m.created_at || m.start_date) };
    }).sort((a, b) => (b.logs.length ? 1 : 0) - (a.logs.length ? 1 : 0) || String(b.last).localeCompare(String(a.last)));

    // People: anyone who signed in or did something in the period
    const per = {};
    const get = id => per[id] || (per[id] = { id, logins: [], actions: [] });
    LOGINS.forEach(l => { if (l.user_id) get(l.user_id).logins.push(l); });
    AUDIT.forEach(l => { if (l.admin_id) get(l.admin_id).actions.push(l); });
    USER_CARDS = Object.values(per).map(u => {
      const p = PEOPLE[u.id] || {};
      const last = [u.logins[0] && u.logins[0].logged_in_at, u.actions[0] && u.actions[0].created_at].filter(Boolean).sort().pop();
      const devices = [...new Set(u.logins.map(l => deviceOf(l.user_agent)).filter(Boolean))];
      return { ...u, p, last, devices };
    }).sort((a, b) => String(b.last).localeCompare(String(a.last)));
  }

  // ── Render ─────────────────────────────────────────────────
  function filtered() {
    const q = SF.norm($('lgSearch').value);
    if (VIEW === 'events') {
      return EVENT_CARDS.filter(c => !q || SF.norm(`${c.m.title} ${c.m.city} ${c.m.venue_name} ${c.m.host_organization || ''} ${personName(c.m.created_by)}`).includes(q));
    }
    const role = $('lgRole').value;
    return USER_CARDS.filter(c => (!role || c.p.role === role)
      && (!q || SF.norm(`${c.p.full_name || ''} ${c.p.email || ''} ${c.p.phone || ''}`).includes(q)));
  }

  function render() {
    if (!loaded) return;
    const rows = filtered();
    const word = VIEW === 'events' ? ['event', 'events'] : ['person', 'people'];
    $('lgCount').textContent = `${rows.length} ${rows.length === 1 ? word[0] : word[1]}`;
    if (!rows.length) {
      $('lgGrid').innerHTML = `<p class="sf-sub">${VIEW === 'events' ? 'No events match.' : 'Nobody signed in or did anything in this period.'}</p>`;
      $('lgMore').hidden = true;
      return;
    }
    $('lgGrid').innerHTML = rows.slice(0, SHOWN).map(VIEW === 'events' ? eventCard : userCard).join('');
    $('lgMore').hidden = rows.length <= SHOWN;
  }

  function timeline(items, key) {
    if (!items.length) return '<p class="lg-empty-tl">No activity in this period.</p>';
    const open = OPEN.has(key);
    const list = open ? items : items.slice(0, 4);
    return `<ol class="lg-timeline">${list.map(it => `
        <li data-kind="${esc(it.kind)}"><span class="lg-tl-when"><time datetime="${esc(it.at)}">${esc(when(it.at))}</time></span>
          <span class="lg-tl-what">${esc(it.what)}</span>${it.sub ? `<span class="lg-tl-sub">${esc(it.sub)}</span>` : ''}</li>`).join('')}</ol>
      ${items.length > 4 ? `<button type="button" class="lg-more" data-lg-toggle="${esc(key)}" aria-expanded="${open}">${open ? 'Show less' : `Show all ${items.length}`}</button>` : ''}`;
  }

  function eventCard(c) {
    const m = c.m, b = BOOK[c.id] || { total: 0, approved: 0, pending: 0, paid: 0 };
    const tone = STATUS_TONE[m.status] || '';
    const items = c.logs.map(l => {
      const [what, kind] = kindOf(l);
      const who = personName(l.admin_id);
      return { at: l.created_at, what: `${what} · ${who}`, sub: l.notes || '', kind: /REJECT|DENIED|WITHDRAW|REMOVED/.test(l.action_type) ? 'bad' : kind };
    });
    const tid = encodeURIComponent(c.id);
    return `
      <article class="lg-card" aria-labelledby="lgE-${esc(c.id)}">
        <div class="lg-card-top">
          <div class="lg-thumb">${m.poster_url ? `<img src="${esc(m.poster_url)}" alt="" loading="lazy">` : esc(initials(m.title))}</div>
          <div>
            <h3 class="lg-title" id="lgE-${esc(c.id)}">${esc(m.title)}</h3>
            <p class="lg-meta"><span><i class="fas fa-calendar-alt"></i> ${esc(day(m.start_date))}${m.end_date && m.end_date !== m.start_date ? ' – ' + esc(day(m.end_date)) : ''}</span>
              <span><i class="fas fa-map-marker-alt"></i> ${esc([m.city, m.state].filter(Boolean).join(', ') || '—')}</span>
              <span><i class="fas fa-user"></i> ${esc(m.host_organization || personName(m.created_by))}</span></p>
          </div>
          <span class="sf-badge${tone ? ' sf-badge-' + tone : ''}">${esc(STATUS_WORD[m.status] || m.status || '—')}</span>
        </div>
        <div class="lg-nums">
          <span class="lg-num"><b>${b.total}</b> entries</span>
          <span class="lg-num"><b>${b.approved}</b> approved</span>
          ${b.pending ? `<span class="lg-num"><b>${b.pending}</b> waiting</span>` : ''}
          <span class="lg-num"><b>${b.paid}</b> paid</span>
          <span class="lg-num"><b>${c.logs.length}</b> log entr${c.logs.length === 1 ? 'y' : 'ies'}</span>
        </div>
        ${timeline(items, 'e:' + c.id)}
        <div class="lg-foot">
          <button type="button" class="sf-btn sf-btn-primary sf-btn-sm" data-lg-edit="${esc(c.id)}"><i class="fas fa-pen"></i> Edit event</button>
          <a class="sf-btn sf-btn-sm" href="meetreview.html?t=${tid}"><i class="fas fa-clipboard-check"></i> Review</a>
          <a class="sf-btn sf-btn-sm" href="event.html?id=${tid}" target="_blank" rel="noopener"><i class="fas fa-external-link-alt"></i> Public page</a>
          <a class="sf-btn sf-btn-sm sf-btn-quiet" href="saoverride.html"><i class="fas fa-gavel"></i> Override</a>
        </div>
      </article>`;
  }

  function userCard(c) {
    const p = c.p;
    const items = [
      ...c.logins.map(l => ({ at: l.logged_in_at, what: 'Signed in', sub: [deviceOf(l.user_agent), l.ip_address ? `IP ${l.ip_address}` : ''].filter(Boolean).join(' · '), kind: 'signin' })),
      ...c.actions.map(l => { const [what, kind] = kindOf(l); return { at: l.created_at, what, sub: l.notes || '', kind: /REJECT|DENIED|WITHDRAW|REMOVED/.test(l.action_type) ? 'bad' : kind }; }),
    ].sort((a, b) => String(b.at).localeCompare(String(a.at)));
    const name = p.full_name || p.email || 'Unknown person';
    return `
      <article class="lg-card" aria-labelledby="lgU-${esc(c.id)}">
        <div class="lg-card-top">
          <div class="lg-thumb is-person">${esc(initials(name))}</div>
          <div>
            <h3 class="lg-title" id="lgU-${esc(c.id)}">${esc(name)}</h3>
            <p class="lg-meta">${p.email ? `<span><i class="fas fa-envelope"></i> ${esc(p.email)}</span>` : ''}
              ${p.phone ? `<span><i class="fas fa-phone"></i> ${esc(p.phone)}</span>` : ''}
              ${p.created_at ? `<span>Joined ${esc(day(p.created_at))}</span>` : ''}</p>
          </div>
          <span class="sf-badge sf-badge-info">${esc(ROLE_WORD[p.role] || p.role || 'Unknown role')}</span>
        </div>
        <div class="lg-nums">
          <span class="lg-num"><b>${c.logins.length}</b> sign-in${c.logins.length === 1 ? '' : 's'}</span>
          <span class="lg-num"><b>${c.actions.length}</b> action${c.actions.length === 1 ? '' : 's'}</span>
          ${c.last ? `<span class="lg-num">Last seen <b>${esc(when(c.last))}</b></span>` : ''}
          ${c.devices.length ? `<span class="lg-num">${esc(c.devices.slice(0, 2).join(', '))}${c.devices.length > 2 ? ` +${c.devices.length - 2}` : ''}</span>` : ''}
        </div>
        ${timeline(items, 'u:' + c.id)}
        <div class="lg-foot">
          <button type="button" class="sf-btn sf-btn-sm" data-lg-edit-user="${esc(c.id)}"><i class="fas fa-pen"></i> Edit details</button>
          ${(typeof IS_OWNER !== 'undefined' && IS_OWNER) ? '<a class="sf-btn sf-btn-sm sf-btn-quiet" href="#team"><i class="fas fa-user-shield"></i> Change role</a>' : ''}
        </div>
      </article>`;
  }

  // ── Edit an event ──────────────────────────────────────────
  const EDIT_FIELDS = [
    ['title', 'Meet name', 'text', true], ['host_organization', 'Hosted by', 'text'],
    ['venue_name', 'Venue', 'text'], ['city', 'City', 'text'],
    ['start_date', 'First day', 'date'], ['end_date', 'Last day', 'date'],
    ['registration_deadline', 'Entries close on', 'date'], ['max_individual_events', 'Most races per swimmer', 'number'],
    ['reg_fee_amount', 'Entry fee (₹)', 'number'], ['relay_add_on_fee', 'Relay fee (₹)', 'number'],
  ];
  let editDlg = null, EDITING = null;

  function ensureEditDialog() {
    if (editDlg) return editDlg;
    editDlg = document.createElement('dialog');
    editDlg.className = 'sf-dialog sf-dialog-wide';
    editDlg.setAttribute('aria-labelledby', 'lgEditTitle');
    editDlg.innerHTML = `
      <form method="dialog" id="lgEditForm" novalidate>
        <div class="sf-dialog-head"><h2 class="sf-dialog-title" id="lgEditTitle">Edit event</h2>
          <button type="button" class="sf-close" data-lg-cancel aria-label="Close"><i class="fas fa-times"></i></button></div>
        <div class="sf-dialog-body">
          <div class="lg-form" id="lgEditFields"></div>
          <label class="sf-field is-wide" style="margin-top:12px;flex-direction:row;align-items:center;gap:10px">
            <input type="checkbox" id="lgF_allow_swim_up"> <span class="sf-label">Allow swim-up (swimmers may enter the next older age group)</span></label>
          <div class="sf-field" style="margin-top:14px">
            <label class="sf-label" for="lgEditReason">Why are you changing it? <span class="sf-hint">(saved in the log)</span></label>
            <textarea id="lgEditReason" class="sf-input" rows="2" maxlength="500" style="padding:10px 12px" placeholder="e.g. Organizer asked to move the deadline by two days"></textarea>
          </div>
          <p class="sf-err" id="lgEditErr" role="alert"></p>
        </div>
        <div class="sf-dialog-foot">
          <button type="button" class="sf-btn" data-lg-cancel>Cancel</button>
          <button type="submit" class="sf-btn sf-btn-primary" id="lgEditSave"><i class="fas fa-check"></i> Save changes</button>
        </div>
      </form>`;
    document.body.appendChild(editDlg);
    editDlg.addEventListener('click', e => { if (e.target.closest('[data-lg-cancel]')) editDlg.close(); });
    editDlg.querySelector('form').addEventListener('submit', e => { e.preventDefault(); saveEvent(); });
    return editDlg;
  }

  function openEdit(id) {
    const m = MEETS.find(x => String(x.tournament_id) === String(id));
    if (!m) return;
    EDITING = m;
    const d = ensureEditDialog();
    d.querySelector('#lgEditTitle').textContent = `Edit ${m.title}`;
    d.querySelector('#lgEditFields').innerHTML = EDIT_FIELDS.map(([k, label, type, wide]) => {
      let v = m[k] ?? '';
      if (type === 'date' && v) v = String(v).slice(0, 10);
      return `<div class="sf-field${wide ? ' is-wide' : ''}"><label class="sf-label" for="lgF_${k}">${esc(label)}</label>
        <input class="sf-input" id="lgF_${k}" type="${type}" value="${esc(v)}"${type === 'number' ? ' min="0" step="1" inputmode="numeric"' : ''}></div>`;
    }).join('');
    d.querySelector('#lgF_allow_swim_up').checked = !!m.allow_swim_up;
    d.querySelector('#lgEditReason').value = '';
    d.querySelector('#lgEditErr').textContent = '';
    d.showModal();
    d.querySelector('#lgF_title').focus();
  }

  async function saveEvent() {
    const m = EDITING, d = editDlg;
    const err = d.querySelector('#lgEditErr');
    err.textContent = '';
    const patch = {}, changed = [];
    EDIT_FIELDS.forEach(([k, label, type]) => {
      const raw = d.querySelector('#lgF_' + k).value.trim();
      let v = raw === '' ? null : type === 'number' ? Number(raw) : raw;
      let old = m[k] ?? null;
      if (type === 'date' && old) old = String(old).slice(0, 10);
      if (type === 'number' && old != null) old = Number(old);
      if (String(v ?? '') !== String(old ?? '')) { patch[k] = v; changed.push(`${label}: ${old ?? '—'} → ${v ?? '—'}`); }
    });
    const swim = d.querySelector('#lgF_allow_swim_up').checked;
    if (swim !== !!m.allow_swim_up) { patch.allow_swim_up = swim; changed.push(`Swim-up: ${m.allow_swim_up ? 'on' : 'off'} → ${swim ? 'on' : 'off'}`); }

    if (!changed.length) { err.textContent = 'Nothing has changed.'; return; }
    if ('title' in patch && !patch.title) { err.textContent = 'The meet needs a name.'; return; }
    const sd = patch.start_date ?? (m.start_date && String(m.start_date).slice(0, 10));
    const ed = patch.end_date ?? (m.end_date && String(m.end_date).slice(0, 10));
    if (!sd || !ed) { err.textContent = 'First and last day are required.'; return; }
    if (ed < sd) { err.textContent = 'The last day can\'t be before the first day.'; return; }
    const dl = 'registration_deadline' in patch ? patch.registration_deadline : (m.registration_deadline && String(m.registration_deadline).slice(0, 10));
    if (dl && dl > sd) { err.textContent = 'Entries must close on or before the first day.'; return; }
    if (['reg_fee_amount', 'relay_add_on_fee', 'max_individual_events'].some(k => k in patch && patch[k] != null && (!Number.isFinite(patch[k]) || patch[k] < 0))) {
      err.textContent = 'Fees and race limits must be zero or more.'; return;
    }
    if ('max_individual_events' in patch && !(patch.max_individual_events >= 1)) { err.textContent = 'Allow at least 1 race per swimmer.'; return; }
    const reason = d.querySelector('#lgEditReason').value.trim();
    if (!reason) { err.textContent = 'Write a short reason. It is saved in the log.'; d.querySelector('#lgEditReason').focus(); return; }

    const btn = d.querySelector('#lgEditSave');
    btn.disabled = true;
    try {
      // Save only if nobody else saved this meet since it was loaded (row_version)
      let q = window.sb.from('tournaments').update(patch).eq('tournament_id', m.tournament_id);
      if (m.row_version != null) q = q.eq('row_version', m.row_version);
      const { data, error } = await q.select();
      if (error) throw error;
      if (!data || !data.length) { err.textContent = 'Someone else changed this meet a moment ago. Close this, reload the page and try again.'; return; }
      Object.assign(m, data[0]);
      const note = `${m.title}: ${changed.join('; ')}. Reason: ${reason}`;
      if (window.SwimGov) await window.SwimGov.audit('MEET_EDITED', 'TOURNAMENT', m.tournament_id, note);
      else await window.sb.from('system_audit_logs').insert({ action_type: 'MEET_EDITED', target_entity: 'TOURNAMENT', target_entity_id: String(m.tournament_id), notes: note });
      d.close();
      SF.toast('Event saved. The change is in its log.', 'success');
      if (typeof renderAllMeets === 'function') try { renderAllMeets(); } catch (_) {}
      load();
    } catch (e) {
      err.textContent = `Couldn't save: ${e.message || e}`;
    } finally { btn.disabled = false; }
  }

  // ── Edit a person's name / phone ───────────────────────────
  let userDlg = null, EDIT_USER = null;
  function openUserEdit(id) {
    const p = PEOPLE[id];
    if (!p) return;
    EDIT_USER = p;
    if (!userDlg) {
      userDlg = document.createElement('dialog');
      userDlg.className = 'sf-dialog';
      userDlg.setAttribute('aria-labelledby', 'lgUserTitle');
      userDlg.innerHTML = `
        <form method="dialog" novalidate>
          <div class="sf-dialog-head"><h2 class="sf-dialog-title" id="lgUserTitle">Edit details</h2>
            <button type="button" class="sf-close" data-lg-cancel aria-label="Close"><i class="fas fa-times"></i></button></div>
          <div class="sf-dialog-body" style="display:grid;gap:12px">
            <div class="sf-field"><label class="sf-label" for="lgU_name">Full name</label><input class="sf-input" id="lgU_name" autocomplete="off"></div>
            <div class="sf-field"><label class="sf-label" for="lgU_phone">Mobile number</label>
              <div class="sf-phone"><span class="sf-phone-cc" aria-hidden="true">+91</span><input class="sf-input" id="lgU_phone" inputmode="numeric" maxlength="14"></div></div>
            <p class="sf-hint" id="lgU_note"></p>
            <p class="sf-err" id="lgU_err" role="alert"></p>
          </div>
          <div class="sf-dialog-foot"><button type="button" class="sf-btn" data-lg-cancel>Cancel</button>
            <button type="submit" class="sf-btn sf-btn-primary"><i class="fas fa-check"></i> Save</button></div>
        </form>`;
      document.body.appendChild(userDlg);
      userDlg.addEventListener('click', e => { if (e.target.closest('[data-lg-cancel]')) userDlg.close(); });
      userDlg.querySelector('form').addEventListener('submit', e => { e.preventDefault(); saveUser(); });
    }
    userDlg.querySelector('#lgU_name').value = p.full_name || '';
    userDlg.querySelector('#lgU_phone').value = String(p.phone || '').replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');
    userDlg.querySelector('#lgU_note').textContent = `${p.email || ''}${p.email ? ' · ' : ''}${ROLE_WORD[p.role] || ''}. Roles are changed in Team.`;
    userDlg.querySelector('#lgU_err').textContent = '';
    userDlg.showModal();
  }

  async function saveUser() {
    const p = EDIT_USER, err = userDlg.querySelector('#lgU_err');
    const name = userDlg.querySelector('#lgU_name').value.trim();
    const digits = userDlg.querySelector('#lgU_phone').value.replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');
    if (!name) { err.textContent = 'Name is required.'; return; }
    if (digits && !/^[6-9]\d{9}$/.test(digits)) { err.textContent = 'Enter a 10-digit Indian mobile number.'; return; }
    const patch = { full_name: name, phone: digits ? '+91' + digits : null };
    const { data, error } = await window.sb.from('profiles').update(patch).eq('id', p.id).select();
    if (error) { err.textContent = `Couldn't save: ${error.message}`; return; }
    if (!data || !data.length) { err.textContent = 'Not saved: your account isn\'t allowed to change this person.'; return; }
    const changes = [];
    if ((p.full_name || '') !== name) changes.push(`name ${p.full_name || '—'} → ${name}`);
    if ((p.phone || '') !== (patch.phone || '')) changes.push(`phone ${p.phone || '—'} → ${patch.phone || '—'}`);
    Object.assign(p, patch);
    if (changes.length && window.SwimGov) window.SwimGov.audit('PROFILE_EDITED', 'PROFILE', p.id, `${name}: ${changes.join('; ')}`);
    userDlg.close();
    SF.toast('Details saved.', 'success');
    build(); render();
  }

  // ── CSV ────────────────────────────────────────────────────
  function exportCsv() {
    if (VIEW === 'events') {
      const rows = [['Event', 'Status', 'First day', 'Last day', 'City', 'Entries', 'Approved', 'Paid', 'When', 'Who', 'What happened', 'Details']];
      filtered().forEach(c => {
        const b = BOOK[c.id] || {};
        const base = [c.m.title, STATUS_WORD[c.m.status] || c.m.status, c.m.start_date, c.m.end_date, c.m.city, b.total || 0, b.approved || 0, b.paid || 0];
        if (!c.logs.length) rows.push([...base, '', '', '', '']);
        c.logs.forEach(l => rows.push([...base, l.created_at, personName(l.admin_id), kindOf(l)[0], l.notes || '']));
      });
      SF.csv.download('SwimFest_event_logs.csv', rows);
    } else {
      const rows = [['Name', 'Email', 'Phone', 'Role', 'When', 'What happened', 'Details', 'Device', 'IP address']];
      filtered().forEach(c => {
        const base = [c.p.full_name || '', c.p.email || '', c.p.phone || '', ROLE_WORD[c.p.role] || c.p.role || ''];
        c.logins.forEach(l => rows.push([...base, l.logged_in_at, 'Signed in', '', deviceOf(l.user_agent), l.ip_address || '']));
        c.actions.forEach(l => rows.push([...base, l.created_at, kindOf(l)[0], l.notes || '', '', l.ip_address || '']));
      });
      SF.csv.download('SwimFest_people_logs.csv', rows);
    }
    SF.toast('Logs downloaded.', 'success');
  }

  // ── Wire up ────────────────────────────────────────────────
  function setView(v) {
    VIEW = v; SHOWN = PAGE;
    document.querySelectorAll('[data-lg-view]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.lgView === v)));
    $('lgRole').hidden = v !== 'users';
    $('lgSearch').placeholder = v === 'events' ? 'Search events, cities or organizers' : 'Search by name, email or phone';
    render();
  }

  document.addEventListener('DOMContentLoaded', () => {
    if (!$('lgGrid')) return;
    document.querySelectorAll('[data-lg-view]').forEach(b => b.addEventListener('click', () => setView(b.dataset.lgView)));
    $('lgSearch').addEventListener('input', SF.debounce(() => { SHOWN = PAGE; render(); }, 150));
    $('lgRole').addEventListener('change', () => { SHOWN = PAGE; render(); });
    $('lgRange').addEventListener('change', load);
    $('lgExport').addEventListener('click', exportCsv);
    $('lgMore').addEventListener('click', () => { SHOWN += PAGE; render(); });
    $('lgGrid').addEventListener('click', e => {
      const t = e.target.closest('[data-lg-toggle]');
      if (t) { const k = t.dataset.lgToggle; OPEN.has(k) ? OPEN.delete(k) : OPEN.add(k); render(); return; }
      const ed = e.target.closest('[data-lg-edit]');
      if (ed) { openEdit(ed.dataset.lgEdit); return; }
      const eu = e.target.closest('[data-lg-edit-user]');
      if (eu) openUserEdit(eu.dataset.lgEditUser);
    });
    setView('events');
    if (location.hash === '#logs') load();
  });

  window.SALogs = { load };
})();
