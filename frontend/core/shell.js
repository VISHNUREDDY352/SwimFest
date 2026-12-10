/* ============================================================
   SwimFest site shell  ·  core/shell.js
   One header, one phone menu, one state picker and one footer
   for every public page, so they all look and work the same.

   A page opts in by having <header class="navbar"> (older pages,
   whose markup is replaced) or <body data-shell="public">.
     <body data-shell-hero>   header floats over a dark hero
     <body data-no-footer>    no footer (e.g. full-screen tools)

   The chosen state lives in localStorage 'swimfest_state'.
   Changing it fires  window 'sf:state'  { detail: { state } }.
   Load in <head> after core/sf.js (it runs at DOMContentLoaded,
   before auth.js wires the Login / Logout links it keeps).
   ============================================================ */
(function () {
  'use strict';
  const SF = window.SF = window.SF || {};
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const STATES = [
    'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh',
    'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha',
    'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
    'Andaman & Nicobar', 'Chandigarh', 'Dadra & Nagar Haveli', 'Daman & Diu', 'Delhi', 'Jammu & Kashmir', 'Ladakh',
    'Lakshadweep', 'Puducherry',
  ];
  const KEY = 'swimfest_state';

  // ── State (shared by every page) ─────────────────────────────
  SF.state = {
    list: STATES,
    get() { const s = localStorage.getItem(KEY); return STATES.includes(s) ? s : 'Tamil Nadu'; },
    has() { return STATES.includes(localStorage.getItem(KEY)); },
    set(s) {
      if (!STATES.includes(s)) return;
      localStorage.setItem(KEY, s);
      document.querySelectorAll('[data-sx-state]').forEach(el => { el.textContent = s; });
      window.dispatchEvent(new CustomEvent('sf:state', { detail: { state: s } }));
    },
    open: () => openStatePicker(),
  };

  // Where "Host an event" goes: staff straight to the form, everyone else signs in as an organizer first
  function session() { try { return window.SwimAuth ? window.SwimAuth.getSession() : null; } catch (_) { return null; } }
  const HOST_ROLES = ['organizer', 'event_manager', 'super_admin'];
  SF.hostHref = () => {
    const s = session();
    return s && HOST_ROLES.includes(s.role) ? 'orgcreate.html'
      : 'login.html?returnTo=orgcreate.html&reason=organizer_required&as=organizer';
  };
  const HOME = { swimmer: 'profile.html', organizer: 'orgdashboard.html', event_manager: 'admin.html', super_admin: 'superadmin.html' };
  const HOME_WORD = { swimmer: 'My profile', organizer: 'My meets', event_manager: 'Dashboard', super_admin: 'Console' };

  const page = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  const NAV = [
    { href: 'index.html#meets', label: 'Meets', icon: 'trophy', match: ['index.html', '', 'event.html', 'register.html'] },
    { href: 'live.html', label: 'Live results', icon: 'broadcast-tower', match: ['live.html'], live: true },
    { href: 'heatsheets.html', label: 'Heat sheets', icon: 'list-ol', match: ['heatsheets.html'] },
    { href: 'leaderboard.html', label: 'Leaderboard', icon: 'medal', match: ['leaderboard.html'] },
    { href: 'academy.html', label: 'Academies', icon: 'building-columns', match: ['academy.html'], extra: true },
    { href: 'search.html', label: 'Find a swimmer', icon: 'search', match: ['search.html'], extra: true },
  ];

  const LOGO = `<span class="sx-logo-mark" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="16.5" cy="5.5" r="2"/><path d="M3 12.5c1.5-1.2 3-1.2 4.5 0s3 1.2 4.5 0 3-1.2 4.5 0 3 1.2 4.5 0"/><path d="M3 17.5c1.5-1.2 3-1.2 4.5 0s3 1.2 4.5 0 3-1.2 4.5 0 3 1.2 4.5 0"/><path d="m6 10 4-4 3 2.5 2-1.5"/></svg></span><span>Swim<b>Fest</b></span>`;

  function headerHtml() {
    const links = NAV.map(n => `<a href="${n.href}"${n.extra ? ' class="sx-nav-extra"' : ''}${n.match.includes(page) ? ' aria-current="page"' : ''}>${n.live ? '<span class="sx-live-dot" data-sx-live hidden></span>' : ''}${n.label}</a>`).join('');
    return `
      <div class="sx-bar">
        <a href="index.html" class="sx-logo" aria-label="SwimFest home">${LOGO}</a>
        <nav class="sx-nav" aria-label="Main">${links}</nav>
        <span class="sx-spacer"></span>
        <button type="button" class="sx-state" data-sx-open-state aria-label="Change state"><i class="fas fa-map-marker-alt"></i><span data-sx-state>${esc(SF.state.get())}</span></button>
        <a class="sx-host" data-sx-host href="${SF.hostHref()}"><i class="fas fa-plus-circle"></i><span class="sx-host-long">Host an event</span><span class="sx-host-short" aria-hidden="true">Host</span></a>
        <a class="sx-account" data-sx-account href="login.html">Sign in</a>
        <button type="button" class="sx-logout" data-sx-logout hidden aria-label="Log out" title="Log out"><i class="fas fa-sign-out-alt"></i></button>
        <button type="button" class="sx-menu-btn" id="sxMenuBtn" aria-label="Open menu" aria-controls="mobileMenu" aria-expanded="false"><i class="fas fa-bars"></i></button>
      </div>`;
  }

  function drawerHtml() {
    return `
      <div class="sx-drawer-head">
        <a href="index.html" class="sx-logo">${LOGO}</a>
        <button type="button" class="sf-close" data-sx-close aria-label="Close menu"><i class="fas fa-times"></i></button>
      </div>
      <a class="sx-host" data-sx-host href="${SF.hostHref()}"><i class="fas fa-plus-circle"></i><span>Host an event</span></a>
      <p class="sx-drawer-label">Explore</p>
      ${NAV.map(n => `<a href="${n.href}" class="nav-link"${n.match.includes(page) ? ' aria-current="page"' : ''}><i class="fas fa-${n.icon}"></i> ${n.label}</a>`).join('')}
      <p class="sx-drawer-label">Your area</p>
      <button type="button" class="sx-state" data-sx-open-state><i class="fas fa-map-marker-alt"></i><span data-sx-state>${esc(SF.state.get())}</span></button>
      <a href="profile.html" class="nav-link" data-sx-account-link><i class="fas fa-user"></i> My profile</a>
      <a href="login.html" class="btn-register-login">Sign in</a>`;
  }

  function footerHtml() {
    const y = new Date().getFullYear();
    return `
      <div class="sx-foot-cta">
        <div>
          <h2>Running a swim meet?</h2>
          <p>Entries, payments, heat sheets and live results in one place, set up in minutes.</p>
        </div>
        <div class="sx-foot-cta-actions">
          <a class="sx-host" data-sx-host href="${SF.hostHref()}"><i class="fas fa-plus-circle"></i><span>Host an event</span></a>
          <a class="sx-ghost" href="index.html#host">See how it works <i class="fas fa-arrow-right"></i></a>
        </div>
      </div>
      <div class="sx-foot-grid">
        <div class="sx-foot-brand">
          <a href="index.html" class="sx-logo">${LOGO}</a>
          <p>The home of competitive swimming in India: find a meet, enter in minutes, follow every heat live.</p>
        </div>
        <nav class="sx-foot-col" aria-label="Explore">
          <h3><button type="button" class="sx-foot-toggle" aria-expanded="false" aria-controls="sxFoot1">Explore</button></h3>
          <div class="sx-foot-links" id="sxFoot1"><a href="index.html#meets">All meets</a>
          <a href="live.html">Live results</a>
          <a href="heatsheets.html">Heat sheets</a>
          <a href="leaderboard.html">Leaderboard</a>
          </div>
        </nav>
        <nav class="sx-foot-col" aria-label="For parents and swimmers">
          <h3><button type="button" class="sx-foot-toggle" aria-expanded="false" aria-controls="sxFoot2">Parents &amp; swimmers</button></h3>
          <div class="sx-foot-links" id="sxFoot2"><a href="login.html?as=swimmer">Create an account</a>
          <a href="profile.html">My registrations</a>
          <a href="search.html">Find a swimmer</a>
          <a href="academy.html">Academies &amp; coaches</a>
          </div>
        </nav>
        <nav class="sx-foot-col" aria-label="For organizers">
          <h3><button type="button" class="sx-foot-toggle" aria-expanded="false" aria-controls="sxFoot3">Organizers</button></h3>
          <div class="sx-foot-links" id="sxFoot3"><a data-sx-host href="${SF.hostHref()}">Host an event</a>
          <a href="index.html#host">Why SwimFest</a>
          <a href="login.html?as=organizer">Organizer sign up</a>
          <a href="orgdashboard.html">Organizer dashboard</a>
          </div>
        </nav>
        <nav class="sx-foot-col" aria-label="Legal and support">
          <h3><button type="button" class="sx-foot-toggle" aria-expanded="false" aria-controls="sxFoot4">Legal &amp; support</button></h3>
          <div class="sx-foot-links" id="sxFoot4"><a href="index.html#faq">Help &amp; FAQ</a>
          <a href="legal.html#terms">Terms of service</a>
          <a href="legal.html#privacy">Privacy policy</a>
          <a href="legal.html#refund">Refund &amp; cancellation</a>
          </div>
        </nav>
      </div>
      <div class="sx-foot-bottom">
        <span>&copy; ${y} SwimFest. All rights reserved.</span>
        <nav aria-label="Legal"><a href="legal.html#terms">Terms</a><a href="legal.html#privacy">Privacy</a><a href="legal.html#refund">Refunds</a></nav>
      </div>`;
  }

  // ── Account button follows the session (auth.js re-runs updateNavButtons after it checks with Supabase) ──
  function updateAccount() {
    const s = session();
    document.querySelectorAll('[data-sx-account]').forEach(a => {
      if (s) {
        const name = (s.fullName || s.name || s.email || '').split(/[\s@]/)[0];
        a.href = HOME[s.role] || 'profile.html';
        a.innerHTML = `<i class="fas fa-user"></i> ${esc(HOME_WORD[s.role] || 'My profile')}`;
        if (name) a.title = `Signed in as ${name}`;
      } else {
        a.href = 'login.html';
        a.textContent = 'Sign in';
        a.removeAttribute('title');
      }
    });
    document.querySelectorAll('[data-sx-account-link]').forEach(a => {
      a.hidden = !s;
      if (s) { a.href = HOME[s.role] || 'profile.html'; a.innerHTML = `<i class="fas fa-user"></i> ${esc(HOME_WORD[s.role] || 'My profile')}`; }
    });
    document.querySelectorAll('[data-sx-host]').forEach(a => { a.href = SF.hostHref(); });
    document.querySelectorAll('[data-sx-logout]').forEach(b => {
      b.hidden = !s;
      b.onclick = async () => { b.disabled = true; await window.SwimAuth.logoutAndRedirect(); };
    });
  }

  // ── State picker ─────────────────────────────────────────────
  let counts = null, dlg = null;
  async function loadCounts() {
    if (counts) return counts;
    counts = {};
    try {
      if (window.sb) {
        const { data } = await window.sb.from('tournaments').select('state').in('status', ['PUBLISHED', 'CLOSED', 'LOCKED', 'COMPLETED']);
        (data || []).forEach(t => { const s = (t.state || '').trim(); if (s) counts[s] = (counts[s] || 0) + 1; });
      }
    } catch (_) { /* counts are a nicety */ }
    return counts;
  }
  SF.state.counts = loadCounts;

  function renderStates(q) {
    const cur = SF.state.get();
    const match = s => !q || s.toLowerCase().includes(q.toLowerCase());
    const withMeets = STATES.filter(s => counts[s] && match(s)).sort((a, b) => counts[b] - counts[a] || a.localeCompare(b));
    const others = STATES.filter(s => !counts[s] && match(s));
    const btn = s => `<button type="button" data-state="${esc(s)}"${s === cur ? ' aria-current="true"' : ''}><span>${esc(s)}</span>${counts[s] ? `<small>${counts[s]} meet${counts[s] === 1 ? '' : 's'}</small>` : ''}</button>`;
    dlg.querySelector('[data-sx-states]').innerHTML =
      (withMeets.length ? `<p class="sx-states-label">States with meets</p><div class="sx-states">${withMeets.map(btn).join('')}</div>` : '')
      + (others.length ? `<p class="sx-states-label">${withMeets.length ? 'Other states' : 'All states'}</p><div class="sx-states">${others.map(btn).join('')}</div>` : '')
      + (!withMeets.length && !others.length ? `<p class="sf-hint">No state matches “${esc(q)}”.</p>` : '');
  }

  async function openStatePicker() {
    closeDrawer();
    if (!dlg) {
      dlg = document.createElement('dialog');
      dlg.className = 'sf-dialog';
      dlg.setAttribute('aria-labelledby', 'sxStateTitle');
      dlg.innerHTML = `
        <div class="sf-dialog-head"><h2 class="sf-dialog-title" id="sxStateTitle">Choose your state</h2>
          <button type="button" class="sf-close" data-sx-close-state aria-label="Close"><i class="fas fa-times"></i></button></div>
        <div class="sf-dialog-body">
          <label class="sf-label" for="sxStateSearch">We'll show meets in this state</label>
          <div class="sf-search" style="margin-top:6px"><i class="fas fa-search"></i><input type="search" id="sxStateSearch" class="sf-input" placeholder="Type a state, e.g. Karnataka" autocomplete="off"></div>
          <div data-sx-states></div>
        </div>`;
      document.body.appendChild(dlg);
      dlg.addEventListener('click', e => {
        const b = e.target.closest('[data-state]');
        if (b) { SF.state.set(b.dataset.state); dlg.close(); return; }
        if (e.target.closest('[data-sx-close-state]') || e.target === dlg) dlg.close();
      });
      const input = dlg.querySelector('#sxStateSearch');
      input.addEventListener('input', () => renderStates(input.value.trim()));
      input.addEventListener('keydown', e => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        const first = dlg.querySelector('[data-state]');
        if (first) { SF.state.set(first.dataset.state); dlg.close(); }
      });
    }
    counts = counts || {};
    renderStates('');
    dlg.showModal();
    const input = dlg.querySelector('#sxStateSearch');
    input.value = '';
    input.focus();
    await loadCounts();
    if (dlg.open) renderStates(input.value.trim());
  }

  // ── Drawer ───────────────────────────────────────────────────
  function closeDrawer() {
    const d = document.getElementById('mobileMenu');
    if (d) d.classList.remove('active');
    const b = document.getElementById('sxMenuBtn');
    if (b) b.setAttribute('aria-expanded', 'false');
  }

  // ── Build ────────────────────────────────────────────────────
  function build() {
    const body = document.body;
    const old = document.querySelector('body > header.navbar');
    if (!old && body.dataset.shell !== 'public') return;

    const header = document.createElement('header');
    header.className = 'sx-header';
    header.id = 'navbar';
    header.innerHTML = headerHtml();
    if (old) old.replaceWith(header); else body.insertAdjacentElement('afterbegin', header);
    if (body.hasAttribute('data-shell-hero')) { header.classList.add('is-over-hero'); body.classList.add('sx-hero-page'); }

    // Replace the old phone menu and state picker with the shared ones
    document.querySelectorAll('#mobileMenu, #stateModal').forEach(el => el.remove());
    const drawer = document.createElement('nav');
    drawer.className = 'mobile-menu sx-drawer';
    drawer.id = 'mobileMenu';
    drawer.setAttribute('aria-label', 'Menu');
    drawer.innerHTML = drawerHtml();
    header.insertAdjacentElement('afterend', drawer);

    // Footer: the shared one everywhere
    if (!body.hasAttribute('data-no-footer')) {
      const f = document.createElement('footer');
      f.className = 'sx-footer';
      f.innerHTML = footerHtml();
      const oldF = document.querySelector('body > footer.footer, body > footer');
      if (oldF) oldF.replaceWith(f);
      else {
        // Right after the page's main content (its top-level block in <body>),
        // never before it: some pages have inline scripts near the top.
        const mains = body.querySelectorAll('main');
        let anchor = mains.length ? mains[mains.length - 1] : null;
        while (anchor && anchor.parentElement !== body) anchor = anchor.parentElement;
        if (!anchor) {
          const kids = Array.from(body.children).filter(el => el.tagName !== 'SCRIPT' && el !== f);
          anchor = kids[kids.length - 1] || null;
        }
        if (anchor) anchor.insertAdjacentElement('afterend', f); else body.appendChild(f);
      }
    }

    // Footer link groups fold away on phones: tap a heading to open it
    const footMq = matchMedia('(max-width: 640px)');
    const footToggles = () => document.querySelectorAll('.sx-foot-toggle');
    const syncFoot = () => footToggles().forEach(t => {
      if (footMq.matches) { t.removeAttribute('tabindex'); t.setAttribute('aria-expanded', String(t.closest('.sx-foot-col').classList.contains('is-open'))); }
      else { t.setAttribute('tabindex', '-1'); t.removeAttribute('aria-expanded'); }
    });
    footToggles().forEach(t => t.addEventListener('click', () => {
      if (!footMq.matches) return;
      const col = t.closest('.sx-foot-col');
      col.classList.toggle('is-open');
      t.setAttribute('aria-expanded', String(col.classList.contains('is-open')));
    }));
    if (footMq.addEventListener) footMq.addEventListener('change', syncFoot);
    syncFoot();

    // Wiring
    const menuBtn = document.getElementById('sxMenuBtn');
    menuBtn.addEventListener('click', () => {
      const open = !drawer.classList.contains('active');
      drawer.classList.toggle('active', open);
      menuBtn.setAttribute('aria-expanded', String(open));
      if (open) { const f = drawer.querySelector('a, button'); if (f) f.focus(); }
    });
    drawer.addEventListener('click', e => { if (e.target.closest('[data-sx-close], a')) closeDrawer(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') closeDrawer(); });
    document.addEventListener('click', e => { if (e.target.closest('[data-sx-open-state]')) { e.preventDefault(); openStatePicker(); } });

    const onScroll = () => header.classList.toggle('is-scrolled', window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });

    // Keep the account button in step with auth.js
    updateAccount();
    if (window.SwimAuth && typeof window.SwimAuth.updateNavButtons === 'function' && !window.SwimAuth.__sx) {
      const orig = window.SwimAuth.updateNavButtons;
      window.SwimAuth.updateNavButtons = function () { const r = orig.apply(this, arguments); try { updateAccount(); } catch (_) {} return r; };
      window.SwimAuth.__sx = true;
    }

    // Red pulse next to "Live results" while any meet in the chosen state is racing today
    showLiveDot();
    window.addEventListener('sf:state', showLiveDot);
  }

  async function showLiveDot() {
    if (!window.sb || !window.SwimMeetState) return;
    try {
      const today = new Date().toISOString().slice(0, 10);
      const { data } = await window.sb.from('tournaments').select('tournament_id, status, start_date, end_date')
        .lte('start_date', today).gte('end_date', today).eq('state', SF.state.get());
      const live = (data || []).some(t => window.SwimMeetState.phase(t) === 'ongoing');
      document.querySelectorAll('[data-sx-live]').forEach(d => { d.hidden = !live; });
    } catch (_) { /* optional */ }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build);
  else build();
})();
