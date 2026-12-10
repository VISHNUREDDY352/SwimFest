/* ============================================================
   SwimFest charts (no library)                    core/charts.js
   Small SVG/HTML charts that share one look:
   thin marks, 4px rounded data ends, hairline grid, one tooltip,
   a legend for 2+ series, and a table view on every chart.

     SFCharts.card(host, { title, sub, legend, table, wide }) → { card, plot }
     SFCharts.tiles(host, [{ label, value, note }])
     SFCharts.line(plot, { labels, series:[{ name, color, values }], fmt })
     SFCharts.columns(plot, { cats, series:[{ name, color, values }], fmt })
     SFCharts.hbars(plot, { rows:[{ label, value }], color, fmt })
     SFCharts.stacked(plot, { rows:[{ label, parts:[…] }], series:[{ name, color }], fmt })
     SFCharts.empty(plot, text)
   Palette: categorical slots 1–2 of the validated reference palette
   (blue, orange). Text always uses the ink colours, never a series colour.
   ============================================================ */
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  const C = { s1: '#257de0', s2: '#f47230', grid: '#e7e7e7', axis: '#c2c2c2', ink: '#191919', ink2: '#666666', surface: '#ffffff' };
  const nf = new Intl.NumberFormat('en-IN');
  const compactNf = new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 });

  const fmt = {
    num: v => nf.format(Math.round(v || 0)),
    money: v => '₹' + nf.format(Math.round(v || 0)),
    compact: v => (Math.abs(v) < 10000 ? nf.format(Math.round(v)) : compactNf.format(v)),
    compactMoney: v => '₹' + (Math.abs(v) < 10000 ? nf.format(Math.round(v)) : compactNf.format(v)),
  };

  function h(tag, attrs, text) {
    const e = document.createElement(tag);
    if (attrs) for (const k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]);
    if (text != null) e.textContent = text;
    return e;
  }
  function s(tag, attrs) {
    const e = document.createElementNS(NS, tag);
    if (attrs) for (const k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]);
    return e;
  }

  // ── One tooltip for every chart (values lead, names follow) ──
  let tip;
  function showTip(title, rows, x, y) {
    if (!tip) { tip = h('div', { class: 'sfc-tip', role: 'status' }); document.body.appendChild(tip); }
    tip.replaceChildren();
    if (title) tip.appendChild(h('div', { class: 'sfc-tip-title' }, title));
    rows.forEach(r => {
      const row = h('div', { class: 'sfc-tip-row' });
      const key = h('span', { class: 'sfc-key' + (r.kind === 'line' ? ' is-line' : '') });
      key.style.background = r.color;
      row.append(key, h('b', null, r.value), h('span', null, r.name));
      tip.appendChild(row);
    });
    tip.hidden = false;
    const w = tip.offsetWidth, ht = tip.offsetHeight;
    let left = x + 14, top = y + 14;
    if (left + w > innerWidth - 8) left = x - w - 14;
    if (top + ht > innerHeight - 8) top = y - ht - 14;
    tip.style.left = Math.max(8, left) + 'px';
    tip.style.top = Math.max(8, top) + 'px';
  }
  function hideTip() { if (tip) tip.hidden = true; }
  function tipAtEl(el, title, rows) { const r = el.getBoundingClientRect(); showTip(title, rows, r.left + r.width / 2, r.top); }

  // Clean axis ticks: 0 … a round top
  function niceMax(v) {
    if (v <= 0) return 4;
    const p = Math.pow(10, Math.floor(Math.log10(v)));
    const n = v / p;
    const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
    return step * p;
  }
  function ticks(max) { return [0, .25, .5, .75, 1].map(f => max * f); }

  // Path for a column: square at the baseline, 4px rounded at the top
  function colPath(x, y, w, hgt) {
    const r = Math.min(4, w / 2, hgt);
    if (hgt <= 0) return '';
    return `M${x},${y + hgt}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + hgt}Z`;
  }

  // Redraw on width change
  function responsive(plot, draw) {
    let last = 0;
    const run = () => { const w = plot.clientWidth; if (w && Math.abs(w - last) > 2) { last = w; draw(w); } };
    if (window.ResizeObserver) new ResizeObserver(run).observe(plot);
    else addEventListener('resize', run);
    run();
  }

  // ── Card: title, subtitle, legend, plot, table view ──
  function card(host, opts) {
    const c = h('section', { class: 'sfc-card' + (opts.wide ? ' is-wide' : '') });
    const head = h('div', { class: 'sfc-head' });
    const titles = h('div');
    titles.appendChild(h('h3', { class: 'sfc-title' }, opts.title));
    if (opts.sub) titles.appendChild(h('p', { class: 'sfc-sub' }, opts.sub));
    head.appendChild(titles);
    const plot = h('div', { class: 'sfc-plot' });
    const tableWrap = h('div', { class: 'sfc-tablewrap', hidden: '' });
    if (opts.table && opts.table.rows.length) {
      const btn = h('button', { type: 'button', class: 'sfc-toggle', 'aria-pressed': 'false' }, 'Table');
      btn.addEventListener('click', () => {
        const on = btn.getAttribute('aria-pressed') !== 'true';
        btn.setAttribute('aria-pressed', String(on));
        btn.textContent = on ? 'Chart' : 'Table';
        tableWrap.hidden = !on; plot.hidden = on;
        if (legend) legend.hidden = on;
      });
      head.appendChild(btn);
      const tbl = h('table', { class: 'sfc-table' });
      const tr = h('tr');
      opts.table.head.forEach((t, i) => tr.appendChild(h('th', { scope: 'col', class: i ? 'num' : null }, t)));
      tbl.appendChild(h('thead')).appendChild(tr);
      const tb = h('tbody');
      opts.table.rows.forEach(r => {
        const row = h('tr');
        r.forEach((v, i) => row.appendChild(h(i ? 'td' : 'th', i ? { class: 'num' } : { scope: 'row' }, v)));
        tb.appendChild(row);
      });
      tbl.appendChild(tb);
      tableWrap.appendChild(tbl);
    }
    c.appendChild(head);
    let legend = null;
    if (opts.legend && opts.legend.length > 1) {
      legend = h('ul', { class: 'sfc-legend' });
      opts.legend.forEach(l => {
        const li = h('li');
        const sw = h('span', { class: 'sfc-swatch' + (l.kind === 'line' ? ' is-line' : '') });
        sw.style.background = l.color;
        li.append(sw, document.createTextNode(l.name));
        legend.appendChild(li);
      });
      c.appendChild(legend);
    }
    c.append(plot, tableWrap);
    host.appendChild(c);
    return { card: c, plot };
  }

  function empty(plot, text) { plot.replaceChildren(h('p', { class: 'sfc-empty' }, text)); }

  // ── Stat tiles ──
  function tiles(host, items) {
    const wrap = h('div', { class: 'sfc-tiles' });
    items.forEach(t => {
      const d = h('div', { class: 'sfc-tile' });
      d.append(h('p', { class: 'sfc-tile-label' }, t.label), h('p', { class: 'sfc-tile-value' }, t.value));
      if (t.note) d.appendChild(h('p', { class: 'sfc-tile-note' }, t.note));
      wrap.appendChild(d);
    });
    host.appendChild(wrap);
  }

  // ── Line (+10% area wash), crosshair tooltip, value at the end ──
  function line(plot, o) {
    const f = o.fmt || fmt.num, yAxisFmt = o.axisFmt || fmt.compact;
    const n = o.labels.length;
    responsive(plot, W => {
      const H = o.height || 220, m = { l: 46, r: 56, t: 14, b: 28 };
      const iw = W - m.l - m.r, ih = H - m.t - m.b;
      const max = niceMax(Math.max(1, ...o.series.flatMap(se => se.values)));
      const X = i => m.l + (n === 1 ? iw / 2 : (i * iw) / (n - 1));
      const Y = v => m.t + ih - (v / max) * ih;
      const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'sfc-svg', role: 'img', tabindex: '0',
        'aria-label': `${o.title || 'Line chart'}. Use the left and right arrow keys to read each point.` });
      ticks(max).forEach(t => {
        svg.appendChild(s('line', { x1: m.l, x2: W - m.r, y1: Y(t), y2: Y(t), stroke: t ? C.grid : C.axis, 'stroke-width': 1 }));
        const lab = s('text', { x: m.l - 8, y: Y(t) + 4, 'text-anchor': 'end', class: 'sfc-tick' }); lab.textContent = yAxisFmt(t); svg.appendChild(lab);
      });
      const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(iw / 70))));
      o.labels.forEach((l, i) => {
        if (i !== n - 1 && (i % every || n - 1 - i < every)) return;   // never crowd the last label
        const t = s('text', { x: X(i), y: H - 8, 'text-anchor': i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle', class: 'sfc-tick' });
        t.textContent = l; svg.appendChild(t);
      });
      o.series.forEach(se => {
        const pts = se.values.map((v, i) => `${X(i)},${Y(v)}`);
        if (n > 1) {
          svg.appendChild(s('path', { d: `M${X(0)},${Y(0)}L${pts.join('L')}L${X(n - 1)},${Y(0)}Z`, fill: se.color, 'fill-opacity': .1 }));
          svg.appendChild(s('path', { d: 'M' + pts.join('L'), fill: 'none', stroke: se.color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
        }
        const lx = X(n - 1), ly = Y(se.values[n - 1] || 0);
        svg.appendChild(s('circle', { cx: lx, cy: ly, r: 5, fill: se.color, stroke: C.surface, 'stroke-width': 2 }));
        const end = s('text', { x: lx + 9, y: ly + 4, class: 'sfc-endlabel' }); end.textContent = f(se.values[n - 1] || 0); svg.appendChild(end);
      });
      // Crosshair: a hairline that snaps to the nearest point
      const cross = s('line', { y1: m.t, y2: m.t + ih, stroke: C.axis, 'stroke-width': 1, visibility: 'hidden' });
      const dots = o.series.map(se => s('circle', { r: 5, fill: se.color, stroke: C.surface, 'stroke-width': 2, visibility: 'hidden' }));
      svg.append(cross, ...dots);
      const hit = s('rect', { x: m.l - 10, y: 0, width: iw + 20, height: H, fill: 'transparent' });
      svg.appendChild(hit);
      let idx = n - 1;
      const show = (i, cx, cy) => {
        idx = Math.max(0, Math.min(n - 1, i));
        cross.setAttribute('x1', X(idx)); cross.setAttribute('x2', X(idx)); cross.setAttribute('visibility', 'visible');
        dots.forEach((d, k) => { d.setAttribute('cx', X(idx)); d.setAttribute('cy', Y(o.series[k].values[idx] || 0)); d.setAttribute('visibility', 'visible'); });
        const rows = o.series.map(se => ({ name: se.name, value: f(se.values[idx] || 0), color: se.color, kind: 'line' }));
        if (cx == null) { const r = svg.getBoundingClientRect(); cx = r.left + (X(idx) / W) * r.width; cy = r.top + m.t; }
        showTip(o.labels[idx], rows, cx, cy);
      };
      const off = () => { cross.setAttribute('visibility', 'hidden'); dots.forEach(d => d.setAttribute('visibility', 'hidden')); hideTip(); };
      hit.addEventListener('pointermove', e => {
        const r = svg.getBoundingClientRect();
        const x = ((e.clientX - r.left) / r.width) * W;
        show(n === 1 ? 0 : Math.round(((x - m.l) / iw) * (n - 1)), e.clientX, e.clientY);
      });
      hit.addEventListener('pointerleave', off);
      svg.addEventListener('focus', () => show(idx));
      svg.addEventListener('blur', off);
      svg.addEventListener('keydown', e => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); show(idx + (e.key === 'ArrowRight' ? 1 : -1)); }
      });
      plot.replaceChildren(svg);
    });
  }

  // ── Grouped columns: one hit area per group, tooltip lists every series ──
  function columns(plot, o) {
    const f = o.fmt || fmt.num;
    responsive(plot, W => {
      const H = o.height || 220, m = { l: 40, r: 8, t: 14, b: 28 };
      const iw = W - m.l - m.r, ih = H - m.t - m.b;
      const max = niceMax(Math.max(1, ...o.series.flatMap(se => se.values)));
      const Y = v => m.t + ih - (v / max) * ih;
      const band = iw / o.cats.length;
      const bw = Math.min(24, (band * .7) / o.series.length);
      const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: 'sfc-svg', role: 'group', 'aria-label': o.title || 'Column chart' });
      ticks(max).forEach(t => {
        svg.appendChild(s('line', { x1: m.l, x2: W - m.r, y1: Y(t), y2: Y(t), stroke: t ? C.grid : C.axis, 'stroke-width': 1 }));
        const lab = s('text', { x: m.l - 8, y: Y(t) + 4, 'text-anchor': 'end', class: 'sfc-tick' }); lab.textContent = fmt.compact(t); svg.appendChild(lab);
      });
      o.cats.forEach((cat, ci) => {
        const g = s('g', { tabindex: '0', role: 'img', class: 'sfc-hitgroup',
          'aria-label': `${cat}: ` + o.series.map(se => `${se.name} ${f(se.values[ci] || 0)}`).join(', ') });
        const gx = m.l + band * ci;
        g.appendChild(s('rect', { x: gx, y: m.t, width: band, height: ih, fill: 'transparent', class: 'sfc-hit' }));
        const total = o.series.length * bw + (o.series.length - 1) * 2;   // 2px gap between touching columns
        o.series.forEach((se, si) => {
          const v = se.values[ci] || 0, x = gx + (band - total) / 2 + si * (bw + 2);
          if (v > 0) g.appendChild(s('path', { d: colPath(x, Y(v), bw, Y(0) - Y(v)), fill: se.color, class: 'sfc-mark' }));
        });
        const lab = s('text', { x: gx + band / 2, y: H - 8, 'text-anchor': 'middle', class: 'sfc-tick' }); lab.textContent = cat; g.appendChild(lab);
        const rows = () => o.series.map(se => ({ name: se.name, value: f(se.values[ci] || 0), color: se.color }));
        g.addEventListener('pointermove', e => showTip(cat, rows(), e.clientX, e.clientY));
        g.addEventListener('pointerleave', hideTip);
        g.addEventListener('focus', () => tipAtEl(g, cat, rows()));
        g.addEventListener('blur', hideTip);
        svg.appendChild(g);
      });
      plot.replaceChildren(svg);
    });
  }

  // ── Horizontal bars (HTML): label | bar | value at the tip ──
  function barRows(plot, rows, max, build) {
    const list = h('div', { class: 'sfc-hbars', role: 'list' });
    rows.forEach(r => {
      const row = h('div', { class: 'sfc-hrow', role: 'listitem', tabindex: '0' });
      const label = h('span', { class: 'sfc-hlabel', title: r.label }, r.label);
      const track = h('span', { class: 'sfc-htrack' });
      const val = h('span', { class: 'sfc-hval' });
      build(r, track, val, row, max);
      row.append(label, track, val);
      list.appendChild(row);
    });
    plot.replaceChildren(list);
  }
  function hbars(plot, o) {
    const f = o.fmt || fmt.num, color = o.color || C.s1;
    if (!o.rows.length) return empty(plot, o.emptyText || 'Nothing to show yet.');
    const max = Math.max(1, ...o.rows.map(r => r.value));
    barRows(plot, o.rows, max, (r, track, val, row) => {
      const bar = h('span', { class: 'sfc-hbar' });
      bar.style.width = Math.max(r.value ? 1.5 : 0, (r.value / max) * 100) + '%';
      bar.style.background = color;
      track.appendChild(bar);
      val.textContent = f(r.value);
      row.setAttribute('aria-label', `${r.label}: ${f(r.value)}`);
      const rows = () => [{ name: o.seriesName || r.label, value: f(r.value), color }];
      row.addEventListener('pointermove', e => showTip(r.label, rows(), e.clientX, e.clientY));
      row.addEventListener('pointerleave', hideTip);
      row.addEventListener('focus', () => tipAtEl(bar, r.label, rows()));
      row.addEventListener('blur', hideTip);
    });
  }
  // Stacked horizontal bars, 2px surface gap between parts, total at the tip
  function stacked(plot, o) {
    const f = o.fmt || fmt.num;
    if (!o.rows.length) return empty(plot, o.emptyText || 'Nothing to show yet.');
    const max = Math.max(1, ...o.rows.map(r => r.parts.reduce((a, b) => a + b, 0)));
    barRows(plot, o.rows, max, (r, track, val, row) => {
      const total = r.parts.reduce((a, b) => a + b, 0);
      const bar = h('span', { class: 'sfc-hbar is-stack' });
      bar.style.width = Math.max(total ? 1.5 : 0, (total / max) * 100) + '%';
      r.parts.forEach((p, i) => {
        if (!p) return;
        const seg = h('span', { class: 'sfc-seg' });
        seg.style.flexGrow = p; seg.style.background = o.series[i].color;
        bar.appendChild(seg);
      });
      track.appendChild(bar);
      val.textContent = f(total);
      row.setAttribute('aria-label', `${r.label}: ` + o.series.map((se, i) => `${se.name} ${f(r.parts[i] || 0)}`).join(', '));
      const rows = () => o.series.map((se, i) => ({ name: se.name, value: f(r.parts[i] || 0), color: se.color }));
      row.addEventListener('pointermove', e => showTip(r.label, rows(), e.clientX, e.clientY));
      row.addEventListener('pointerleave', hideTip);
      row.addEventListener('focus', () => tipAtEl(bar, r.label, rows()));
      row.addEventListener('blur', hideTip);
    });
  }

  addEventListener('scroll', hideTip, { passive: true });
  window.SFCharts = { C, fmt, card, tiles, line, columns, hbars, stacked, empty };
})();
