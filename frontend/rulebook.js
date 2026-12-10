/* ============================================================
   SwimFest: Rule book on the meet page          rulebook.js
   ------------------------------------------------------------
   The meet's rules as a book: a cover, a contents page and one
   chapter per page, with a page turn between chapters (swipe on
   phones, arrow keys on desktop). "Find a rule" searches every
   chapter; "Read it all" shows every rule on one page for
   skimming or printing.

   Every number comes from the meet itself (age cut-off year,
   race limit, fees, deadline, swim-up), so the book is always
   right for the meet it sits on.

   Usage:  <div id="ruleBook"></div>
           SwimRuleBook.render(tournamentRow)   // again after load
   ============================================================ */
(function () {
  'use strict';

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = n => '₹' + Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 });
  const day = d => {
    if (!d) return '';
    const x = new Date(String(d).length === 10 ? d + 'T00:00:00' : d);
    return isNaN(x) ? '' : x.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
  };
  const reduceMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ── The chapters, written from the meet's own settings ──────
  function chapters(t) {
    t = t || {};
    const year = t.start_date ? new Date(t.start_date).getFullYear() : new Date().getFullYear();
    const cap = t.max_individual_events || 3;
    const fee = t.reg_fee_amount != null ? money(t.reg_fee_amount) : null;
    const relay = t.relay_add_on_fee != null && Number(t.relay_add_on_fee) > 0 ? money(t.relay_add_on_fee) : null;
    const offline = t.gateway_option === 'OPTION_B_NO_GATEWAY';
    const platform = offline ? 0 : (t.platform_fee != null ? Number(t.platform_fee) : 50);
    const offered = Array.isArray(t.events_offered) && t.events_offered.length ? t.events_offered : null;
    const imOffered = !offered || offered.includes('100m Individual Medley');
    const deadline = day(t.registration_deadline);
    const start = day(t.start_date);
    const groups = [['U-10', 8, 9], ['U-12', 10, 11], ['U-14', 12, 13], ['U-16', 14, 15]];

    return [
      {
        id: 'age', icon: 'users', title: 'Who can enter',
        lead: `Swimmers aged 8 to 15, grouped by their age on 31 December ${year}.`,
        html: `
          <table class="rb-table">
            <thead><tr><th>Age group</th><th>Born in</th><th>Age on 31 Dec ${year}</th></tr></thead>
            <tbody>${groups.map(([g, lo, hi]) => `<tr><td><strong>${g}</strong></td><td>${year - hi}–${year - lo}</td><td>${lo}–${hi}</td></tr>`).join('')}</tbody>
          </table>
          <ul>
            <li>The age group comes from the date of birth. You can't choose it.</li>
            <li>Swimmers younger than 8 or older than 15 on that date can't enter this meet.</li>
            <li>Boys and girls race in separate events.</li>
          </ul>`,
      },
      {
        id: 'medal', icon: 'ban', title: 'Non-medalists only',
        lead: 'This meet is for swimmers who have not yet won an individual medal at a major meet.',
        html: `
          <div class="rb-callout rb-no"><strong>Not allowed:</strong> anyone who has won an individual gold, silver or bronze at a State, Zonal or National meet, or at a recognised school meet (CBSE National, SGFI, ICSE, DYES).</div>
          <div class="rb-callout rb-yes"><strong>Allowed:</strong> relay medallists, and swimmers who have only won at club or school level.</div>
          <ul>
            <li>A parent or coach signs an undertaking that the swimmer qualifies (see <em>Documents</em>).</li>
          </ul>`,
      },
      {
        id: 'team', icon: 'building-columns', title: 'One school or one academy',
        lead: 'Each swimmer represents a single team at this meet.',
        html: `
          <ul>
            <li>Enter under <strong>either</strong> a school <strong>or</strong> an academy (club), not both.</li>
            <li>You can pick an academy from the list when you register, or type the school's name.</li>
          </ul>`,
      },
      {
        id: 'races', icon: 'swimmer', title: 'Races',
        lead: `Each swimmer can enter up to ${cap} individual race${cap === 1 ? '' : 's'}.`,
        html: `
          <ul>
            <li>50 m and 100 m of the same stroke are <strong>two separate races</strong> and both count toward the limit of ${cap}.</li>
            ${imOffered ? '<li>The 100 m Individual Medley is optional and is <strong>on top of</strong> the race limit.</li>' : ''}
            ${relay ? '<li>Relays are entered by the team and charged separately.</li>' : ''}
            <li>${t.allow_swim_up
              ? '<strong>Swim-up is allowed:</strong> a swimmer may race in the next older age group instead of their own.'
              : '<strong>No swim-up:</strong> swimmers race only in their own age group.'}</li>
          </ul>
          ${offered ? `<p class="rb-sub">Races at this meet</p><div class="rb-chips">${offered.map(r => `<span>${esc(r)}</span>`).join('')}</div>` : ''}`,
      },
      {
        id: 'fees', icon: 'rupee-sign', title: 'Entering and paying',
        lead: deadline ? `Entries close on ${deadline}.` : 'Entries close on the deadline shown on this page.',
        html: `
          <table class="rb-table rb-table-fees"><tbody>
            ${fee ? `<tr><td>Entry fee (up to ${cap} races${imOffered ? ' + IM' : ''})</td><td>${fee}</td></tr>` : ''}
            ${relay ? `<tr><td>Relay, per team</td><td>${relay}</td></tr>` : ''}
            ${platform ? `<tr><td>Platform fee (incl. GST)</td><td>${money(platform)}</td></tr>` : ''}
          </tbody></table>
          <ol class="rb-steps">
            <li>Register the swimmer and pick the races.</li>
            <li>The organizer checks the entry and documents.</li>
            <li>You get an email once it is approved.</li>
            <li>${offline ? 'Pay the organizer directly, as they tell you.' : 'Pay online from <a href="profile.html">My profile</a>. The entry is confirmed once paid.'}</li>
          </ol>`,
      },
      {
        id: 'docs', icon: 'file-alt', title: 'Documents',
        lead: 'Upload both when you register, and bring the originals to the pool.',
        html: `
          <ol>
            <li><strong>Age proof:</strong> birth certificate or Aadhaar card.</li>
            <li><strong>Signed undertaking:</strong> the non-medalist form, signed by the parent or coach.</li>
          </ol>
          <ul>
            <li>A photo or PDF, up to 5 MB each.</li>
            <li>Only the organizers can see these documents.</li>
            <li>You can't submit the entry until both are attached.</li>
          </ul>`,
      },
      {
        id: 'raceday', icon: 'stopwatch', title: 'Race day',
        lead: start ? `Racing starts on ${start}.` : 'Racing starts on the meet date.',
        html: `
          <ul>
            <li>Heats are drawn after entries close and published on <a href="heatsheets.html${t.tournament_id ? '?t=' + encodeURIComponent(t.tournament_id) : ''}">Heat sheets</a> before racing starts.</li>
            <li>Swimmers are seeded by the entry time you gave: slowest heats first, fastest heat last. Swimmers with no time (NT) go in the earliest heats.</li>
            <li>Bring the original age proof and signed undertaking to the pool.</li>
            <li>Results appear on <a href="live.html${t.tournament_id ? '?t=' + encodeURIComponent(t.tournament_id) : ''}">Live results</a> as each race finishes.</li>
          </ul>`,
      },
      {
        id: 'refunds', icon: 'receipt', title: 'Withdrawals and refunds',
        lead: 'The short version. The full policy is on the Refunds page.',
        html: `
          <ul>
            <li><strong>Before entries close:</strong> ask the organizer to withdraw the entry.</li>
            <li><strong>After entries close:</strong> heats are being drawn, so entry fees are usually not refunded.</li>
            <li><strong>Entry declined after you paid:</strong> full refund of the entry fee.</li>
            <li><strong>Meet cancelled:</strong> full refund. <strong>Postponed:</strong> your entry moves to the new date, or you can ask for a refund.</li>
            <li>Platform and payment fees are not refundable once paid.</li>
          </ul>
          <p><a href="legal.html#refund">Read the full refund policy</a></p>`,
      },
    ];
  }

  // ── State ───────────────────────────────────────────────────
  let root = null, meet = {}, book = [], view = 'cover', page = 0, query = '', busy = false;

  function render(t) {
    root = root || document.getElementById('ruleBook');
    if (!root) return;
    meet = t || meet || {};
    book = chapters(meet);
    if (view === 'cover') drawCover();
    else if (view === 'all') drawAll();
    else drawBook(false);
  }

  // ── Cover ───────────────────────────────────────────────────
  function drawCover() {
    view = 'cover';
    const year = meet.start_date ? new Date(meet.start_date).getFullYear() : '';
    root.innerHTML = `
      <div class="rb-cover-wrap">
        <div class="rb-cover-stage">
          <button type="button" class="rb-cover" data-rb-open="0" aria-label="Open the rule book">
            <span class="rb-cover-spine" aria-hidden="true"></span>
            <span class="rb-cover-brand">SwimFest</span>
            <span class="rb-cover-emblem" aria-hidden="true"><i class="fas fa-book-open"></i></span>
            <span class="rb-cover-title">Rule book</span>
            <span class="rb-cover-meet">${esc(meet.title || 'This meet')}</span>
            ${year && !String(meet.title || '').includes(String(year)) ? `<span class="rb-cover-year">${year}</span>` : ''}
            <span class="rb-cover-cta">Open <i class="fas fa-arrow-right"></i></span>
          </button>
        </div>
        <div class="rb-cover-side">
          <h2>Everything to know before you enter</h2>
          <p>${book.length} short chapters: who can enter, races, fees, documents, race day and refunds. Open the book, or jump to a chapter.</p>
          <ol class="rb-cover-toc">
            ${book.map((c, i) => `<li><button type="button" data-rb-open="${i}"><span>${i + 1}</span>${esc(c.title)}</button></li>`).join('')}
          </ol>
          <div class="rb-cover-actions">
            <button type="button" class="sf-btn sf-btn-primary" data-rb-open="0"><i class="fas fa-book-open"></i> Open the rule book</button>
            <button type="button" class="sf-btn sf-btn-ghost" data-rb-all><i class="fas fa-align-left"></i> Read it all on one page</button>
          </div>
        </div>
      </div>`;
  }

  // ── Open book ───────────────────────────────────────────────
  function tocHtml() {
    const q = query.trim().toLowerCase();
    if (q) {
      const hits = [];
      book.forEach((c, i) => {
        const text = (c.title + '. ' + c.lead + ' ' + c.html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ');
        const at = text.toLowerCase().indexOf(q);
        if (at >= 0) {
          const from = Math.max(0, at - 40), to = Math.min(text.length, at + q.length + 60);
          const snip = (from ? '…' : '') + esc(text.slice(from, at)) + '<mark>' + esc(text.slice(at, at + q.length)) + '</mark>' + esc(text.slice(at + q.length, to)) + (to < text.length ? '…' : '');
          hits.push(`<li><button type="button" data-rb-go="${i}"><span>${i + 1}</span><b>${esc(c.title)}</b><small>${snip}</small></button></li>`);
        }
      });
      return hits.length
        ? `<ol class="rb-toc rb-hits">${hits.join('')}</ol>`
        : `<p class="rb-nohit">No rule mentions “${esc(query)}”. Try a shorter word, like “fee” or “age”.</p>`;
    }
    return `<ol class="rb-toc">${book.map((c, i) =>
      `<li><button type="button" data-rb-go="${i}"${i === page ? ' aria-current="true"' : ''}><span>${i + 1}</span>${esc(c.title)}</button></li>`).join('')}</ol>`;
  }

  function chapterHtml(i) {
    const c = book[i];
    return `
      <p class="rb-kicker"><i class="fas fa-${c.icon}"></i> Chapter ${i + 1}</p>
      <h3 class="rb-h">${esc(c.title)}</h3>
      <p class="rb-lead">${esc(c.lead)}</p>
      <div class="rb-body">${c.html}</div>
      <p class="rb-folio" aria-hidden="true">${i + 1}</p>`;
  }

  function drawBook(focus) {
    view = 'book';
    root.innerHTML = `
      <div class="rb-book" tabindex="-1" aria-label="Rule book. Use the left and right arrow keys to turn pages.">
        <div class="rb-left">
          <div class="rb-left-head">
            <span class="rb-left-title"><i class="fas fa-book-open"></i> Contents</span>
            <button type="button" class="rb-link" data-rb-close><i class="fas fa-times"></i> Close</button>
          </div>
          <label class="rb-search">
            <i class="fas fa-search" aria-hidden="true"></i>
            <input type="search" placeholder="Find a rule, e.g. refund" aria-label="Find a rule" value="${esc(query)}" data-rb-search>
          </label>
          <div data-rb-toc>${tocHtml()}</div>
          <button type="button" class="rb-link rb-all-link" data-rb-all><i class="fas fa-align-left"></i> Read it all on one page</button>
        </div>
        <div class="rb-right">
          <article class="rb-page" data-rb-page aria-live="polite">${chapterHtml(page)}</article>
          <div class="rb-pager">
            <button type="button" class="rb-turn" data-rb-prev ${page === 0 ? 'disabled' : ''} aria-label="Previous chapter"><i class="fas fa-arrow-left"></i><span>Previous</span></button>
            <span class="rb-count">Chapter ${page + 1} of ${book.length}</span>
            <button type="button" class="rb-turn rb-turn-next" data-rb-next ${page === book.length - 1 ? 'disabled' : ''} aria-label="Next chapter"><span>Next</span><i class="fas fa-arrow-right"></i></button>
          </div>
        </div>
      </div>`;
    highlight();
    showCurrentInToc();
    // Focus the book so arrow keys turn pages; only show the focus ring
    // when the book was opened from the keyboard.
    if (focus) root.querySelector('.rb-book').focus({ preventScroll: true, focusVisible: focus === 'key' });
  }

  // Phones: keep the open chapter visible in the sideways contents strip
  function showCurrentInToc() {
    const toc = root.querySelector('.rb-toc'), cur = toc && toc.querySelector('[aria-current]');
    if (toc && cur && toc.scrollWidth > toc.clientWidth) toc.scrollLeft = cur.parentElement.offsetLeft - toc.offsetLeft - 12;
  }

  // Mark the search word inside the open chapter
  function highlight() {
    const q = query.trim();
    const pageEl = root.querySelector('[data-rb-page]');
    if (!q || !pageEl) return;
    const walker = document.createTreeWalker(pageEl, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    const ql = q.toLowerCase();
    nodes.forEach(n => {
      const at = n.nodeValue.toLowerCase().indexOf(ql);
      if (at < 0) return;
      const mid = n.splitText(at);
      mid.splitText(q.length);
      const m = document.createElement('mark');
      m.textContent = mid.nodeValue;
      mid.replaceWith(m);
    });
  }

  // Turn to chapter `to`, with a page flipping over the spine
  function turn(to) {
    if (busy || to < 0 || to >= book.length || to === page) return;
    const pageEl = root.querySelector('[data-rb-page]');
    const forward = to > page;
    const oldHtml = pageEl ? pageEl.innerHTML : '';
    page = to;
    const update = () => {
      const p = root.querySelector('[data-rb-page]');
      if (p) { p.innerHTML = chapterHtml(page); p.scrollTop = 0; }   // each chapter starts at its top
      root.querySelector('[data-rb-toc]').innerHTML = tocHtml();
      root.querySelector('[data-rb-prev]').disabled = page === 0;
      root.querySelector('[data-rb-next]').disabled = page === book.length - 1;
      root.querySelector('.rb-count').textContent = `Chapter ${page + 1} of ${book.length}`;
      highlight();
      showCurrentInToc();
    };
    if (!pageEl || reduceMotion()) { update(); return; }

    // A loose sheet that swings over the spine: the old page leaves going
    // forward; the new page arrives going back.
    busy = true;
    const sheet = document.createElement('div');
    sheet.className = 'rb-sheet ' + (forward ? 'rb-sheet-out' : 'rb-sheet-in');
    sheet.setAttribute('aria-hidden', 'true');
    sheet.innerHTML = `<div class="rb-page">${forward ? oldHtml : chapterHtml(page)}</div>`;
    sheet.style.height = pageEl.offsetHeight + 'px';
    const oldScroll = pageEl.scrollTop;
    if (forward) update();
    pageEl.parentElement.appendChild(sheet);
    if (forward) sheet.firstElementChild.scrollTop = oldScroll;   // the leaving page keeps its place
    const done = () => {
      sheet.remove();
      if (!forward) update();
      busy = false;
    };
    sheet.addEventListener('animationend', done, { once: true });
    setTimeout(() => { if (sheet.isConnected) done(); }, 900);
  }

  // ── Everything on one page ──────────────────────────────────
  function drawAll() {
    view = 'all';
    root.innerHTML = `
      <div class="rb-all">
        <div class="rb-all-head">
          <h2><i class="fas fa-book"></i> Rule book${meet.title ? ': ' + esc(meet.title) : ''}</h2>
          <div class="rb-all-actions">
            <button type="button" class="sf-btn sf-btn-ghost sf-btn-sm" data-rb-open="${page}"><i class="fas fa-book-open"></i> Back to the book</button>
            <button type="button" class="sf-btn sf-btn-ghost sf-btn-sm" data-rb-print><i class="fas fa-print"></i> Print</button>
          </div>
        </div>
        ${book.map((c, i) => `<section class="rb-all-ch" id="rb-ch-${c.id}">
            <p class="rb-kicker">Chapter ${i + 1}</p>
            <h3 class="rb-h">${esc(c.title)}</h3>
            <p class="rb-lead">${esc(c.lead)}</p>
            <div class="rb-body">${c.html}</div>
          </section>`).join('')}
      </div>`;
  }

  // ── Wiring (delegated, so redraws need no rebinding) ────────
  // Bring the whole book on screen if part of it is hidden
  function keepInView() {
    const b = root.querySelector('.rb-book');
    if (!b) return;
    const r = b.getBoundingClientRect();
    if (r.top < 60 || r.bottom > window.innerHeight) b.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'center' });
  }

  function open(i, how) {
    page = Math.max(0, Math.min(book.length - 1, i || 0));
    const focus = how || true;
    const cover = root.querySelector('.rb-cover');
    if (view === 'cover' && cover && !reduceMotion()) {
      busy = true;
      cover.classList.add('is-opening');
      setTimeout(() => { busy = false; drawBook(focus); keepInView(); }, 520);
    } else { drawBook(focus); keepInView(); }
  }

  function wire() {
    root = document.getElementById('ruleBook');
    if (!root) return;

    root.addEventListener('click', e => {
      const b = e.target.closest('button, a');
      if (!b || !root.contains(b) || busy) return;
      if (b.hasAttribute('data-rb-open')) open(Number(b.getAttribute('data-rb-open')), e.detail === 0 ? 'key' : 'mouse');
      else if (b.hasAttribute('data-rb-go')) {
        const to = Number(b.getAttribute('data-rb-go'));
        if (to === page) return;
        turn(to);
        keepInView();
      }
      else if (b.hasAttribute('data-rb-next')) turn(page + 1);
      else if (b.hasAttribute('data-rb-prev')) turn(page - 1);
      else if (b.hasAttribute('data-rb-all')) { drawAll(); root.scrollIntoView({ block: 'start' }); }
      else if (b.hasAttribute('data-rb-close')) { query = ''; drawCover(); }
      else if (b.hasAttribute('data-rb-print')) window.print();
    });

    root.addEventListener('input', e => {
      if (!e.target.matches('[data-rb-search]')) return;
      query = e.target.value;
      root.querySelector('[data-rb-toc]').innerHTML = tocHtml();
      // Re-mark the open page for the new word
      const p = root.querySelector('[data-rb-page]');
      if (p) { p.innerHTML = chapterHtml(page); highlight(); }
    });

    root.addEventListener('keydown', e => {
      if (view !== 'book' || e.target.matches('input, textarea, select')) return;
      if (e.key === 'ArrowRight') { e.preventDefault(); turn(page + 1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); turn(page - 1); }
    });

    // Swipe on phones
    let x0 = null, y0 = null;
    root.addEventListener('touchstart', e => {
      if (view !== 'book' || !e.target.closest('.rb-right')) return;
      x0 = e.touches[0].clientX; y0 = e.touches[0].clientY;
    }, { passive: true });
    root.addEventListener('touchend', e => {
      if (x0 == null) return;
      const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
      x0 = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) turn(page + (dx < 0 ? 1 : -1));
    }, { passive: true });

    render({});
  }

  window.SwimRuleBook = { render };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();
})();
