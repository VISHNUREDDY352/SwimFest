/* ============================================================
   SwimFest — Review a meet request   meetreview.js
   Opened from Super Admin → Approvals (Internal / Third-party meets,
   Sent back) as meetreview.html?t=<tournament id>. Shows everything
   the host submitted, who they are, a few automatic checks and the
   meet's history, then lets the super admin approve or send it back.
   ============================================================ */
'use strict';

(function () {
  const $ = id => document.getElementById(id);
  const esc = SF.esc;
  const TID = new URLSearchParams(location.search).get('t') || '';
  let MEET = null;

  // ── Formatting ──────────────────────────────────────────────
  const day = d => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || ''));
    return m ? new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }) : '';
  };
  const when = d => d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—';
  const money = n => (n == null || n === '' ? '—' : '₹' + Number(n).toLocaleString('en-IN'));
  const yesNo = v => (v ? 'Yes' : 'No');
  const dateOnly = d => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || ''));
    return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
  };

  const STATUS = {
    PENDING_APPROVAL: ['Waiting for your approval', 'mr-pill-wait'],
    PENDING:          ['Waiting for your approval', 'mr-pill-wait'],
    REJECTED_DRAFT:   ['Sent back to the host', 'mr-pill-back'],
    DRAFT:            ['Draft (not submitted)', 'mr-pill-draft'],
    PUBLISHED:        ['Published · registration open', 'ac-pill-live'],
  };
  const ROLE_WORD = { swimmer: 'Parent / swimmer', organizer: 'Organizer', event_manager: 'Admin', super_admin: 'Super Admin' };
  const AUDIT_WORD = {
    EVENT_APPROVED: 'Approved and published', EVENT_REJECTED: 'Sent back', MEET_CLOSED: 'Closed',
    MEET_REOPENED: 'Reopened', MEET_ADMINS_CHANGED: 'Admins changed', REGISTRATION_SUBMITTED: 'New registration',
    REGISTRATION_APPROVED: 'Entry approved', REGISTRATION_REJECTED: 'Entry declined',
  };

  const list = rows => `<dl class="mr-list">${rows.filter(Boolean).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join('')}</dl>`;
  const card = (title, sub, inner, cls = '') => `
    <section class="ac-card ${cls}">
      <div class="ac-card-head"><div><h2 class="ac-card-title">${esc(title)}</h2>${sub ? `<p class="ac-card-sub">${esc(sub)}</p>` : ''}</div></div>
      ${inner}
    </section>`;

  // ── Load everything about the meet ──────────────────────────
  async function load() {
    if (!/^[0-9a-f-]{36}$/i.test(TID)) return fail('No meet was chosen. Go back to Approvals and open a meet.');
    if (!window.sb) return fail('Not connected to the database. Refresh the page.');
    const { data: t, error } = await window.sb.from('tournaments').select('*').eq('tournament_id', TID).maybeSingle();
    if (error) return fail('Could not load the meet: ' + error.message);
    if (!t) return fail('This meet no longer exists.');
    MEET = t;

    const [prof, org, audit, entries] = await Promise.all([
      t.created_by ? window.sb.from('profiles').select('full_name, phone, role').eq('id', t.created_by).maybeSingle() : { data: null },
      t.created_by ? window.sb.from('organizer_directory').select('*').eq('owner_id', t.created_by).maybeSingle() : { data: null },
      window.sb.from('system_audit_logs').select('action_type, notes, created_at, admin_id')
        .eq('target_entity_id', TID).order('created_at', { ascending: false }).limit(30),
      window.sb.from('event_entries').select('entry_id', { count: 'exact', head: true }).eq('tournament_id', TID),
    ]);

    // Names of the staff in the meet's history
    const ids = [...new Set((audit.data || []).map(a => a.admin_id).filter(Boolean))];
    const names = {};
    if (ids.length) {
      const { data } = await window.sb.from('profiles').select('id, full_name').in('id', ids);
      (data || []).forEach(p => { names[p.id] = p.full_name || 'Someone'; });
    }

    // Other meets this host has run on SwimFest (experience at a glance)
    let otherMeets = [];
    if (t.created_by) {
      const { data } = await window.sb.from('tournaments').select('tournament_id, title, status, start_date')
        .eq('created_by', t.created_by).neq('tournament_id', TID).order('start_date', { ascending: false }).limit(10);
      otherMeets = data || [];
    }

    render(t, prof.data, org.data, audit.data || [], names, entries.count || 0, otherMeets);
  }

  function fail(msg) {
    $('mrBody').innerHTML = `<section class="ac-card"><div class="mr-empty">${esc(msg)}</div></section>`;
  }

  // ── Automatic checks: things worth a second look ────────────
  function checks(t, org) {
    const out = [];
    const ok = (m) => out.push(['ok', 'check-circle', m]);
    const warn = (m) => out.push(['warn', 'triangle-exclamation', m]);
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const start = dateOnly(t.start_date), end = dateOnly(t.end_date), close = dateOnly(t.registration_deadline);

    if (!start || !end) warn('Start or end date is missing.');
    else if (end < start) warn('The end date is before the start date.');
    else if (start < today) warn('The meet starts in the past.');
    else ok(`Dates look fine (${Math.round((end - start) / 864e5) + 1} day${end - start ? 's' : ''}).`);

    if (!close) warn('No registration closing date. Entries stay open until the meet starts.');
    else if (start && close > start) warn('Registration closes after the meet starts.');
    else if (close < today) warn('The registration closing date has already passed.');
    else ok(`Registration closes ${day(t.registration_deadline)}.`);

    const races = Array.isArray(t.events_offered) ? t.events_offered : [];
    if (!races.length) warn('No race list saved, so every race for every age group is open (older meet format).');
    else ok(`${races.length} race${races.length === 1 ? '' : 's'} offered.`);

    if (!t.venue_name || !t.city) warn('Venue or city is missing.');
    else ok('Venue and city are filled in.');

    if (t.reg_fee_amount == null || Number(t.reg_fee_amount) <= 0) warn('The entry fee is zero or missing.');
    else ok(`Entry fee ${money(t.reg_fee_amount)}.`);

    if (!t.poster_url) warn('No poster uploaded (optional, but the meet page looks bare without one).');

    if (t.gateway_option === 'OPTION_B_NO_GATEWAY') warn('Fees are collected offline by the host. The ₹5,000 software fee can\'t be paid online yet.');

    if (org) {
      if (org.status === 'APPROVED_ACTIVE') ok(`The host organization "${org.org_name}" is verified.`);
      else warn(`The host organization "${org.org_name}" is not verified yet (${String(org.status || 'pending').toLowerCase().replace(/_/g, ' ')}).`);
    }
    return out;
  }

  // Races grouped by stroke: "Freestyle: 25m 50m 100m"
  function racesHtml(t) {
    const races = Array.isArray(t.events_offered) ? t.events_offered : [];
    if (!races.length) return '<div class="mr-empty">No race list saved: every race for every age group is open.</div>';
    const byStroke = {};
    races.forEach(r => {
      const m = /^(\d+)m\s+(.+)$/.exec(String(r));
      const stroke = m ? m[2] : 'Other';
      (byStroke[stroke] = byStroke[stroke] || []).push(m ? `${m[1]}m` : String(r));
    });
    return `<div class="mr-races">${Object.entries(byStroke).map(([s, ds]) =>
      `<div class="mr-race-row"><b>${esc(s)}</b><div>${ds.map(d => `<span class="mr-chip">${esc(d)}</span>`).join('')}</div></div>`).join('')}</div>`;
  }

  function render(t, prof, org, audit, names, entryCount, otherMeets) {
    document.title = `Review: ${t.title || 'meet'} — SwimFest`;
    const [stLabel, stCls] = STATUS[t.status] || [String(t.status || '').replace(/_/g, ' ').toLowerCase(), 'mr-pill-draft'];
    const pending = t.status === 'PENDING_APPROVAL' || t.status === 'PENDING';
    const pools = Array.isArray(t.pool_lengths) && t.pool_lengths.length ? t.pool_lengths.join(' + ') : (t.pool_length || '—');
    const online = t.gateway_option === 'OPTION_A_PLATFORM_GATEWAY';
    const isStaffHost = prof && ['event_manager', 'super_admin'].includes(prof.role);

    const head = `
      <section class="ac-card">
        <div style="padding:1.25rem;">
          <div class="mr-hero">
            ${t.poster_url ? `<a href="${esc(t.poster_url)}" target="_blank" rel="noopener"><img class="mr-poster" src="${esc(t.poster_url)}" alt="Poster for ${esc(t.title)}"></a>`
                           : '<div class="mr-poster-none">No poster uploaded</div>'}
            <div style="min-width:0;flex:1;">
              <span class="ac-pill ${stCls}">${esc(stLabel)}</span>
              <span class="ac-pill" style="background:#e0f2fe;color:#075985;margin-left:0.375rem;">${isStaffHost ? 'Internal meet' : 'Third-party meet'}</span>
              <h1 class="ac-page-title" style="margin:0.625rem 0 0;">${esc(t.title || 'Untitled meet')}</h1>
              <div class="mr-meta">
                <span><i class="fas fa-building"></i> ${esc(t.host_organization || 'Host not given')}</span>
                <span><i class="fas fa-calendar-alt"></i> ${esc([day(t.start_date), day(t.end_date)].filter(Boolean).join(' – ') || 'Dates not set')}</span>
                <span><i class="fas fa-map-marker-alt"></i> ${esc([t.venue_name, t.city, t.state].filter(Boolean).join(', ') || 'Venue not set')}</span>
              </div>
              <div class="mr-meta"><span><i class="fas fa-paper-plane"></i> Submitted ${esc(when(t.created_at))}</span></div>
              <div class="mr-actions" id="mrActions" style="margin-top:1rem;">
                ${pending ? `
                  <button type="button" class="ac-btn mr-btn-approve" id="mrApprove"><i class="fas fa-check"></i> Approve &amp; publish</button>
                  <button type="button" class="ac-btn mr-btn-reject" id="mrReject"><i class="fas fa-reply"></i> Send back</button>`
                : `<span class="mr-decided" style="background:var(--ac-line-soft);">No decision needed: ${esc(stLabel.toLowerCase())}.</span>`}
                <a class="ac-btn" style="background:#fff;border:1px solid var(--ac-line);color:var(--ac-ink);" href="event.html?id=${encodeURIComponent(t.tournament_id)}" target="_blank" rel="noopener"><i class="fas fa-up-right-from-square"></i> Parents' view</a>
              </div>
            </div>
          </div>
        </div>
        ${t.status === 'REJECTED_DRAFT' && t.rejection_notes ? `<div class="mr-note mr-note-bad"><b>Sent back because:</b> ${esc(t.rejection_notes)}</div>` : ''}
        ${pending && t.rejection_notes ? `<div class="mr-note mr-note-warn"><b>Sent back earlier because:</b> ${esc(t.rejection_notes)}. Check it was fixed.</div>` : ''}
      </section>`;

    const metrics = `
      <div class="ac-metrics">
        <div class="ac-metric"><span class="ac-metric-icon" style="background:#e0f2fe;color:#0369a1;"><i class="fas fa-flag-checkered"></i></span>
          <div><div class="ac-metric-label">Races offered</div><div class="ac-metric-value">${(t.events_offered || []).length || 'All'}</div></div></div>
        <div class="ac-metric"><span class="ac-metric-icon" style="background:#dcfce7;color:#15803d;"><i class="fas fa-indian-rupee-sign"></i></span>
          <div><div class="ac-metric-label">Entry fee</div><div class="ac-metric-value">${esc(money(t.reg_fee_amount))}</div></div></div>
        <div class="ac-metric"><span class="ac-metric-icon" style="background:#fef3c7;color:#b45309;"><i class="fas fa-water"></i></span>
          <div><div class="ac-metric-label">Lanes</div><div class="ac-metric-value">${esc(t.lane_count || '—')}</div></div></div>
        <div class="ac-metric"><span class="ac-metric-icon" style="background:#ede9fe;color:#6d28d9;"><i class="fas fa-users"></i></span>
          <div><div class="ac-metric-label">Entries so far</div><div class="ac-metric-value">${entryCount}</div></div></div>
      </div>`;

    const details = card('Meet details', 'Dates, venue and rules', list([
      ['Starts', esc(day(t.start_date) || '—')],
      ['Ends', esc(day(t.end_date) || '—')],
      ['Registration closes', esc(day(t.registration_deadline) || 'Not set')],
      ['Venue', esc(t.venue_name || '—')],
      ['City / state', esc([t.city, t.state].filter(Boolean).join(', ') || '—')],
      ['Pool', esc(pools)],
      ['Lanes', esc(t.lane_count || '—')],
      ['Swim-up allowed', esc(yesNo(t.allow_swim_up))],
      ['Non-medalist meet', esc(yesNo(t.non_medalist_rule))],
    ]));

    const fees = card('Fees & payments', online ? 'Parents pay online through SwimFest' : 'The host collects fees offline', list([
      ['Entry fee', esc(money(t.reg_fee_amount))],
      ['Relay add-on', esc(money(t.relay_add_on_fee))],
      ['Platform fee', online ? esc(money(t.platform_fee != null ? t.platform_fee : 50)) : 'None (offline)'],
      ['Payment', online ? 'Online (platform gateway)' : 'Offline, collected by the host'],
      ['Software fee', online ? 'None' : '₹5,000 (not paid online yet)'],
    ]));

    const host = card('Host', 'Who sent this request', list([
      ['Organization', esc(t.host_organization || (org && org.org_name) || '—')],
      ['Account', esc((prof && prof.full_name) || '—')],
      ['Role', esc(prof ? (ROLE_WORD[prof.role] || prof.role) : '—')],
      ['Email', t.created_by_email ? `<a href="mailto:${esc(t.created_by_email)}">${esc(t.created_by_email)}</a>` : '—'],
      ['Phone', prof && prof.phone ? `<a href="tel:${esc(prof.phone)}">${esc(prof.phone)}</a>` : '—'],
      org ? ['Contact person', esc(org.contact_person || '—')] : null,
      org ? ['Registration no.', esc(org.registration_no || '—')] : null,
      org ? ['Verified', org.status === 'APPROVED_ACTIVE' ? 'Yes' : esc(String(org.status || 'Pending').replace(/_/g, ' ').toLowerCase())] : null,
      org && org.document_url ? ['Document', `<a href="${esc(org.document_url)}" target="_blank" rel="noopener"><i class="fas fa-file-alt"></i> View</a>`] : null,
      ['Other meets', otherMeets.length
        ? otherMeets.map(m => `<a href="meetreview.html?t=${encodeURIComponent(m.tournament_id)}">${esc(m.title)}</a> <small style="color:var(--ac-muted);font-weight:500;">(${esc(String(m.status || '').replace(/_/g, ' ').toLowerCase())})</small>`).join('<br>')
        : 'First meet on SwimFest'],
    ]));

    const checkList = checks(t, org);
    const checksCard = card('Quick checks', 'Worked out from what the host submitted', `
      <ul class="mr-checks">${checkList.map(([cls, icon, m]) => `<li class="${cls}"><i class="fas fa-${icon}" aria-hidden="true"></i><span>${esc(m)}</span></li>`).join('')}</ul>`);

    const racesCard = card('Races offered', (t.events_offered || []).length ? `${t.events_offered.length} races across all age groups` : 'Every race is open', racesHtml(t), 'mr-span');

    const timeline = card('History', 'Everything recorded for this meet', audit.length
      ? `<ul class="mr-timeline">${audit.map(a => `<li><time>${esc(when(a.created_at))} · ${esc(names[a.admin_id] || 'System')}</time>
           <b>${esc(AUDIT_WORD[a.action_type] || String(a.action_type || '').replace(/_/g, ' ').toLowerCase())}</b>${a.notes ? `<div style="color:var(--ac-muted);white-space:pre-line;">${esc(a.notes)}</div>` : ''}</li>`).join('')}</ul>`
      : '<div class="mr-empty">Nothing recorded yet.</div>', 'mr-span');

    $('mrBody').innerHTML = `${head}${metrics}
      <div class="mr-grid">${checksCard}${details}${fees}${host}${racesCard}${timeline}</div>`;

    if (pending) {
      $('mrApprove').addEventListener('click', approve);
      $('mrReject').addEventListener('click', sendBack);
    }
  }

  // ── Decide (same rules as the Approvals queue) ──────────────
  async function audit(action, notes) {
    try {
      const s = window.SwimAuth && window.SwimAuth.getSession();
      await window.sb.from('system_audit_logs').insert({
        admin_id: s ? s.userId : null, action_type: action,
        target_entity: 'TOURNAMENT', target_entity_id: TID, notes,
      });
    } catch (e) { console.warn('[SwimFest] audit:', e.message); }
  }

  function decided(html) {
    $('mrActions').innerHTML = html + `<a class="ac-btn ac-btn-primary" href="superadmin.html#dashboard"><i class="fas fa-arrow-left"></i> Back to Approvals</a>`;
  }

  async function approve() {
    if (!confirm(`Approve and publish "${MEET.title}"? Parents can register as soon as it's published.`)) return;
    const btn = $('mrApprove');
    btn.disabled = true;
    const { error } = await SwimReason.update('tournaments', 'tournament_id', TID, { status: 'PUBLISHED', rejection_notes: null });
    if (error) { btn.disabled = false; SF.toast('Approve failed: ' + error.message, 'warn'); return; }
    await audit('EVENT_APPROVED', `Approved & published: ${MEET.title}`);
    SF.toast(`Published: ${MEET.title}`, 'success');
    decided('<span class="mr-decided" style="background:#dcfce7;color:#166534;"><i class="fas fa-check-circle"></i> Approved and published</span>');
  }

  async function sendBack() {
    const reason = await SwimReason.ask({ title: 'Send this meet back', subject: MEET.title, action: 'Send back',
      placeholder: 'e.g. Registration closes after the meet starts. Set it at least 3 days before the start date.' });
    if (!reason) return;
    const { error } = await SwimReason.update('tournaments', 'tournament_id', TID, { status: 'REJECTED_DRAFT', rejection_notes: reason });
    if (error) { SF.toast('Send back failed: ' + error.message, 'warn'); return; }
    await audit('EVENT_REJECTED', `Rejected: ${MEET.title}\nReason: ${reason}`);
    SF.toast(`Sent back: ${MEET.title}`, 'warn');
    decided('<span class="mr-decided" style="background:#fde8e8;color:#b91c1c;"><i class="fas fa-reply"></i> Sent back to the host</span>');
  }

  // ── Page setup ──────────────────────────────────────────────
  function setNavOpen(open) {
    $('acShell').classList.toggle('nav-open', open);
    $('acMenuBtn').setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  document.addEventListener('DOMContentLoaded', () => {
    if (window.SwimNav) SwimNav.applySuperAdmin({ nav: 'mrNav', brand: 'mrBrand', userLink: 'mrUserLink', name: 'sideName', initials: 'sideInitials', role: 'mrRole' }, 'meetreview.html');
    $('acMenuBtn').addEventListener('click', () => setNavOpen(!$('acShell').classList.contains('nav-open')));
    $('acScrim').addEventListener('click', () => setNavOpen(false));
    document.addEventListener('keydown', e => { if (e.key === 'Escape') setNavOpen(false); });
    load();
  });
})();
