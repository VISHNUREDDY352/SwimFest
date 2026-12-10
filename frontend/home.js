/* ============================================================
   SwimFest — homepage   home.js
   Meets for the chosen state, in three tabs that use the same
   words everywhere: Live · Scheduled · Completed. Cards are
   one link each, with one status pill and plain-English ages.
   Also fills the live chip in the hero and the numbers strip
   (real counts only; hidden if they can't be loaded).
   ============================================================ */
'use strict';

(function () {
  const esc = SF.esc;
  const PHASES = { upcoming: 'Scheduled', ongoing: 'Live', past: 'Completed' };

  let ROWS = [], TAB = 'upcoming', SIGNATURE = '', userPickedTab = false;
  const $ = id => document.getElementById(id);

  // ── Formatting ─────────────────────────────────────────────
  const d = s => SF.fmt.date(s, { day: 'numeric', month: 'short' });
  function dateRange(t) {
    if (!t.start_date) return 'Dates to be announced';
    const y = String(t.start_date).slice(0, 4);
    if (!t.end_date || t.end_date === t.start_date) return `${d(t.start_date)} ${y}`;
    return `${d(t.start_date)} – ${d(t.end_date)} ${y}`;
  }
  const money = n => '₹' + Number(n || 0).toLocaleString('en-IN');
  const pools = t => (Array.isArray(t.pool_lengths) && t.pool_lengths.length ? t.pool_lengths.join(' / ') : (t.pool_length || '')) ;

  // Status pill: one per card, same words as the tabs
  function pill(t) {
    const b = window.SwimMeetState.badge(t);
    const cls = { 'entries-open': 'hp-pill-open', 'closing-soon': 'hp-pill-soon', 'entries-closed': 'hp-pill-closed', 'live-now': 'hp-pill-live', completed: 'hp-pill-done' }[b.key] || '';
    const label = b.key === 'live-now' ? '<span class="sx-live-dot"></span>Live now' : esc(b.label);
    return `<span class="hp-pill ${cls}">${label}</span>`;
  }

  // Poster, or a clean pool-lane artwork (no text inside the picture)
  function media(t, i) {
    if (t.poster_url) return `<img src="${esc(t.poster_url)}" alt="" loading="lazy" decoding="async">`;
    return `<span class="hp-art" data-v="${(i % 4) + 1}"><svg viewBox="0 0 400 120" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 60c40 18 80 18 120 0s80-18 120 0 80 18 120 0 40-9 40-9v69H0z" fill="rgba(255,255,255,.14)"/>
      <path d="M0 84c40 14 80 14 120 0s80-14 120 0 80 14 120 0 40-7 40-7v43H0z" fill="rgba(255,255,255,.18)"/></svg></span>`;
  }

  function card(t, i) {
    const id = encodeURIComponent(t.tournament_id);
    const phase = window.SwimMeetState.phase(t);
    const open = window.SwimMeetState.entriesOpen(t);
    const href = `event.html?id=${id}`;
    let note = '', cta = '';
    if (phase === 'ongoing') {
      note = 'Racing now';
      cta = `<a class="hp-card-cta is-live" href="live.html?t=${id}"><i class="fas fa-broadcast-tower"></i> Watch live</a>`;
    } else if (phase === 'past') {
      note = 'Final results are in';
      cta = `<a class="hp-card-cta is-quiet" href="live.html?t=${id}">Results <i class="fas fa-arrow-right"></i></a>`;
    } else if (open) {
      note = t.registration_deadline ? `Entries close <b>${esc(SF.fmt.date(t.registration_deadline, { day: 'numeric', month: 'short' }))}</b>` : 'Entries open';
      cta = `<a class="hp-card-cta" href="${href}">Register <i class="fas fa-arrow-right"></i></a>`;
    } else {
      note = 'Entries closed';
      cta = `<a class="hp-card-cta is-quiet" href="${href}">Details</a>`;
    }
    const chips = [
      'Ages 8–15 · U-10 to U-16',
      [pools(t), t.lane_count ? `${t.lane_count} lanes` : ''].filter(Boolean).join(' · '),
      phase === 'upcoming' && Number(t.reg_fee_amount) ? `${money(t.reg_fee_amount)} entry` : '',
    ].filter(Boolean).map(c => `<li>${esc(c)}</li>`).join('');

    return `
      <article class="hp-card">
        <div class="hp-card-media">${pill(t)}${media(t, i)}</div>
        <div class="hp-card-body">
          <span class="hp-card-date"><i class="fas fa-calendar-alt"></i> ${esc(dateRange(t))}</span>
          <h3 class="hp-card-title"><a href="${phase === 'ongoing' || phase === 'past' ? `live.html?t=${id}` : href}">${esc(t.title)}</a></h3>
          <p class="hp-card-where"><i class="fas fa-map-marker-alt"></i><span>${esc([t.venue_name, t.city].filter(Boolean).join(', '))}</span></p>
          <ul class="hp-chips">${chips}</ul>
          <div class="hp-card-foot"><span class="hp-card-note">${note}</span>${cta}</div>
        </div>
      </article>`;
  }

  // Show an arrow only when there is more to see that way
  function updateRowButtons() {
    const grid = $('meetGrid'), prev = $('rowPrev'), next = $('rowNext');
    if (!grid || !prev) return;
    const max = grid.scrollWidth - grid.clientWidth;
    prev.hidden = grid.scrollLeft <= 4;
    next.hidden = max <= 4 || grid.scrollLeft >= max - 4;
  }

  function empty() {
    const st = esc(SF.state.get());
    const msg = {
      upcoming: [`No scheduled meets in ${st} yet`, 'New meets appear here as soon as they are approved. Try another state, or host the first one.'],
      ongoing: ['No meets are racing today', 'When a meet is on, its live results show here. See what\'s scheduled next.'],
      past: [`No completed meets in ${st} yet`, 'Results from finished meets will be kept here.'],
    }[TAB];
    return `
      <div class="hp-empty">
        <span class="hp-f-icon"><i class="fas fa-calendar-alt"></i></span>
        <h3>${msg[0]}</h3><p>${msg[1]}</p>
        <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap">
          <button type="button" class="sf-btn" data-sx-open-state><i class="fas fa-map-marker-alt"></i> Change state</button>
          ${TAB !== 'upcoming' ? '<button type="button" class="sf-btn" data-go-tab="upcoming">See scheduled meets</button>' : `<a class="sf-btn sf-btn-cta" data-sx-host href="${SF.hostHref()}">Host an event</a>`}
        </div>
      </div>`;
  }

  // ── Render ─────────────────────────────────────────────────
  const phaseOf = t => window.SwimMeetState.phase(t);
  function byTab(tab) {
    const rows = ROWS.filter(t => phaseOf(t) === tab);
    return tab === 'past' ? rows.reverse() : rows;     // most recent first for completed
  }

  function render() {
    SIGNATURE = signature();
    const counts = { upcoming: 0, ongoing: 0, past: 0 };
    ROWS.forEach(t => { const p = phaseOf(t); if (p in counts) counts[p]++; });
    document.querySelectorAll('[data-n]').forEach(el => { el.textContent = counts[el.dataset.n]; });
    document.querySelectorAll('[data-live-dot]').forEach(el => { el.hidden = !counts.ongoing; });

    // Hero chip: meets racing now
    const chip = $('hpLiveChip');
    if (chip) {
      chip.hidden = !counts.ongoing;
      $('hpLiveText').textContent = counts.ongoing === 1 ? '1 meet is live now' : `${counts.ongoing} meets are live now`;
    }

    // Open on Live when something is racing and the visitor hasn't chosen a tab
    if (!userPickedTab) TAB = counts.ongoing ? 'ongoing' : (counts.upcoming || !counts.past ? 'upcoming' : 'past');
    selectTab(TAB, false);

    const q = SF.norm ? SF.norm($('meetSearch').value) : $('meetSearch').value.trim().toLowerCase();
    const norm = s => (SF.norm ? SF.norm(s) : String(s).toLowerCase());
    let rows = byTab(TAB);
    if (q) rows = rows.filter(t => norm(`${t.title} ${t.venue_name} ${t.city} ${t.host_organization || ''}`).includes(q));

    const grid = $('meetGrid');
    if (!rows.length) {
      grid.innerHTML = q ? `<div class="hp-empty"><h3>No meets match “${esc($('meetSearch').value)}”</h3><p>Check the spelling or clear the search.</p></div>` : empty();
    } else {
      grid.innerHTML = rows.map(card).join('');
    }
    updateRowButtons();
  }

  function selectTab(tab, rerender = true) {
    TAB = tab;
    document.querySelectorAll('.hp-tabs [role="tab"]').forEach(b => {
      const on = b.dataset.phase === tab;
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
      if (on) $('meetGrid').setAttribute('aria-labelledby', b.id);
    });
    if (rerender) { $('meetGrid').scrollLeft = 0; render(); }
  }

  // ── Load ───────────────────────────────────────────────────
  let seq = 0;
  async function load() {
    const grid = $('meetGrid');
    if (!window.sb) { grid.innerHTML = `<div class="hp-error"><h3>Meets can't load right now</h3><p>Check your internet connection and refresh the page.</p></div>`; return; }
    const my = ++seq;
    const { data, error } = await window.sb.from('tournaments').select('*')
      .eq('state', SF.state.get()).in('status', window.SwimMeetState.PUBLIC).order('start_date', { ascending: true });
    if (my !== seq) return;
    if (error) {
      grid.innerHTML = `<div class="hp-error" role="alert"><h3>We couldn't load meets</h3><p>${esc(error.message || 'Connection problem')}. Please try again.</p>
        <button type="button" class="sf-btn" id="hpRetry"><i class="fas fa-rotate-right"></i> Try again</button></div>`;
      $('hpRetry').addEventListener('click', load);
      return;
    }
    ROWS = data || [];
    $('meetGrid').scrollLeft = 0;
    render();
  }

  // Re-draw when a deadline or start date passes while the page is open
  function signature() { return ROWS.map(t => `${t.tournament_id}:${window.SwimMeetState.badge(t).key}`).join('|'); }
  setInterval(() => { if (ROWS.length && !document.hidden && signature() !== SIGNATURE) render(); }, 60000);

  // ── Numbers strip: real counts, hidden when unavailable ────
  async function numbers() {
    if (!window.sb) return;
    const count = async (table, build) => {
      try {
        let q = window.sb.from(table).select('*', { count: 'exact', head: true });
        if (build) q = build(q);
        const { count: n, error } = await q;
        return error ? null : n;
      } catch (_) { return null; }
    };
    const [meets, swimmers, academies, states] = await Promise.all([
      count('tournaments', q => q.in('status', window.SwimMeetState.PUBLIC)),
      count('swimmer_directory'),
      count('academies', q => q.eq('status', 'APPROVED_ACTIVE')),
      SF.state.counts().then(c => Object.keys(c || {}).length).catch(() => null),
    ]);
    const items = [[meets, 'meets hosted'], [swimmers, 'swimmers registered'], [academies, 'academies'], [states, states === 1 ? 'state' : 'states']]
      .filter(([n]) => typeof n === 'number' && n > 0);
    if (items.length < 2) return;     // one lonely number looks odd
    $('hpNumbersList').innerHTML = items.map(([n, l]) => `<div><dt>${l}</dt><dd>${n.toLocaleString('en-IN')}</dd></div>`).join('');
    $('hpNumbers').hidden = false;
  }

  // ── Wire up ────────────────────────────────────────────────
  document.addEventListener('DOMContentLoaded', () => {
    // First visit: default to the state with the most meets
    if (!SF.state.has()) {
      SF.state.counts().then(c => {
        const busiest = Object.keys(c || {}).sort((a, b) => c[b] - c[a])[0];
        if (busiest && busiest !== SF.state.get()) SF.state.set(busiest); else load();
      });
    } else load();
    numbers();

    window.addEventListener('sf:state', () => { userPickedTab = false; load(); });

    const tabs = Array.from(document.querySelectorAll('.hp-tabs [role="tab"]'));
    tabs.forEach((b, i) => {
      b.addEventListener('click', () => { userPickedTab = true; selectTab(b.dataset.phase); });
      b.addEventListener('keydown', e => {
        const k = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
        if (!k) return;
        e.preventDefault();
        const n = tabs[(i + k + tabs.length) % tabs.length];
        n.focus(); userPickedTab = true; selectTab(n.dataset.phase);
      });
    });
    $('meetGrid').addEventListener('click', e => {
      const go = e.target.closest('[data-go-tab]');
      if (go) { userPickedTab = true; selectTab(go.dataset.goTab); }
    });
    const searchNow = () => { $('meetGrid').scrollLeft = 0; render(); };
    $('meetSearch').addEventListener('input', SF.debounce ? SF.debounce(searchNow, 150) : searchNow);
    // "How it works" on phones: Parents / Organizers switch
    document.querySelectorAll('.hp-how-switch [data-how]').forEach(btn => btn.addEventListener('click', () => {
      document.querySelector('.hp-how-grid').dataset.show = btn.dataset.how;
      document.querySelectorAll('.hp-how-switch [data-how]').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
    }));
    // The footer's "See how it works" link opens the organizer steps
    if (location.hash === '#host') document.querySelector('.hp-how-switch [data-how="host"]')?.click();

    // Row arrows: move one "page" of cards at a time
    const grid = $('meetGrid');
    const step = dir => grid.scrollBy({ left: dir * Math.max(grid.clientWidth * 0.9, 280), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    $('rowPrev').addEventListener('click', () => step(-1));
    $('rowNext').addEventListener('click', () => step(1));
    grid.addEventListener('scroll', updateRowButtons, { passive: true });
    window.addEventListener('resize', updateRowButtons);
  });

  window.loadTournaments = load;
})();
