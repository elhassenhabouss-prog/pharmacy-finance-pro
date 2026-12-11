// Lightweight interactive SVG charts (line/area and bars).
// Pointer + touch scrubbing, keyboard navigation (←/→, Home/End), responsive via ResizeObserver.
// Time flows left→right in both languages (financial convention); labels stay localized.

import { formatCompact } from '../core/money.js';

const NS = 'http://www.w3.org/2000/svg';

function niceScale(min, max, ticks = 4) {
  if (min === max) { max = min + 1; min = Math.min(0, min - 1); }
  const span = max - min;
  const step0 = span / ticks;
  const mag = Math.pow(10, Math.floor(Math.log10(step0)));
  const norm = step0 / mag;
  const step = (norm >= 5 ? 10 : norm >= 2 ? 5 : norm >= 1 ? 2 : 1) * mag;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const out = [];
  for (let v = lo; v <= hi + step / 2; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return { lo, hi, ticks: out };
}

function el(tag, attrs = {}, parent) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (parent) parent.appendChild(n);
  return n;
}

/**
 * Generic chart mount.
 * opts: {
 *   type: 'line' | 'bar',
 *   data: [{ label, value, value2?, sub?, highlight? }],
 *   height, compact (no axes), ariaLabel,
 *   tooltip: (d, i) => html string,
 *   xLabel: (d, i) => string (sparse labels),
 *   onSelect: (d, i) => void,
 *   colors: (d, i) => css color (bar only),
 *   zeroBased: boolean
 * }
 */
export function mountChart(container, opts) {
  container.classList.add('chart');
  container.setAttribute('dir', 'ltr');
  container.tabIndex = 0;
  container.setAttribute('role', 'img');
  if (opts.ariaLabel) container.setAttribute('aria-label', opts.ariaLabel);
  container.innerHTML = '';
  const tip = document.createElement('div');
  tip.className = 'chart__tip';
  tip.hidden = true;
  tip.setAttribute('aria-hidden', 'true');
  const live = document.createElement('div');
  live.className = 'sr-only';
  live.setAttribute('aria-live', 'polite');
  container.append(tip, live);

  let svg = null;
  let geo = null;
  let active = -1;
  const data = opts.data || [];

  function draw() {
    const width = Math.max(200, Math.round(container.clientWidth || 320));
    const height = opts.height || 180;
    const compact = !!opts.compact;
    const pad = compact ? { t: 10, r: 6, b: 6, l: 6 } : { t: 12, r: 8, b: 26, l: 44 };
    if (svg) svg.remove();
    svg = el('svg', { viewBox: `0 0 ${width} ${height}`, width, height, 'aria-hidden': 'true' });
    container.insertBefore(svg, tip);
    if (!data.length) return;

    // Stacked bars: d.parts = [v1, v2, …] coloured by opts.stack = [css colour, …]; d.value is the total.
    const stacked = opts.type === 'bar' && Array.isArray(opts.stack);
    const vals = stacked
      ? data.flatMap((d) => [(d.parts || []).reduce((a, v) => a + Math.max(0, v), 0), (d.parts || []).reduce((a, v) => a + Math.min(0, v), 0)])
      : data.flatMap((d) => [d.value, d.value2].filter((v) => v !== null && v !== undefined && Number.isFinite(v)));
    let min = Math.min(...vals);
    let max = Math.max(...vals);
    if (opts.type === 'bar' || opts.zeroBased) min = Math.min(0, min);
    if (compact && opts.type !== 'bar') {
      const span = max - min || Math.abs(max) || 1;
      min -= span * 0.12;
      max += span * 0.08;
    }
    const sc = compact ? { lo: min, hi: max === min ? min + 1 : max, ticks: [] } : niceScale(min, max, 4);
    const iw = width - pad.l - pad.r;
    const ih = height - pad.t - pad.b;
    const n = data.length;
    const band = iw / n;
    const xAt = (i) => (opts.type === 'bar' ? pad.l + band * i + band / 2 : pad.l + (n === 1 ? iw / 2 : (iw * i) / (n - 1)));
    const yAt = (v) => pad.t + ih - ((v - sc.lo) / (sc.hi - sc.lo)) * ih;
    geo = { xAt, yAt, pad, iw, ih, width, height, band, n };

    if (!compact) {
      for (const tv of sc.ticks) {
        const y = yAt(tv);
        el('line', { x1: pad.l, x2: width - pad.r, y1: y, y2: y, class: tv === 0 ? 'chart__zero' : 'chart__grid' }, svg);
        const tx = el('text', { x: pad.l - 8, y: y + 3, 'text-anchor': 'end', class: 'chart__axis' }, svg);
        tx.textContent = formatCompact(tv);
      }
      if (opts.xLabel) {
        const minGap = opts.type === 'bar' ? 34 : 56;
        const every = opts.type === 'bar' && band >= minGap ? 1 : Math.max(1, Math.ceil(n / Math.max(2, Math.floor(iw / minGap))));
        data.forEach((d, i) => {
          if (i % every !== 0 && i !== n - 1) return;
          if (i !== n - 1 && n - 1 - i < every && i % every === 0 && i !== 0) return;
          const label = opts.xLabel(d, i);
          if (!label) return;
          const tx = el('text', { x: xAt(i), y: height - 6, 'text-anchor': i === 0 && opts.type !== 'bar' ? 'start' : i === n - 1 && opts.type !== 'bar' ? 'end' : 'middle', class: 'chart__axis' }, svg);
          tx.textContent = label;
        });
      }
    }

    if (opts.type === 'bar') {
      const bw = Math.max(2, Math.min(36, band * 0.62));
      const y0 = yAt(Math.max(0, sc.lo));
      if (stacked) {
        data.forEach((d, i) => {
          let up = 0;
          let down = 0;
          (d.parts || []).forEach((v, j) => {
            if (!v) return;
            const a = v > 0 ? up : down;
            const b2 = a + v;
            if (v > 0) up = b2; else down = b2;
            const top = Math.min(yAt(a), yAt(b2));
            const h = Math.max(1, Math.abs(yAt(a) - yAt(b2)));
            const r = el('rect', { x: xAt(i) - bw / 2, y: top, width: bw, height: h, rx: Math.min(2, bw / 4), class: 'chart__bar chart__seg', 'data-i': i }, svg);
            r.style.fill = v < 0 ? 'var(--neg)' : opts.stack[j] || 'var(--chart-muted)';
          });
        });
      }
      data.forEach((d, i) => {
        if (stacked || d.value === null || d.value === undefined) return;
        const y = yAt(d.value);
        const top = Math.min(y, y0);
        const h = Math.max(1.5, Math.abs(y0 - y));
        const r = el('rect', { x: xAt(i) - bw / 2, y: top, width: bw, height: h, rx: Math.min(3, bw / 3), class: 'chart__bar' + (d.highlight ? ' chart__bar--hl' : ''), 'data-i': i }, svg);
        if (opts.colors) r.style.fill = opts.colors(d, i);
      });
    } else {
      const pts = data.map((d, i) => [xAt(i), yAt(d.value)]);
      const path = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
      if (n > 1) {
        const base = yAt(Math.max(sc.lo, Math.min(0, sc.hi) < sc.lo ? sc.lo : Math.max(sc.lo, 0)));
        el('path', { d: `${path} L${pts[n - 1][0].toFixed(1)} ${base} L${pts[0][0].toFixed(1)} ${base} Z`, class: 'chart__area' }, svg);
      }
      if (data.some((d) => d.value2 !== undefined && d.value2 !== null)) {
        const p2 = data.map((d, i) => (d.value2 === null || d.value2 === undefined ? null : [xAt(i), yAt(d.value2)]));
        let dd = '';
        let pen = false;
        p2.forEach((p) => {
          if (!p) { pen = false; return; }
          dd += (pen ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1) + ' ';
          pen = true;
        });
        el('path', { d: dd, class: 'chart__line chart__line--2' }, svg);
      }
      el('path', { d: path, class: 'chart__line' }, svg);
      if (n === 1 || opts.showLast) {
        const lp = pts[n - 1];
        el('circle', { cx: lp[0], cy: lp[1], r: 3.5, class: 'chart__dot' }, svg);
      }
    }
    // cursor group
    const g = el('g', { class: 'chart__cursor-g', style: 'display:none' }, svg);
    el('line', { class: 'chart__cursor', y1: pad.t, y2: pad.t + ih, x1: 0, x2: 0 }, g);
    if (opts.type !== 'bar') el('circle', { r: 4.5, class: 'chart__dot', cx: 0, cy: 0 }, g);
    if (active > -1) show(active, false);
  }

  function show(i, announce = true) {
    if (!geo || i < 0 || i >= data.length) return;
    active = i;
    const d = data[i];
    const x = geo.xAt(i);
    const g = svg.querySelector('.chart__cursor-g');
    g.style.display = '';
    const line = g.querySelector('line');
    line.setAttribute('x1', x);
    line.setAttribute('x2', x);
    const dot = g.querySelector('circle');
    if (dot) {
      dot.setAttribute('cx', x);
      dot.setAttribute('cy', geo.yAt(d.value));
    }
    svg.querySelectorAll('.chart__bar').forEach((b) => b.classList.toggle('chart__bar--on', +b.dataset.i === i));
    tip.innerHTML = opts.tooltip ? opts.tooltip(d, i) : String(d.value);
    tip.hidden = false;
    const scale = container.clientWidth / geo.width;
    const tw = tip.offsetWidth;
    let left = x * scale;
    left = Math.max(tw / 2, Math.min(container.clientWidth - tw / 2, left));
    tip.style.left = left + 'px';
    tip.style.top = '-' + (tip.offsetHeight + 6) + 'px';
    if (announce) live.textContent = tip.textContent;
    opts.onSelect?.(d, i);
  }

  function hide() {
    active = -1;
    tip.hidden = true;
    const g = svg?.querySelector('.chart__cursor-g');
    if (g) g.style.display = 'none';
    svg?.querySelectorAll('.chart__bar--on').forEach((b) => b.classList.remove('chart__bar--on'));
  }

  function indexFromEvent(e) {
    const rect = svg.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * geo.width;
    if (opts.type === 'bar') return Math.max(0, Math.min(data.length - 1, Math.floor((x - geo.pad.l) / geo.band)));
    const n = data.length;
    if (n === 1) return 0;
    return Math.max(0, Math.min(n - 1, Math.round(((x - geo.pad.l) / geo.iw) * (n - 1))));
  }

  let touching = false;
  container.addEventListener('pointerdown', (e) => {
    if (!geo || !data.length) return;
    touching = e.pointerType !== 'mouse';
    show(indexFromEvent(e));
  });
  container.addEventListener('pointermove', (e) => {
    if (!geo || !data.length) return;
    if (e.pointerType === 'mouse' || touching) show(indexFromEvent(e));
  });
  container.addEventListener('pointerup', () => { touching = false; });
  container.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hide(); });
  container.addEventListener('blur', hide);
  container.addEventListener('keydown', (e) => {
    if (!data.length) return;
    const map = { ArrowRight: 1, ArrowLeft: -1 };
    if (e.key in map) {
      e.preventDefault();
      show(Math.max(0, Math.min(data.length - 1, (active < 0 ? data.length - 1 : active + map[e.key]))));
    } else if (e.key === 'Home') { e.preventDefault(); show(0); }
    else if (e.key === 'End') { e.preventDefault(); show(data.length - 1); }
    else if (e.key === 'Escape') hide();
  });
  const outside = (e) => {
    if (!container.isConnected) return document.removeEventListener('pointerdown', outside);
    if (!container.contains(e.target)) hide();
  };
  document.addEventListener('pointerdown', outside, { passive: true });

  draw();
  let lastW = container.clientWidth;
  let raf = 0;
  // Redraw on the next frame so a resize never re-enters layout inside the observer callback.
  const ro = new ResizeObserver(() => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      if (!container.isConnected || Math.abs(container.clientWidth - lastW) < 2) return;
      lastW = container.clientWidth;
      draw();
    });
  });
  ro.observe(container);
  return { destroy: () => { cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener('pointerdown', outside); }, show, hide, redraw: draw };
}
