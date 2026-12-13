// Report documents (data -> blocks for the A4 engine). One visual identity for every report:
// dark green = headings and the grand total, green = cash sales, blue = bank, orange = expenses,
// red = negatives. All numbers are isolated LTR runs so signs and digit groups never flip in Arabic.

import { state } from '../data/store.js';
import { t, fmtDate, fmtMonth, fmtDateTime } from '../i18n.js';
import { LOGO_SVG } from '../ui/icons.js';
import { formatAmount, formatCompact, pctChange } from '../core/money.js';

// Reports use a full no-break space between digit groups: the narrow one nearly vanishes at print sizes.
const fmtA = (v) => formatAmount(v).replace(/\u202f/g, '\u00a0');
import { filterRange, groupBy, summarize, previousWindow, expensesByTitle, sortAsc } from '../core/accounting.js';
import { periodFigures, bankForDate } from '../core/collections.js';
import { todayISO } from '../core/dates.js';
import { staffLedger, partnerLedger, balanceSide } from '../core/ledgers.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const COLORS = { cash: '#2E7D4F', bank: '#2C6CB0', exp: '#B86E22', brand: '#102B25', neg: '#B23B2A', grid: '#ECE9E0', muted: '#6B7571' };

function kit(L) {
  const T = (k, p) => t(k, p, L);
  const D = (d, o) => fmtDate(d, o, L);
  const M = (m, short) => fmtMonth(m, L, short);
  const A = (v) => esc(fmtA(v));
  /** number cell content */
  const N = (v, cls = '') => `<span class="n${v < 0 ? ' neg' : v === 0 ? ' zero' : ''}${cls ? ' ' + cls : ''}">${A(v)}</span>`;
  const cur = esc(globalThis.__currency || 'MRU');
  return { L, T, D, M, A, N, cur };
}

function pharmacy(L) {
  const s = state.settings || {};
  const name = (L === 'fr' ? s.pharmacyNameFr || s.pharmacyName : s.pharmacyName || s.pharmacyNameFr) || t('app.name', null, L);
  const contactHtml = [s.pharmacyAddress ? esc(s.pharmacyAddress) : '', s.pharmacyPhone ? `<bdi dir="ltr">${esc(s.pharmacyPhone)}</bdi>` : ''].filter(Boolean).join(' · ');
  const logo = s.pharmacyLogo && /^data:image\//.test(s.pharmacyLogo) ? `<img src="${esc(s.pharmacyLogo)}" alt="">` : LOGO_SVG;
  return { name, contactHtml, logo };
}

function baseDoc(k, kicker, periodHtml, meta) {
  const ph = pharmacy(k.L);
  return {
    lang: k.L,
    header: { ...ph, kicker, periodHtml, meta },
    labels: {
      page: k.T('rep.pageOf'),
      cont: k.T('rep.cont'),
      generated: k.T('rep.generated', { date: fmtDateTime(new Date().toISOString(), k.L) }),
      app: `${k.T('app.name')} · ${globalThis.__currency || 'MRU'}`,
    },
    blocks: [],
  };
}

const rangeHtml = (k, from, to) => (from === to ? `<bdi>${esc(k.D(from, { weekday: true }))}</bdi>` : `<bdi>${esc(k.D(from))}</bdi> — <bdi>${esc(k.D(to))}</bdi>`);

const kpi = (label, valueHtml, cls = '', sub = '') => `<div class="rp-kpi ${cls}"><span>${esc(label)}</span><b>${valueHtml}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;

function deltaHtml(k, cur, prev, { inverse = false } = {}) {
  const p = pctChange(cur, prev);
  if (p === null) return '';
  const good = inverse ? p < 0 : p > 0;
  const sign = p > 0 ? '+' : p < 0 ? '−' : '';
  return `<span class="${Math.abs(p) < 0.05 ? '' : good ? 'rp-up' : 'rp-down'}"><bdi dir="ltr">${sign}${Math.abs(p).toFixed(1)}%</bdi></span> ${esc(k.T('an.prevPeriod'))}`;
}

// Signature and stamp area: planned for a later phase, not printed in v3.3.
const signatures = (k, left = k.T('rep.signResp')) => ({ html: `<div class="rp-sign"><div><span>${esc(left)}</span><i></i></div><div class="stamp"><span>${esc(k.T('rep.stamp'))}</span><i></i></div></div>` });

// ---------------- small static charts ----------------

function niceTicks(max, count = 4) {
  if (max <= 0) return [0, 1];
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) || raw;
  const ticks = [];
  for (let v = 0; v <= max + step * 0.001; v += step) ticks.push(v);
  if (ticks[ticks.length - 1] < max) ticks.push(ticks[ticks.length - 1] + step);
  return ticks;
}

/** Stacked bars (cash + bank) per point; points: [{ label, cash, bank }] */
function stackedBars(points) {
  const W = 680, H = 190, pl = 44, pr = 6, pt = 8, pb = 24;
  const iw = W - pl - pr, ih = H - pt - pb;
  const tops = points.map((p) => Math.max(0, p.cash) + Math.max(0, p.bank));
  const minV = Math.min(0, ...points.map((p) => Math.min(p.cash, p.bank, p.cash + p.bank)));
  const ticks = niceTicks(Math.max(1, ...tops));
  const hi = ticks[ticks.length - 1];
  const lo = minV < 0 ? -niceTicks(-minV, 2).slice(-1)[0] : 0;
  const y = (v) => pt + ih - ((v - lo) / (hi - lo)) * ih;
  const band = iw / points.length;
  const bw = Math.max(2, Math.min(26, band * 0.66));
  let s = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" direction="ltr" style="direction:ltr;unicode-bidi:isolate">`;
  const allTicks = lo < 0 ? [lo, ...ticks] : ticks;
  for (const tv of allTicks) {
    s += `<line x1="${pl}" x2="${W - pr}" y1="${y(tv).toFixed(1)}" y2="${y(tv).toFixed(1)}" stroke="${tv === 0 ? '#CFCABD' : COLORS.grid}" stroke-width="1"/>`;
    s += `<text x="${pl - 6}" y="${(y(tv) + 3).toFixed(1)}" text-anchor="end">${esc(formatCompact(tv))}</text>`;
  }
  const every = Math.max(1, Math.ceil(points.length / Math.floor(iw / 40)));
  points.forEach((p, i) => {
    const cx = pl + band * i + band / 2;
    const c = Math.max(0, p.cash), b = Math.max(0, p.bank);
    if (c) s += `<rect x="${(cx - bw / 2).toFixed(1)}" y="${y(c).toFixed(1)}" width="${bw.toFixed(1)}" height="${(y(0) - y(c)).toFixed(1)}" fill="${COLORS.cash}" rx="1.5"/>`;
    if (b) s += `<rect x="${(cx - bw / 2).toFixed(1)}" y="${y(c + b).toFixed(1)}" width="${bw.toFixed(1)}" height="${(y(c) - y(c + b)).toFixed(1)}" fill="${COLORS.bank}" fill-opacity=".85" rx="1.5"/>`;
    const neg = Math.min(0, p.cash) + Math.min(0, p.bank);
    if (neg < 0) s += `<rect x="${(cx - bw / 2).toFixed(1)}" y="${y(0).toFixed(1)}" width="${bw.toFixed(1)}" height="${(y(neg) - y(0)).toFixed(1)}" fill="${COLORS.neg}" rx="1.5"/>`;
    if (i % every === 0 || i === points.length - 1) s += `<text x="${cx.toFixed(1)}" y="${H - 7}" text-anchor="middle">${esc(p.label)}</text>`;
  });
  return s + '</svg>';
}

function donut(parts, size = 116) {
  const r = size / 2 - 10, c = 2 * Math.PI * r;
  const total = parts.reduce((a, p) => a + Math.max(0, p.value), 0);
  let s = `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg"><g transform="rotate(-90 ${size / 2} ${size / 2})">`;
  s += `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="#EFECE4" stroke-width="16"/>`;
  let off = 0;
  if (total > 0) {
    for (const p of parts) {
      const len = (Math.max(0, p.value) / total) * c;
      if (len <= 0) continue;
      s += `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${p.color}" stroke-width="16" stroke-dasharray="${len.toFixed(2)} ${(c - len).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}"/>`;
      off += len;
    }
  }
  return s + '</g></svg>';
}

function distribution(k, g) {
  const pct = (v) => `<bdi dir="ltr">${(v * 100).toFixed(1)}%</bdi>`;
  return {
    html: `<div class="rp-sec"><h2 class="rp-h2">${esc(k.T('gt.dist'))}</h2>
      <div class="rp-dist">${donut([{ value: g.cash, color: COLORS.cash }, { value: g.bank, color: COLORS.bank }])}
        <div class="rp-legend">
          <div><i style="background:${COLORS.cash}"></i><span>${esc(k.T('gt.cash'))}</span><b>${k.N(g.cash)}</b><em>${pct(g.cashShare)}</em></div>
          <div><i style="background:${COLORS.bank}"></i><span>${esc(k.T('gt.bank'))}</span><b>${k.N(g.bank)}</b><em>${pct(g.bankShare)}</em></div>
          <div style="border-top:1px solid #E3E0D6;padding-top:6px"><i style="background:${COLORS.brand}"></i><span><b>${esc(k.T('gt.title'))}</b></span><b style="color:${COLORS.brand}">${k.N(g.total)} <small>${k.cur}</small></b><em></em></div>
        </div></div>
      <p class="rp-note">${esc(k.T('gt.formula'))}. ${esc(k.T('gt.notProfit'))}</p>
      ${g.review?.length ? `<p class="rp-note">${esc(k.T('rv.reportNote', { n: g.review.length }))}</p>` : ''}
    </div>`,
  };
}

// ---------------- financial report ----------------

/** Cash box block: current + expenses − previous = cash sales (from the record, never recomputed here). */
function cashBoxBlock(k, r, title = k.T('home.cashbox')) {
  return `<div class="rp-sec"><h2 class="rp-h2">${esc(title)}</h2>
    <div class="rp-eq">
      <div class="rp-eq__t"><span>${esc(k.T('f.current'))}</span><b>${k.N(r.currentBalance)}</b></div><span class="rp-eq__op">+</span>
      <div class="rp-eq__t"><span>${esc(k.T('f.expenses'))}</span><b style="color:${COLORS.exp}">${k.N(r.totalExpenses)}</b></div><span class="rp-eq__op">−</span>
      <div class="rp-eq__t"><span>${esc(k.T('f.previousShort'))}</span><b>${k.N(r.yesterdayBalance)}</b></div><span class="rp-eq__op">=</span>
      <div class="rp-eq__t rp-eq__t--cash"><span>${esc(k.T('gt.cash'))}</span><b>${k.N(r.cashSalesResult)}</b></div>
    </div></div>`;
}

/** The headline: cash + apps = total collections, the total being the loudest figure of the report. */
function totalStrip(k, cash, bank, total, sub = '') {
  return `<div class="rp-total">
    <div class="rp-total__parts">
      <div class="rp-eq__t rp-eq__t--cash"><span>${esc(k.T('gt.cash'))}</span><b>${k.N(cash)}</b></div><span class="rp-eq__op">+</span>
      <div class="rp-eq__t rp-eq__t--bank"><span>${esc(k.T('gt.bank'))}</span><b>${k.N(bank)}</b></div><span class="rp-eq__op">=</span>
    </div>
    <div class="rp-total__main"><span>${esc(k.T('gt.title'))}</span><b>${k.N(total)} <small>${k.cur}</small></b>${sub ? `<em>${sub}</em>` : ''}</div>
  </div>`;
}

/** Per-app table with logos; rows: [{ appId, amount, days? }]. */
function appsTable(k, rows, total, { days = false } = {}) {
  const cols = [{ label: k.T('col.app') }];
  if (days) cols.push({ label: k.T('c.days'), num: true });
  cols.push({ label: k.T('col.amount'), num: true, cls: 'c-bank' }, { label: k.T('gt.share'), num: true });
  const pct = (v) => `<span class="n">${total > 0 ? ((v / total) * 100).toFixed(1) : '0.0'}%</span>`;
  return { table: {
    title: k.T('rep.bankDetail'), note: k.T('home.banksNote'),
    cols,
    rows: rows.map((r) => ({ cells: [appCell(r.appId, k.L), ...(days ? [`<span class="n">${r.days}</span>`] : []), k.N(r.amount), pct(r.amount)] })),
    total: { cells: [esc(k.T('gt.bankTotal')), ...(days ? [''] : []), k.N(total), '<span class="n">100%</span>'] },
  } };
}

function reviewNote(k, n) {
  return n ? { html: `<p class="rp-note" style="color:${COLORS.exp};margin:-6px 0 12px">${esc(k.T('rv.reportNote', { n }))}</p>` } : null;
}

/**
 * @param {{type:'daily'|'weekly'|'monthly'|'annual'|'custom', from, to, lang, banks, expenses}} o
 */
export function financialReport(o) {
  const k = kit(o.lang);
  const { from, to, type } = o;
  const kicker = k.T('rep.' + type);
  const periodHtml = type === 'monthly' ? esc(k.M(from.slice(0, 7)))
    : type === 'annual' ? `<span class="n">${esc(from.slice(0, 4))}</span>`
    : rangeHtml(k, from, to);
  const doc = baseDoc(k, kicker, periodHtml, '');
  const B = doc.blocks;
  const push = (b) => b && B.push(b);
  const P = periodFigures(state.dailyRecords, state.bankAppEntries, from, to);
  const recs = P.days.map((d) => d.record);

  if (!recs.length && !P.bank && !P.review.length) {
    B.push({ html: `<p class="rp-empty">${esc(k.T('ledger.empty'))}</p>` });
    return doc;
  }

  if (type === 'daily') {
    const d = P.days[0];
    const r = d?.record;
    B.push({ html: `<div class="rp-sec">${totalStrip(k, P.cash, P.bank, P.total, r ? '' : esc(k.T('rep.noCash')))}<p class="rp-note">${esc(k.T('gt.notProfit'))}</p></div>` });
    if (r) B.push({ html: cashBoxBlock(k, r) });
    if (o.banks) {
      const apps = (d ? d.apps : bankForDate(state.bankAppEntries, from).apps).filter((a) => a.entries.length);
      if (apps.length) B.push(appsTable(k, apps.map((a) => ({ appId: a.appId, amount: a.amount })).sort((a, b) => b.amount - a.amount), P.bank));
      else B.push({ html: `<div class="rp-sec"><h2 class="rp-h2">${esc(k.T('rep.bankDetail'))}</h2><p class="rp-p">${esc(k.T('col.noneDay'))}</p></div>` });
      push(reviewNote(k, P.review.length));
    }
    if (r && o.expenses && r.expenses?.length) {
      B.push({ table: {
        title: k.T('f.expenses'),
        cols: [{ label: '#' }, { label: k.T('f.title') }, { label: k.T('f.amount'), num: true, cls: 'c-exp' }],
        rows: r.expenses.map((x, i) => ({ cells: [String(i + 1), esc(x.title || '—'), k.N(x.amount)] })),
        total: { cells: ['', esc(k.T('rep.total')), k.N(r.totalExpenses)] },
      } });
    }
    if (r?.notes) B.push({ html: `<div class="rp-sec"><h2 class="rp-h2">${esc(k.T('f.notes'))}</h2><p class="rp-p">${esc(r.notes)}</p></div>` });
    return doc;
  }

  // ---- period reports (weekly, monthly, annual, custom): same accounting, same order
  const pw = previousWindow(from, to);
  const PP = periodFigures(state.dailyRecords, state.bankAppEntries, pw.from, pw.to);
  const showPrev = PP.daysRecorded > 0 && P.daysRecorded > 0;
  const dl = (cur, prev, inverse) => (showPrev ? deltaHtml(k, cur, prev, { inverse }) : '');
  const first = P.days[0]?.record;
  const last = P.days[P.days.length - 1]?.record;

  B.push({ html: `<div class="rp-sec">${totalStrip(k, P.cash, P.bank, P.total, dl(P.total, PP.total) || esc(k.T('rep.daysN', { n: P.daysRecorded })))}</div>` });
  B.push({
    html: `<div class="rp-sec"><h2 class="rp-h2">${esc(k.T('rep.summary'))}</h2>
    <div class="rp-kpis">
      ${kpi(k.T('gt.cash'), k.N(P.cash), 'rp-kpi--cash', dl(P.cash, PP.cash))}
      ${kpi(k.T('gt.bank'), k.N(P.bank), 'rp-kpi--bank', dl(P.bank, PP.bank))}
      ${kpi(k.T('an.expenses'), k.N(P.expenses), 'rp-kpi--exp', dl(P.expenses, PP.expenses, true))}
      ${kpi(k.T('rep.days'), `<span class="n">${P.daysRecorded}</span>`, 'rp-kpi--brand', P.incomplete.length ? esc(k.T('ledger.incomplete', { n: P.incomplete.length })) : '')}
    </div>
    <div class="rp-kpis" style="margin-top:8px">
      ${kpi(k.T('ledger.avgTotal'), P.avgTotal !== null ? k.N(Math.round(P.avgTotal)) : '—', '', dl(P.avgTotal, PP.avgTotal))}
      ${kpi(k.T('an.best'), P.best ? k.N(P.best.total) : '—', '', P.best ? esc(k.D(P.best.date, { short: true, year: false })) : '')}
      ${kpi(k.T('an.worst'), P.worst ? k.N(P.worst.total) : '—', P.worst?.total < 0 ? 'rp-kpi--neg' : '', P.worst ? esc(k.D(P.worst.date, { short: true, year: false })) : '')}
      ${kpi(k.T('rep.cashMove'), first && last ? k.N(round2(last.currentBalance - first.yesterdayBalance)) : '—', '', first && last ? `<bdi dir="ltr">${esc(fmtA(first.yesterdayBalance))} → ${esc(fmtA(last.currentBalance))}</bdi>` : '')}
    </div></div>`,
  });
  B.push(distribution(k, P));

  const monthly = type === 'annual' || daysBetweenInclusive(from, to) > 62;
  if (monthly) {
    const keys = [...new Set([...P.days.map((d) => d.date.slice(0, 7)), ...[...P.bankByDate.keys()].map((d) => d.slice(0, 7))])].sort();
    const mRows = keys.map((key) => {
      const F = periodFigures(state.dailyRecords, state.bankAppEntries, key + '-01', key + '-31');
      return { key, F };
    });
    if (mRows.length >= 2) B.push(chartBlock(k, k.T('rep.chartMonthly'), mRows.map(({ key, F }) => ({ label: k.M(key, true).split(' ')[0], cash: F.cash, bank: F.bank }))));
    B.push({ table: {
      title: k.T('rep.details'),
      cols: [{ label: k.T('f.month') }, { label: k.T('c.days'), num: true }, { label: k.T('f.expenses'), num: true, cls: 'c-exp' }, { label: k.T('gt.cash'), num: true, cls: 'c-cash' }, { label: k.T('gt.bankS'), num: true, cls: 'c-bank' }, { label: k.T('gt.title'), num: true, cls: 'c-total' }],
      rows: mRows.map(({ key, F }) => ({ cells: [esc(k.M(key)), `<span class="n">${F.daysRecorded}</span>`, k.N(F.expenses), k.N(F.cash), k.N(F.bank), k.N(F.total)] })),
      total: { cells: [esc(k.T('rep.total')), `<span class="n">${P.daysRecorded}</span>`, k.N(P.expenses), k.N(P.cash), k.N(P.bank), k.N(P.total)] },
    } });
  } else {
    const dates = [...new Set([...P.days.map((d) => d.date), ...P.bankByDate.keys()])].sort();
    const byDate = new Map(P.days.map((d) => [d.date, d]));
    if (dates.length >= 2) B.push(chartBlock(k, k.T('rep.chartDaily'), dates.map((d) => ({ label: String(Number(d.slice(8, 10))), cash: byDate.get(d)?.cash || 0, bank: P.bankByDate.get(d) || 0 }))));
    B.push({ table: {
      title: k.T('rep.details'),
      cols: [{ label: k.T('f.date') }, { label: k.T('f.previousShort'), num: true }, { label: k.T('f.current'), num: true }, { label: k.T('f.expenses'), num: true, cls: 'c-exp' }, { label: k.T('gt.cash'), num: true, cls: 'c-cash' }, { label: k.T('gt.bankS'), num: true, cls: 'c-bank' }, { label: k.T('gt.title'), num: true, cls: 'c-total' }],
      rows: dates.map((dt) => {
        const d = byDate.get(dt);
        const b = P.bankByDate.get(dt);
        return { cells: [esc(k.D(dt, { weekday: true, short: true, year: false })), d ? k.N(d.previous) : '—', d ? k.N(d.current) : '—', d ? k.N(d.expenses) : '—', d ? k.N(d.cash) : '—', b !== undefined ? k.N(b) : '—', d ? k.N(d.total) : `<span class="rp-tag">${esc(k.T('rep.incomplete'))}</span>`] };
      }),
      total: { cells: [esc(k.T('rep.total')), '', '', k.N(P.expenses), k.N(P.cash), k.N(P.bank), k.N(P.total)] },
    } });
  }

  if (o.banks && (P.bank || P.byApp.size)) {
    const days = new Map();
    for (const dt of P.bankByDate.keys()) for (const a of bankForDate(state.bankAppEntries, dt).apps) days.set(a.appId, (days.get(a.appId) || 0) + 1);
    const known = state.bankApps.map((a) => a.id);
    const ids = [...known.filter((id) => P.byApp.has(id)), ...[...P.byApp.keys()].filter((id) => !known.includes(id))];
    const rows = ids.map((id) => ({ appId: id, amount: P.byApp.get(id).amount, days: days.get(id) || 0 })).sort((a, b) => b.amount - a.amount);
    B.push(appsTable(k, rows, P.bank, { days: true }));
  }
  if (o.banks) push(reviewNote(k, P.review.length));

  if (o.expenses) {
    const ex = expensesByTitle(recs);
    if (ex.length) {
      B.push({ table: {
        title: k.T('an.topExpenses'),
        cols: [{ label: k.T('f.title') }, { label: k.T('f.amount'), num: true, cls: 'c-exp' }, { label: '%', num: true }],
        rows: ex.map((x) => ({ cells: [esc(x.title), k.N(x.amount), `<span class="n">${P.expenses ? ((x.amount / P.expenses) * 100).toFixed(1) : '0'}</span>`] })),
        total: { cells: [esc(k.T('rep.total')), k.N(P.expenses), '<span class="n">100</span>'] },
      } });
    }
  }
  return doc;
}

function chartBlock(k, title, points) {
  return {
    html: `<div class="rp-sec"><h2 class="rp-h2">${esc(title)}</h2><div class="rp-chart">${stackedBars(points)}
      <div class="rp-chart-legend"><span><i style="background:${COLORS.cash}"></i>${esc(k.T('gt.cash'))}</span><span><i style="background:${COLORS.bank}"></i>${esc(k.T('gt.bank'))}</span></div></div></div>`,
  };
}

function appLabel(id, L) {
  const a = state.bankApps.find((x) => x.id === id);
  if (!a) return id;
  return (L === 'fr' ? a.nameFr || a.nameAr : a.nameAr || a.nameFr) || id;
}

/** Table cell for a bank app: the user's logo (embedded data URL, so it travels inside the PDF) or a colour chip, then the name. */
function appCell(id, L) {
  const a = state.bankApps.find((x) => x.id === id);
  const name = esc(appLabel(id, L));
  if (a?.logo && /^data:image\/(png|jpeg|webp);base64,/.test(a.logo)) return `<span class="rp-app"><span class="rp-app__logo"><img src="${a.logo}" alt="" /></span><span>${name}</span></span>`;
  return `<span class="rp-app"><span class="rp-app__chip" style="background:${/^#[0-9a-f]{6}$/i.test(a?.color || '') ? a.color : '#8A9590'}"></span><span>${name}</span></span>`;
}

const round2 = (v) => Math.round(v * 100) / 100;
function daysBetweenInclusive(a, b) {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000) + 1;
}

// ---------------- statements ----------------

function periodTitle(k, from, to) {
  if (!from && !to) return esc(k.T('st.all'));
  if (from && to && from.slice(0, 7) === to.slice(0, 7) && from.endsWith('-01') && (to === lastDay(to))) return esc(k.M(from.slice(0, 7)));
  return rangeHtml(k, from || to, to || from);
}
function lastDay(iso) {
  const [y, m] = iso.split('-').map(Number);
  return `${iso.slice(0, 7)}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
}

function balanceBanner(k, value, keys) {
  const side = balanceSide(value);
  return { html: `<div class="rp-sec"><div class="rp-balance ${side === 'against' ? 'rp-balance--against' : ''}">
    <div><span>${esc(k.T('st.closing'))}</span><p>${esc(k.T(keys[side]))}</p></div><b>${k.N(Math.abs(value))} <small>${k.cur}</small></b></div></div>` };
}

/** Employee statement between two dates (whole months: salary accrues per month). */
export function staffStatementDoc(emp, from, to, lang) {
  const k = kit(lang);
  const fromM = from ? from.slice(0, 7) : null;
  // salary accrues only up to the current month (or the latest month with a transaction)
  const cap = state.staffTransactions.filter((x) => x.employeeId === emp.id)
    .reduce((m, x) => { const k = x.month || x.date.slice(0, 7); return k > m ? k : m; }, todayISO().slice(0, 7));
  const toM = to && to.slice(0, 7) < cap ? to.slice(0, 7) : cap;
  const L = staffLedger(emp, state.staffTransactions, fromM, toM);
  const doc = baseDoc(k, k.T('rep.empStatement'), periodTitle(k, from, to), '');
  const B = doc.blocks;
  B.push({ html: `<div class="rp-sec"><div class="rp-acc">
    <div><span>${esc(k.T('f.name'))}</span><b>${esc(emp.name)}</b></div>
    <div><span>${esc(k.T('f.role'))}</span><b>${esc(emp.role || '—')}</b></div>
    <div><span>${esc(k.T('f.salary'))}</span><b>${k.N(emp.monthlySalary || 0)}</b></div>
    <div><span>${esc(k.T('st.period'))}</span><b>${periodTitle(k, from, to)}</b></div></div></div>` });
  B.push({ html: `<div class="rp-sec"><div class="rp-kpis rp-kpis--5">
    ${kpi(k.T('st.opening'), k.N(L.opening), 'rp-kpi--brand')}
    ${kpi(k.T('st.dues'), k.N(L.due), '', esc(`${k.T('f.salary')} ${fmtA(L.salary)}`))}
    ${kpi(k.T('st.payments'), k.N(L.payment + L.settlement), 'rp-kpi--cash', L.settlement ? esc(`${k.T('st.settlements')} ${fmtA(L.settlement)}`) : '')}
    ${kpi(k.T('st.advances'), k.N(L.advance), 'rp-kpi--exp')}
    ${kpi(k.T('st.closing'), k.N(L.closing), 'rp-kpi--total')}
  </div></div>` });
  B.push({ table: {
    title: k.T('rep.summary'),
    cols: [{ label: k.T('st.desc') }, { label: k.T('f.amount'), num: true }],
    rows: [
      [k.T('st.opening'), L.opening],
      [`${k.T('f.salary')} (${k.T('st.months')}: ${L.months})`, L.salary],
      [k.T('st.bonuses'), L.bonus],
      [k.T('st.deductions'), -L.deduction],
      [k.T('st.payments'), -L.payment],
      [k.T('st.advances'), -L.advance],
      [k.T('st.settlements'), -L.settlement],
    ].map(([a, v]) => ({ cells: [esc(a), k.N(v)] })),
    total: { cells: [esc(k.T('st.closing')), k.N(L.closing)] },
  } });
  B.push(balanceBanner(k, L.closing, { for: 'st.empFor', against: 'st.empAgainst', zero: 'st.empZero' }));
  if (L.advance) B.push({ html: `<p class="rp-note" style="margin:-8px 0 14px">${esc(k.T('st.advanceNote'))}</p>` });
  B.push({ table: {
    title: k.T('st.tx'),
    cols: [{ label: k.T('f.date') }, { label: k.T('st.desc') }, { label: k.T('f.note') }, { label: k.T('st.plus'), num: true }, { label: k.T('st.minus'), num: true }, { label: k.T('st.running'), num: true }],
    rows: [
      { cells: ['', `<b>${esc(k.T('st.opening'))}</b>`, '', '', '', k.N(L.opening)] },
      ...L.rows.map((r) => ({
        cells: [
          esc(r.kind === 'salary' ? k.M(r.month, true) : k.D(r.date, { short: true })),
          r.kind === 'salary' ? esc(k.T('st.salaryOf', { m: k.M(r.month) })) : `<span class="rp-tag ${tagFor(r.type)}">${esc(k.T('staff.type.' + r.type))}</span>${r.month ? ` <span style="color:#6B7571;font-size:9px">${esc(k.M(r.month, true))}</span>` : ''}`,
          esc(r.note || ''),
          r.credit ? k.N(r.credit) : '',
          r.debit ? k.N(r.debit) : '',
          k.N(r.balance),
        ],
        cellCls: [null, null, 'wrap sub'],
      })),
    ],
    total: { cells: [esc(k.T('st.closing')), '', '', k.N(L.salary + L.bonus), k.N(L.deduction + L.payment + L.advance + L.settlement), k.N(L.closing)] },
  } });
  return doc;
}

function tagFor(type) {
  return { payment: 'rp-tag--cash', settlement: 'rp-tag--cash', advance: 'rp-tag--exp', bonus: 'rp-tag--brand', deduction: 'rp-tag--neg', contribution: 'rp-tag--cash', profit: 'rp-tag--bank', withdrawal: 'rp-tag--exp', adjust: '' }[type] || '';
}

/** Partner statement between two dates. */
export function partnerStatementDoc(partner, from, to, lang) {
  const k = kit(lang);
  const L = partnerLedger(partner, state.partnerTransactions, from, to);
  const doc = baseDoc(k, k.T('rep.partnerStatement'), periodTitle(k, from, to), '');
  const B = doc.blocks;
  B.push({ html: `<div class="rp-sec"><div class="rp-acc">
    <div><span>${esc(k.T('f.name'))}</span><b>${esc(partner.name)}</b></div>
    <div><span>${esc(k.T('f.share'))}</span><b>${partner.share !== null && partner.share !== undefined ? `<span class="n">${esc(String(partner.share))}%</span>` : '—'}</b></div>
    <div><span>${esc(k.T('st.openingField'))}</span><b>${k.N(partner.openingBalance || 0)}</b></div>
    <div><span>${esc(k.T('st.period'))}</span><b>${periodTitle(k, from, to)}</b></div></div></div>` });
  B.push({ html: `<div class="rp-sec"><div class="rp-kpis rp-kpis--5">
    ${kpi(k.T('st.opening'), k.N(L.opening), 'rp-kpi--brand')}
    ${kpi(k.T('st.deposits'), k.N(L.contribution), 'rp-kpi--cash', L.profit ? esc(`${k.T('st.profits')} ${fmtA(L.profit)}`) : '')}
    ${kpi(k.T('st.withdrawals'), k.N(L.withdrawal), 'rp-kpi--exp')}
    ${kpi(k.T('st.adjustments'), k.N(L.adjust), L.adjust < 0 ? 'rp-kpi--neg' : '')}
    ${kpi(k.T('st.closing'), k.N(L.closing), 'rp-kpi--total')}
  </div></div>` });
  B.push(balanceBanner(k, L.closing, { for: 'st.pFor', against: 'st.pAgainst', zero: 'st.pZero' }));
  B.push({ table: {
    title: k.T('st.tx'),
    cols: [{ label: k.T('f.date') }, { label: k.T('f.type') }, { label: k.T('f.note') }, { label: k.T('st.plus'), num: true }, { label: k.T('st.minus'), num: true }, { label: k.T('st.running'), num: true }],
    rows: [
      { cells: ['', `<b>${esc(k.T('st.opening'))}</b>`, '', '', '', k.N(L.opening)] },
      ...L.rows.map((r) => ({
        cells: [esc(k.D(r.date, { short: true })), `<span class="rp-tag ${tagFor(r.type)}">${esc(k.T('partners.type.' + r.type))}</span>`, esc(r.note || ''), r.credit ? k.N(r.credit) : '', r.debit ? k.N(r.debit) : '', k.N(r.balance)],
        cellCls: [null, null, 'wrap sub'],
      })),
    ],
    total: { cells: [esc(k.T('st.closing')), '', '', k.N(L.credit), k.N(L.debit), k.N(L.closing)] },
  } });
  return doc;
}

/** Safe file name: keeps letters of any script, digits, dash. */
export function fileName(...parts) {
  return parts.filter(Boolean).join('-').replace(/[\\/:*?"<>|#%\s]+/g, '-').replace(/-+/g, '-').slice(0, 90) + '.pdf';
}
