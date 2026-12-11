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
import { todayISO } from '../core/dates.js';
import { bankEligible, grandTotal, duplicateBankIds, bankEntryKind, bankEntryType, staffLedger, partnerLedger, balanceSide } from '../core/ledgers.js';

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
      ${g.detail.excluded ? `<p class="rp-note">${esc(k.T('rep.excludedLine', { a: '⁦' + fmtA(g.detail.transfers) + '⁩', b: '⁦' + fmtA(g.detail.cashDeposits) + '⁩', c: '⁦' + fmtA(g.detail.withdrawals) + '⁩', d: '⁦' + fmtA(g.detail.duplicates) + '⁩' }))}</p>` : ''}
    </div>`,
  };
}

// ---------------- financial report ----------------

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
  const dup = duplicateBankIds(state.bankAppEntries);
  const recs = sortAsc(filterRange(state.dailyRecords, from, to));
  const g = grandTotal(recs, state.bankAppEntries, from, to, dup);
  const bank = g.detail;
  const hasBank = bank.sales || bank.refunds || bank.excluded;

  if (!recs.length && !hasBank) {
    B.push({ html: `<p class="rp-empty">${esc(k.T('ledger.empty'))}</p>` });
    return doc;
  }

  if (type === 'daily') {
    const r = recs[0];
    if (r) {
      B.push({
        html: `<div class="rp-sec"><h2 class="rp-h2">${esc(k.T('rep.equation'))}</h2>
        <div class="rp-eq">
          <div class="rp-eq__t"><span>${esc(k.T('f.current'))}</span><b>${k.N(r.currentBalance)}</b></div><span class="rp-eq__op">+</span>
          <div class="rp-eq__t"><span>${esc(k.T('f.expenses'))}</span><b style="color:${COLORS.exp}">${k.N(r.totalExpenses)}</b></div><span class="rp-eq__op">−</span>
          <div class="rp-eq__t"><span>${esc(k.T('f.previous'))}</span><b>${k.N(r.yesterdayBalance)}</b></div><span class="rp-eq__op">=</span>
          <div class="rp-eq__t rp-eq__t--cash"><span>${esc(k.T('gt.cash'))}</span><b>${k.N(r.cashSalesResult)}</b></div>
        </div>
        <div class="rp-eq">
          <div class="rp-eq__t rp-eq__t--cash"><span>${esc(k.T('gt.cash'))}</span><b>${k.N(g.cash)}</b></div><span class="rp-eq__op">+</span>
          <div class="rp-eq__t rp-eq__t--bank"><span>${esc(k.T('gt.bank'))}</span><b>${k.N(g.bank)}</b></div><span class="rp-eq__op">=</span>
          <div class="rp-eq__t rp-eq__t--total"><span>${esc(k.T('gt.title'))}</span><b>${k.N(g.total)} <small>${k.cur}</small></b></div>
        </div>
        <p class="rp-note">${esc(k.T('gt.notProfit'))}</p></div>`,
      });
      if (o.expenses && r.expenses?.length) {
        B.push({ table: {
          title: k.T('f.expenses'),
          cols: [{ label: '#' }, { label: k.T('f.title') }, { label: k.T('f.amount'), num: true, cls: 'c-exp' }],
          rows: r.expenses.map((x, i) => ({ cells: [String(i + 1), esc(x.title || '—'), k.N(x.amount)] })),
          total: { cells: ['', esc(k.T('rep.total')), k.N(r.totalExpenses)] },
        } });
      }
    } else {
      B.push({ html: `<div class="rp-sec"><p class="rp-p">${esc(k.T('ledger.empty'))}</p></div>` });
    }
    if (o.banks) {
      const entries = state.bankAppEntries.filter((e) => e.date === from);
      if (entries.length) {
        B.push({ table: {
          title: k.T('rep.bankDetail'), note: k.T('home.banksNote'),
          cols: [{ label: k.T('banks.title') }, { label: k.T('bk.kind') }, { label: k.T('f.amount'), num: true, cls: 'c-bank' }, { label: k.T('gt.bankShort'), num: true }],
          rows: entries.map((e) => {
            const kind = bankEntryKind(e);
            const isDup = dup.has(e.id);
            const counted = isDup ? 0 : kind === 'sale' ? e.amount : kind === 'refund' ? -e.amount : 0;
            return { cells: [appCell(e.appId, k.L), `<span class="rp-tag ${isDup ? 'rp-tag--neg' : kind === 'sale' ? 'rp-tag--bank' : ''}">${esc(isDup ? k.T('bk.dup') : k.T('bk.' + kind))}</span>`, k.N(bankEntryType(e) === 'out' ? -e.amount : e.amount), k.N(counted)] };
          }),
          total: { cells: [esc(k.T('rep.total')), '', '', k.N(g.bank)] },
        } });
      }
    }
    if (r?.notes) B.push({ html: `<div class="rp-sec"><h2 class="rp-h2">${esc(k.T('f.notes'))}</h2><p class="rp-p">${esc(r.notes)}</p></div>` });
    B.push(signatures(k));
    return doc;
  }

  // ---- period reports
  const sum = summarize(recs);
  const pw = previousWindow(from, to);
  const prevRecs = filterRange(state.dailyRecords, pw.from, pw.to);
  const prev = summarize(prevRecs);
  const pg = grandTotal(prevRecs, state.bankAppEntries, pw.from, pw.to, dup);
  const showPrev = prev.days > 0 && sum.days > 0;
  const dGrand = (d) => (showPrev ? deltaHtml(k, d.cur, d.prev, d) : '');
  const daysWithData = new Set([...recs.map((r) => r.date), ...bank.byDate.keys()]).size || 1;

  B.push({
    html: `<div class="rp-sec"><h2 class="rp-h2">${esc(k.T('rep.summary'))}</h2>
    <div class="rp-kpis">
      ${kpi(k.T('gt.title'), `${k.N(g.total)}`, 'rp-kpi--total', dGrand({ cur: g.total, prev: pg.total }) || esc(k.cur))}
      ${kpi(k.T('gt.cash'), k.N(g.cash), 'rp-kpi--cash', dGrand({ cur: g.cash, prev: pg.cash }))}
      ${kpi(k.T('gt.bank'), k.N(g.bank), 'rp-kpi--bank', dGrand({ cur: g.bank, prev: pg.bank }))}
      ${kpi(k.T('an.expenses'), k.N(sum.expenses), 'rp-kpi--exp', dGrand({ cur: sum.expenses, prev: prev.expenses, inverse: true }))}
    </div>
    <div class="rp-kpis" style="margin-top:8px">
      ${kpi(k.T('rep.days'), `<span class="n">${sum.days}</span>`, 'rp-kpi--brand')}
      ${kpi(k.T('an.avg') + ' · ' + k.T('gt.cash'), k.N(sum.avg), '')}
      ${kpi(k.T('an.best'), sum.best ? k.N(sum.best.cashSalesResult) : '—', '', sum.best ? esc(k.D(sum.best.date, { short: true, year: false })) : '')}
      ${kpi(k.T('an.worst'), sum.worst ? k.N(sum.worst.cashSalesResult) : '—', sum.worst?.cashSalesResult < 0 ? 'rp-kpi--neg' : '', sum.worst ? esc(k.D(sum.worst.date, { short: true, year: false })) : '')}
    </div></div>`,
  });
  B.push(distribution(k, g));

  const monthly = type === 'annual' || daysBetweenInclusive(from, to) > 62;
  if (monthly) {
    const months = groupBy(recs, 'month');
    const keys = [...new Set([...months.map((m) => m.key), ...[...bank.byDate.keys()].map((d) => d.slice(0, 7))])].sort();
    const mRows = keys.map((key) => {
      const m = months.find((x) => x.key === key) || { days: 0, sales: 0, expenses: 0, avg: 0 };
      const b = [...bank.byDate].filter(([d]) => d.slice(0, 7) === key).reduce((a, [, v]) => a + v, 0);
      return { key, ...m, bank: Math.round(b * 100) / 100 };
    });
    if (mRows.length >= 2) B.push(chartBlock(k, k.T('rep.chartMonthly'), mRows.map((m) => ({ label: k.M(m.key, true).split(' ')[0], cash: m.sales, bank: m.bank }))));
    B.push({ table: {
      title: k.T('rep.details'),
      cols: [{ label: k.T('f.month') }, { label: k.T('c.days'), num: true }, { label: k.T('gt.cash'), num: true, cls: 'c-cash' }, { label: k.T('an.expenses'), num: true, cls: 'c-exp' }, { label: k.T('gt.bankShort'), num: true, cls: 'c-bank' }, { label: k.T('gt.title'), num: true, cls: 'c-total' }],
      rows: mRows.map((m) => ({ cells: [esc(k.M(m.key)), `<span class="n">${m.days}</span>`, k.N(m.sales), k.N(m.expenses), k.N(m.bank), k.N(round2(m.sales + m.bank))] })),
      total: { cells: [esc(k.T('rep.total')), `<span class="n">${sum.days}</span>`, k.N(g.cash), k.N(sum.expenses), k.N(g.bank), k.N(g.total)] },
    } });
  } else {
    const dates = [...new Set([...recs.map((r) => r.date), ...bank.byDate.keys()])].sort();
    const byDate = new Map(recs.map((r) => [r.date, r]));
    if (dates.length >= 2) B.push(chartBlock(k, k.T('rep.chartDaily'), dates.map((d) => ({ label: String(Number(d.slice(8, 10))), cash: byDate.get(d)?.cashSalesResult || 0, bank: bank.byDate.get(d) || 0 }))));
    B.push({ table: {
      title: k.T('rep.details'),
      cols: [{ label: k.T('f.date') }, { label: k.T('f.previousShort'), num: true }, { label: k.T('f.current'), num: true }, { label: k.T('f.expenses'), num: true, cls: 'c-exp' }, { label: k.T('gt.cash'), num: true, cls: 'c-cash' }, { label: k.T('gt.bankShort'), num: true, cls: 'c-bank' }, { label: k.T('gt.title'), num: true, cls: 'c-total' }],
      rows: dates.map((d) => {
        const r = byDate.get(d);
        const b = bank.byDate.get(d) || 0;
        return { cells: [esc(k.D(d, { weekday: true, short: true, year: false })), r ? k.N(r.yesterdayBalance) : '—', r ? k.N(r.currentBalance) : '—', r ? k.N(r.totalExpenses) : '—', r ? k.N(r.cashSalesResult) : '—', k.N(b), k.N(round2((r?.cashSalesResult || 0) + b))] };
      }),
      total: { cells: [esc(k.T('rep.total')), '', '', k.N(sum.expenses), k.N(g.cash), k.N(g.bank), k.N(g.total)] },
    } });
  }

  if (o.expenses) {
    const ex = expensesByTitle(recs);
    if (ex.length) {
      B.push({ table: {
        title: k.T('an.topExpenses'),
        cols: [{ label: k.T('f.title') }, { label: k.T('f.amount'), num: true, cls: 'c-exp' }, { label: '%', num: true }],
        rows: ex.map((x) => ({ cells: [esc(x.title), k.N(x.amount), `<span class="n">${sum.expenses ? ((x.amount / sum.expenses) * 100).toFixed(1) : '0'}</span>`] })),
        total: { cells: [esc(k.T('rep.total')), k.N(sum.expenses), '<span class="n">100</span>'] },
      } });
    }
  }

  if (o.banks && hasBank) {
    const apps = state.bankApps;
    const rows = apps.map((a) => {
      const own = state.bankAppEntries.filter((e) => e.appId === a.id);
      const b = bankEligible(own, from, to, dup);
      return { a, b };
    }).filter((x) => x.b.sales || x.b.refunds || x.b.excluded);
    B.push({ table: {
      title: k.T('rep.bankDetail'), note: k.T('home.banksNote'),
      cols: [{ label: k.T('banks.title') }, { label: k.T('bk.sale'), num: true }, { label: k.T('bk.refund'), num: true }, { label: k.T('gt.excluded'), num: true }, { label: k.T('gt.bankShort'), num: true, cls: 'c-bank' }, { label: k.T('gt.share'), num: true }],
      rows: rows.map(({ a, b }) => ({ cells: [appCell(a.id, k.L), k.N(b.sales), k.N(b.refunds), k.N(b.excluded), k.N(b.eligible), `<span class="n">${g.bank > 0 ? ((b.eligible / g.bank) * 100).toFixed(1) : '0'}%</span>`] })),
      total: { cells: [esc(k.T('rep.total')), k.N(bank.sales), k.N(bank.refunds), k.N(bank.excluded), k.N(bank.eligible), '<span class="n">100%</span>'] },
    } });
    if (bank.duplicateCount) B.push({ html: `<p class="rp-note" style="color:${COLORS.neg};margin:-8px 0 14px">${esc(k.T('gt.dupWarn', { n: bank.duplicateCount }))}</p>` });
  }
  B.push(signatures(k));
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
  B.push(signatures(k));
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
  B.push(signatures(k));
  return doc;
}

/** Safe file name: keeps letters of any script, digits, dash. */
export function fileName(...parts) {
  return parts.filter(Boolean).join('-').replace(/[\\/:*?"<>|#%\s]+/g, '-').replace(/-+/g, '-').slice(0, 90) + '.pdf';
}
