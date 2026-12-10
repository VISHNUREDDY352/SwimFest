/* ============================================================
   SwimFest: Dashboard (charts)                      insights.js
   Used by the Super Admin console (every meet) and the organizer
   dashboard (only the organizer's own meets).

     SFInsights.mount(el, { scope: 'all' | 'mine', userId, tiles: true })

   Data is loaded once; the date range and meet filters re-draw
   everything from that copy, so every number on the page agrees.
   Needs core/charts.js. Organizers' money and approval-speed charts
   need backend/db/dashboard_stats.sql (organizers can't read bookings).
   ============================================================ */
(function () {
  const F = () => window.SFCharts.fmt;
  const DAY = 864e5;
  const AGE = ['U-10', 'U-12', 'U-14', 'U-16'];
  const STATUS = [
    ['DRAFT', 'Draft'], ['PENDING_APPROVAL', 'Waiting for approval'], ['REJECTED_DRAFT', 'Sent back'],
    ['PUBLISHED', 'Open for entries'], ['CLOSED', 'Entries closed'], ['LOCKED', 'Racing'],
    ['CLOSURE_REQUESTED', 'Closing'], ['COMPLETED', 'Completed'],
  ];
  const RANGES = [['30', '30 days'], ['90', '90 days'], ['365', '12 months'], ['all', 'All time']];

  // Supabase returns at most 1,000 rows a call
  async function pageAll(build) {
    const out = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await build().range(from, from + 999);
      if (error) throw error;
      out.push(...(data || []));
      if (!data || data.length < 1000) return out;
    }
  }
  async function inChunks(ids, build, size = 150) {
    const out = [];
    for (let i = 0; i < ids.length; i += size) {
      const { data, error } = await build(ids.slice(i, i + size));
      if (error) throw error;
      out.push(...(data || []));
    }
    return out;
  }

  async function load(scope, userId) {
    const sb = window.sb;
    let meetsQ = () => sb.from('tournaments').select('tournament_id, title, status, start_date, end_date, created_at, created_by, city');
    if (scope === 'mine') { const base = meetsQ; meetsQ = () => base().eq('created_by', userId); }
    const meets = await pageAll(meetsQ);
    const ids = meets.map(t => t.tournament_id);

    // Race entries (public) → one registration per swimmer per meet
    let entries = [];
    if (scope === 'all') entries = await pageAll(() => sb.from('event_entries').select('tournament_id, swimmer_id, category, gender, created_at'));
    else for (let i = 0; i < ids.length; i += 40) {
      const chunk = ids.slice(i, i + 40);
      entries.push(...await pageAll(() => sb.from('event_entries').select('tournament_id, swimmer_id, category, gender, created_at').in('tournament_id', chunk)));
    }

    const regMap = new Map();
    entries.forEach(e => {
      const k = e.tournament_id + '|' + e.swimmer_id;
      const r = regMap.get(k);
      if (!r) regMap.set(k, { tournament_id: e.tournament_id, swimmer_id: e.swimmer_id, category: e.category, gender: e.gender, created_at: e.created_at, races: 1 });
      else { r.races++; if (e.created_at < r.created_at) r.created_at = e.created_at; }
    });
    const regs = [...regMap.values()];

    // Academy (or school) per swimmer. Staff (organizers too) can read swimmers;
    // the public directory view is the fallback.
    const swimmerIds = [...new Set(regs.map(r => r.swimmer_id).filter(Boolean))];
    const academy = new Map();
    try {
      const { data: acs } = await sb.from('academies').select('academy_id, academy_name');
      const acName = new Map((acs || []).map(a => [a.academy_id, a.academy_name]));
      const rows = await inChunks(swimmerIds, chunk => sb.from('swimmers').select('swimmer_id, academy_id, school_name').in('swimmer_id', chunk));
      rows.forEach(r => academy.set(r.swimmer_id, acName.get(r.academy_id) || (r.school_name || '').trim()));
      if (!rows.length && swimmerIds.length) {
        const dir = await inChunks(swimmerIds, chunk => sb.from('swimmer_directory').select('swimmer_id, academy_name').in('swimmer_id', chunk));
        dir.forEach(r => academy.set(r.swimmer_id, r.academy_name || ''));
      }
    } catch (e) { console.warn('[SwimFest] dashboard academies:', e.message); }

    // Money and decisions: Super Admins read bookings; organizers use the safe function
    let bookings = null, moneyNote = '';
    try {
      if (scope === 'all') bookings = await pageAll(() => sb.from('bookings').select('tournament_id, total_amount, paid_amount, payment_status, approval_status, created_at, decided_at'));
      else {
        const { data, error } = await sb.rpc('dashboard_bookings');
        if (error) throw error;
        bookings = data || [];
      }
    } catch (e) {
      console.warn('[SwimFest] dashboard money:', e.message);
      moneyNote = scope === 'mine'
        ? 'Money and approval times need a one-time database update (backend/db/dashboard_stats.sql).'
        : 'Could not load registrations: ' + e.message;
    }

    // When each meet was approved (Super Admin only: read from the audit log)
    const approvedAt = new Map();
    if (scope === 'all') {
      try {
        const logs = await pageAll(() => sb.from('system_audit_logs').select('target_entity_id, created_at').eq('action_type', 'EVENT_APPROVED').order('created_at', { ascending: true }));
        logs.forEach(l => { if (!approvedAt.has(l.target_entity_id)) approvedAt.set(l.target_entity_id, l.created_at); });
      } catch (e) { console.warn('[SwimFest] dashboard approvals:', e.message); }
    }
    return { meets, regs, academy, bookings, moneyNote, approvedAt };
  }

  // ── Helpers ─────────────────────────────────────────────────
  const median = arr => { if (!arr.length) return null; const a = [...arr].sort((x, y) => x - y), m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
  const dur = ms => {
    if (ms == null) return '—';
    const hrs = ms / 36e5;
    if (hrs < 1) return 'Under 1 hour';
    if (hrs < 48) return `${Math.round(hrs)} hours`;
    return `${Math.round(hrs / 24)} days`;
  };
  const amountPaid = b => Number(b.paid_amount || b.total_amount || 0);
  const isPaid = b => String(b.payment_status || '').toUpperCase() === 'PAID';
  const isRejected = b => String(b.approval_status || '').toUpperCase() === 'REJECTED';
  const isWaiting = b => String(b.approval_status || '').toUpperCase() === 'PENDING';

  function buckets(from, to, monthly) {
    const out = [];
    const d = new Date(from);
    if (monthly) { d.setDate(1); d.setHours(0, 0, 0, 0); }
    else { d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); }   // Monday
    while (d <= to) {
      const start = new Date(d);
      if (monthly) d.setMonth(d.getMonth() + 1); else d.setDate(d.getDate() + 7);
      out.push({ start, end: new Date(d),
        label: monthly ? start.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' }) : start.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) });
    }
    return out;
  }

  // ── Draw ────────────────────────────────────────────────────
  function draw(root, data, state, opts) {
    const Ch = window.SFCharts, f = F();
    const now = new Date();
    const since = state.range === 'all' ? null : new Date(now - Number(state.range) * DAY);
    const inRange = ts => !since || (ts && new Date(ts) >= since);
    const meetOk = id => !state.meet || id === state.meet;

    const meets = data.meets.filter(t => meetOk(t.tournament_id));
    const meetIds = new Set(meets.map(t => t.tournament_id));
    const regs = data.regs.filter(r => meetIds.has(r.tournament_id) && inRange(r.created_at));
    const bookings = data.bookings ? data.bookings.filter(b => meetIds.has(b.tournament_id) && inRange(b.created_at)) : null;
    const title = id => (data.meets.find(t => t.tournament_id === id) || {}).title || 'Unknown meet';

    const body = root.querySelector('[data-ins-body]');
    body.replaceChildren();

    // Tiles
    if (opts.tiles !== false) {
      const phase = t => (window.SwimMeetState ? window.SwimMeetState.phase(t) : null);
      const liveOrNext = meets.filter(t => ['ongoing', 'upcoming'].includes(phase(t))).length;
      const races = regs.reduce((a, r) => a + r.races, 0);
      const collected = bookings ? bookings.filter(isPaid).reduce((a, b) => a + amountPaid(b), 0) : null;
      const toCome = bookings ? bookings.filter(b => !isPaid(b) && !isRejected(b)).reduce((a, b) => a + Number(b.total_amount || 0), 0) : null;
      const waitingEntries = data.bookings ? data.bookings.filter(b => meetIds.has(b.tournament_id) && isWaiting(b)).length : null;
      const waitingMeets = opts.scope === 'all' ? meets.filter(t => t.status === 'PENDING_APPROVAL').length : 0;
      Ch.tiles(body, [
        { label: 'Meets live or upcoming', value: f.num(liveOrNext), note: 'Right now' },
        { label: 'Entries', value: f.num(regs.length), note: `${f.num(races)} races` },
        { label: 'Collected', value: collected == null ? '—' : f.money(collected), note: toCome == null ? 'Not available' : `${f.money(toCome)} still to come` },
        { label: 'Waiting for approval', value: waitingEntries == null ? '—' : f.num(waitingEntries + waitingMeets),
          note: opts.scope === 'all' ? `${f.num(waitingEntries || 0)} ${waitingEntries === 1 ? 'entry' : 'entries'} · ${f.num(waitingMeets)} ${waitingMeets === 1 ? 'meet' : 'meets'}` : 'Entries to decide' },
      ]);
    }

    const grid = document.createElement('div');
    grid.className = 'ins-grid';
    body.appendChild(grid);

    // 1. Entries over time
    {
      const first = regs.length ? new Date(Math.min(...regs.map(r => +new Date(r.created_at)))) : now;
      const from = since || first;
      const monthly = state.range === 'all' || state.range === '365';
      const bs = buckets(from, now, monthly);
      const counts = bs.map(b => regs.filter(r => { const d = new Date(r.created_at); return d >= b.start && d < b.end; }).length);
      const { plot } = Ch.card(grid, { wide: true, title: 'Entries over time',
        sub: `Swimmers entered per ${monthly ? 'month' : 'week'}. Rushes show up just before entry deadlines.`,
        table: { head: [monthly ? 'Month' : 'Week of', 'Entries'], rows: bs.map((b, i) => [b.label, f.num(counts[i])]) } });
      if (!regs.length) Ch.empty(plot, 'No entries in this period.');
      else Ch.line(plot, { title: 'Entries over time', labels: bs.map(b => b.label), series: [{ name: 'Entries', color: Ch.C.s1, values: counts }] });
    }

    // 2. Money per meet
    {
      const series = [{ name: 'Collected', color: Ch.C.s1 }, { name: 'Still to come', color: Ch.C.s2 }];
      let rows = [];
      if (bookings) {
        const per = new Map();
        bookings.forEach(b => {
          if (isRejected(b)) return;
          const p = per.get(b.tournament_id) || [0, 0];
          if (isPaid(b)) p[0] += amountPaid(b); else p[1] += Number(b.total_amount || 0);
          per.set(b.tournament_id, p);
        });
        rows = [...per.entries()].map(([id, parts]) => ({ label: title(id), parts })).sort((a, b) => (b.parts[0] + b.parts[1]) - (a.parts[0] + a.parts[1]));
        if (rows.length > 8) {
          const rest = rows.slice(7).reduce((a, r) => [a[0] + r.parts[0], a[1] + r.parts[1]], [0, 0]);
          rows = rows.slice(0, 7).concat({ label: `Other meets (${rows.length - 7})`, parts: rest });
        }
      }
      const { plot } = Ch.card(grid, { title: 'Money by meet', sub: 'Entry fees paid, and fees from entries not paid yet (declined entries left out).',
        legend: series.map(x => ({ ...x, kind: 'bar' })),
        table: { head: ['Meet', 'Collected', 'Still to come'], rows: rows.map(r => [r.label, f.money(r.parts[0]), f.money(r.parts[1])]) } });
      if (!bookings) Ch.empty(plot, data.moneyNote);
      else Ch.stacked(plot, { rows, series, fmt: f.money, emptyText: 'No registrations in this period.' });
    }

    // 3. Age groups, boys and girls
    {
      const boys = AGE.map(a => regs.filter(r => r.category === a && r.gender === 'Boy').length);
      const girls = AGE.map(a => regs.filter(r => r.category === a && r.gender === 'Girl').length);
      const series = [{ name: 'Boys', color: Ch.C.s1, values: boys }, { name: 'Girls', color: Ch.C.s2, values: girls }];
      const { plot } = Ch.card(grid, { title: "Who's entering", sub: 'Swimmers by age group, boys and girls.',
        legend: series.map(x => ({ name: x.name, color: x.color, kind: 'bar' })),
        table: { head: ['Age group', 'Boys', 'Girls'], rows: AGE.map((a, i) => [a, f.num(boys[i]), f.num(girls[i])]) } });
      if (!regs.length) Ch.empty(plot, 'No entries in this period.');
      else Ch.columns(plot, { title: "Who's entering", cats: AGE, series });
    }

    // 4. Top academies
    {
      const per = new Map();
      regs.forEach(r => { const a = data.academy.get(r.swimmer_id) || 'No academy or school'; per.set(a, (per.get(a) || 0) + 1); });
      let rows = [...per.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
      if (rows.length > 8) { const rest = rows.slice(7).reduce((a, r) => a + r.value, 0); rows = rows.slice(0, 7).concat({ label: `Others (${rows.length - 7})`, value: rest }); }
      const { plot } = Ch.card(grid, { title: 'Top academies and schools', sub: 'Swimmers entered, by the academy or school they swim for.',
        table: { head: ['Academy or school', 'Entries'], rows: rows.map(r => [r.label, f.num(r.value)]) } });
      Ch.hbars(plot, { rows, seriesName: 'Entries', emptyText: 'No entries in this period.' });
    }

    // 5. Meets by status (what each meet is doing now)
    {
      const rows = STATUS.map(([k, label]) => ({ label, value: meets.filter(t => t.status === k).length })).filter(r => r.value);
      const { plot } = Ch.card(grid, { title: 'Meets by status', sub: 'Where every meet stands today.',
        table: { head: ['Status', 'Meets'], rows: rows.map(r => [r.label, f.num(r.value)]) } });
      Ch.hbars(plot, { rows, seriesName: 'Meets', emptyText: 'No meets yet.' });
    }

    // 6. Approval speed
    {
      const decided = bookings ? bookings.filter(b => b.decided_at && b.created_at).map(b => new Date(b.decided_at) - new Date(b.created_at)) : [];
      const meetTimes = opts.scope === 'all'
        ? meets.filter(t => data.approvedAt.has(t.tournament_id) && inRange(t.created_at)).map(t => new Date(data.approvedAt.get(t.tournament_id)) - new Date(t.created_at)).filter(ms => ms >= 0)
        : [];
      const waitingNow = bookings ? bookings.filter(isWaiting).length : 0;
      const groups = [['Under 1 day', 0, DAY], ['1 to 3 days', DAY, 3 * DAY], ['3 to 7 days', 3 * DAY, 7 * DAY], ['Over 7 days', 7 * DAY, Infinity]];
      const rows = groups.map(([label, lo, hi]) => ({ label, value: decided.filter(ms => ms >= lo && ms < hi).length }));
      if (waitingNow) rows.push({ label: 'Still waiting', value: waitingNow });
      const { card, plot } = Ch.card(grid, { title: 'Approval speed', sub: 'How long entries wait before someone approves or declines them.',
        table: { head: ['Waited', 'Entries'], rows: rows.map(r => [r.label, f.num(r.value)]) } });
      const figs = document.createElement('div');
      figs.className = 'ins-figs';
      const fig = (label, value) => { const d = document.createElement('div'); const v = document.createElement('b'); v.textContent = value; const l = document.createElement('span'); l.textContent = label; d.append(v, l); figs.appendChild(d); };
      fig('typical wait for an entry decision', dur(median(decided)));
      if (opts.scope === 'all') fig('typical wait to approve a meet', dur(median(meetTimes)));
      card.insertBefore(figs, plot);
      if (!bookings) Ch.empty(plot, data.moneyNote);
      else Ch.hbars(plot, { rows: rows.filter(r => r.value || r.label !== 'Still waiting'), seriesName: 'Entries', emptyText: 'No decisions in this period.' });
      if (bookings && !decided.length && !waitingNow) Ch.empty(plot, 'No decisions in this period.');
    }
  }

  async function mount(root, opts) {
    if (!root || !window.sb || !window.SFCharts) return;
    opts = Object.assign({ scope: 'all', tiles: true }, opts);
    if (root.dataset.insMounted) return;           // load once; filters re-draw
    root.dataset.insMounted = '1';
    root.classList.add('ins-root');
    root.innerHTML = `
      <div class="ins-filters" role="group" aria-label="Dashboard filters">
        <div class="ins-seg" role="group" aria-label="Date range">
          ${RANGES.map(([k, l]) => `<button type="button" data-range="${k}" aria-pressed="${k === '365'}">${l}</button>`).join('')}
        </div>
        <label class="ins-meet"><span>Meet</span><select data-ins-meet><option value="">All meets</option></select></label>
      </div>
      <div data-ins-body><p class="sfc-empty">Loading the dashboard…</p></div>`;
    const state = { range: '365', meet: '' };
    let data;
    try { data = await load(opts.scope, opts.userId); }
    catch (e) {
      console.error('[SwimFest] dashboard:', e);
      root.querySelector('[data-ins-body]').innerHTML = '<p class="sfc-empty">Could not load the dashboard. Please refresh the page.</p>';
      delete root.dataset.insMounted;
      return;
    }
    const sel = root.querySelector('[data-ins-meet]');
    [...data.meets].sort((a, b) => String(b.start_date).localeCompare(String(a.start_date))).forEach(t => {
      const o = document.createElement('option'); o.value = t.tournament_id; o.textContent = t.title; sel.appendChild(o);
    });
    const redraw = () => draw(root, data, state, opts);
    root.querySelectorAll('[data-range]').forEach(b => b.addEventListener('click', () => {
      state.range = b.dataset.range;
      root.querySelectorAll('[data-range]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      redraw();
    }));
    sel.addEventListener('change', () => { state.meet = sel.value; redraw(); });
    redraw();
  }

  window.SFInsights = { mount };
})();
