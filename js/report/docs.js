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
import { staffPeriod, salaryFor, partnerWithdrawals, partnersTotals } from '../core/people.js';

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

// ---------------- staff and partners (v3.4: salaries, payments, advances; withdrawals only) ----------------

const monthOf = (d) => (d ? d.slice(0, 7) : null);
const accBlock = (items) => ({ html: `<div class="rp-sec"><div class="rp-acc" style="grid-template-columns:repeat(${items.length},1fr)">${items.map(([l, v]) => `<div><span>${esc(l)}</span><b>${v}</b></div>`).join('')}</div></div>` });
const statusTxt = (k, s) => `<span class="rp-tag ${s === 'full' ? 'rp-tag--cash' : s === 'partial' ? 'rp-tag--exp' : 'rp-tag--neg'}">${esc(k.T('pp.status.' + s))}</span>`;

/** Employee statement: salary, paid, remaining, advances per month, then payments and advances. */
export function staffStatementDoc(emp, from, to, lang) {
  const k = kit(lang);
  emp = emp && emp.id ? emp : { id: '', name: '—' };
  const txs = state.staffTransactions || [];
  const nowM = todayISO().slice(0, 7);
  const toM = monthOf(to) || nowM;
  const P = staffPeriod(emp, txs, monthOf(from), toM, nowM);
  const doc = baseDoc(k, k.T('rep.empStatement'), periodTitle(k, from, to), '');
  const B = doc.blocks;
  B.push(accBlock([
    [k.T('f.name'), esc(emp.name)],
    [k.T('f.role'), esc(emp.role || '—')],
    [k.T('pp.salary'), k.N(salaryFor(emp, toM > nowM ? nowM : toM))],
    [k.T('st.period'), periodTitle(k, from, to)],
  ]));
  B.push({ html: `<div class="rp-sec"><div class="rp-kpis">
    ${kpi(k.T('pp.salaries'), k.N(P.salary), 'rp-kpi--brand', esc(k.T('pp.monthsN', { n: P.months.length })))}
    ${kpi(k.T('pp.paid'), k.N(P.paid), 'rp-kpi--cash')}
    ${kpi(k.T('pp.advances'), k.N(P.advance), 'rp-kpi--exp')}
    ${kpi(k.T('pp.remaining'), k.N(P.remaining), 'rp-kpi--total')}
  </div></div>` });
  if (P.months.length) B.push({ table: {
    title: k.T('pp.archive'),
    cols: [{ label: k.T('f.month') }, { label: k.T('pp.salary'), num: true }, { label: k.T('pp.paid'), num: true }, { label: k.T('pp.advance'), num: true }, { label: k.T('pp.remaining'), num: true }, { label: k.T('pp.statusH') }],
    rows: [...P.months].reverse().map((m) => ({ cells: [esc(k.M(m.month)), k.N(m.salary), k.N(m.paid), k.N(m.advance), k.N(m.remaining), statusTxt(k, m.status)] })),
    total: { cells: [esc(k.T('rep.total')), k.N(P.salary), k.N(P.paid), k.N(P.advance), k.N(P.remaining), ''] },
  } });
  const opRows = (list, withMonth) => list.map((x) => ({
    cells: [esc(k.D(x.date, { short: true })), ...(withMonth ? [esc(k.M(x.month || monthOf(x.date), true))] : []), esc(x.note || ''), k.N(x.amount)],
    cellCls: withMonth ? [null, null, 'wrap sub'] : [null, 'wrap sub'],
  }));
  B.push({ table: {
    title: k.T('pp.payments'),
    cols: [{ label: k.T('f.date') }, { label: k.T('pp.payMonth') }, { label: k.T('f.note') }, { label: k.T('f.amount'), num: true }],
    rows: P.payments.length ? opRows(P.payments, true) : [{ cells: ['', esc(k.T('st.noTx')), '', ''] }],
    total: { cells: [esc(k.T('rep.total')), '', '', k.N(P.paid)] },
  } });
  B.push({ table: {
    title: k.T('pp.advances'),
    cols: [{ label: k.T('f.date') }, { label: k.T('f.note') }, { label: k.T('f.amount'), num: true }],
    rows: P.advances.length ? opRows(P.advances, false) : [{ cells: ['', esc(k.T('st.noTx')), ''] }],
    total: { cells: [esc(k.T('rep.total')), '', k.N(P.advance)] },
  } });
  if (P.adjust) B.push({ html: `<p class="rp-note">${esc(k.T('pp.adjustNote', { amount: fmtA(P.adjust) }))}</p>` });
  return doc;
}

/** All staff over whole months: salaries, paid, advances, remaining per employee, grand totals. */
export function staffTeamDoc(from, to, lang) {
  const k = kit(lang);
  const txs = state.staffTransactions || [];
  const nowM = todayISO().slice(0, 7);
  const toM = monthOf(to) || nowM;
  const rows = (state.employees || [])
    .map((e) => ({ e, P: staffPeriod(e, txs, monthOf(from), toM, nowM) }))
    .filter(({ P }) => P.months.some((m) => m.active || m.txs.length))
    .sort((a, b) => a.e.name.localeCompare(b.e.name));
  const sumK = (key) => rows.reduce((s, r) => s + Math.round(r.P[key] * 100), 0) / 100;
  const tot = { salary: sumK('salary'), paid: sumK('paid'), advance: sumK('advance'), remaining: sumK('remaining') };
  const doc = baseDoc(k, k.T('pp.teamPdf'), periodTitle(k, from, to), esc(k.T('pp.employeesN', { n: rows.length })));
  const B = doc.blocks;
  B.push({ html: `<div class="rp-sec"><div class="rp-kpis">
    ${kpi(k.T('pp.totalSalaries'), k.N(tot.salary), 'rp-kpi--brand')}
    ${kpi(k.T('pp.paid'), k.N(tot.paid), 'rp-kpi--cash')}
    ${kpi(k.T('pp.advances'), k.N(tot.advance), 'rp-kpi--exp')}
    ${kpi(k.T('pp.remaining'), k.N(tot.remaining), 'rp-kpi--total')}
  </div></div>` });
  B.push({ table: {
    title: k.T('pp.salaries'),
    cols: [{ label: k.T('f.name') }, { label: k.T('f.role') }, { label: k.T('pp.salary'), num: true }, { label: k.T('pp.paid'), num: true }, { label: k.T('pp.advance'), num: true }, { label: k.T('pp.remaining'), num: true }],
    rows: rows.map(({ e, P }) => ({ cells: [`<b>${esc(e.name)}</b>`, esc(e.role || '—'), k.N(P.salary), k.N(P.paid), k.N(P.advance), k.N(P.remaining)], cellCls: [null, 'sub'] })),
    total: { cells: [esc(k.T('rep.total')), '', k.N(tot.salary), k.N(tot.paid), k.N(tot.advance), k.N(tot.remaining)] },
  } });
  const adjust = sumK('adjust');
  if (adjust) B.push({ html: `<p class="rp-note">${esc(k.T('pp.adjustNoteTeam', { amount: fmtA(adjust) }))}</p>` });
  return doc;
}

/** Partner withdrawals statement. */
export function partnerStatementDoc(partner, from, to, lang) {
  const k = kit(lang);
  const W = partnerWithdrawals(partner, state.partnerTransactions || [], from || null, to || null);
  const doc = baseDoc(k, k.T('pp.wdStatement'), periodTitle(k, from, to), '');
  const B = doc.blocks;
  B.push(accBlock([
    [k.T('f.name'), esc(partner.name)],
    [k.T('st.period'), periodTitle(k, from, to)],
    [k.T('pp.opsN'), `<span class="n">${W.count}</span>`],
    [k.T('pp.totalWithdrawals'), k.N(W.total)],
  ]));
  B.push({ table: {
    title: k.T('pp.wdHistory'),
    cols: [{ label: k.T('f.date') }, { label: k.T('f.note') }, { label: k.T('f.amount'), num: true }],
    rows: W.list.length
      ? [...W.list].reverse().map((x) => ({ cells: [esc(k.D(x.date, { short: true })), esc(x.note || ''), k.N(x.amount)], cellCls: [null, 'wrap sub'] }))
      : [{ cells: ['', esc(k.T('pp.noWithdrawals')), ''] }],
    total: { cells: [esc(k.T('rep.total')), '', k.N(W.total)] },
  } });
  return doc;
}

/** All partners: withdrawals per partner and the grand total. */
export function partnersTeamDoc(from, to, lang) {
  const k = kit(lang);
  const all = partnersTotals(state.partners || [], state.partnerTransactions || [], from || null, to || null);
  const doc = baseDoc(k, k.T('pp.partnersPdf'), periodTitle(k, from, to), esc(k.T('pp.partnersN', { n: all.rows.length })));
  const B = doc.blocks;
  B.push({ html: `<div class="rp-sec"><div class="rp-kpis rp-kpis--3">
    ${kpi(k.T('pp.partnersH'), `<span class="n">${all.rows.length}</span>`, 'rp-kpi--brand')}
    ${kpi(k.T('pp.opsN'), `<span class="n">${all.count}</span>`)}
    ${kpi(k.T('pp.totalWithdrawals'), k.N(all.total), 'rp-kpi--total')}
  </div></div>` });
  B.push({ table: {
    title: k.T('pp.withdrawalsH'),
    cols: [{ label: k.T('f.name') }, { label: k.T('pp.opsN'), num: true }, { label: k.T('f.amount'), num: true }],
    rows: [...all.rows].sort((a, b) => b.total - a.total || a.partner.name.localeCompare(b.partner.name))
      .map((r) => ({ cells: [`<b>${esc(r.partner.name)}</b>`, `<span class="n">${r.count}</span>`, k.N(r.total)] })),
    total: { cells: [esc(k.T('rep.total')), `<span class="n">${all.count}</span>`, k.N(all.total)] },
  } });
  return doc;
}

/** Safe file name: keeps letters of any script, digits, dash. */
export function fileName(...parts) {
  return parts.filter(Boolean).join('-').replace(/[\\/:*?"<>|#%\s]+/g, '-').replace(/-+/g, '-').slice(0, 90) + '.pdf';
}
