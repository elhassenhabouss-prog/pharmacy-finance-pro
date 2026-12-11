// Reports: daily / weekly / monthly / annual / custom, in Arabic or French, printed to PDF.
// Printing uses the browser engine, which shapes Arabic correctly (unlike JS PDF libraries).

import { state } from '../data/store.js';
import { t, fmtDate, fmtMonth, fmtDateTime, getLang } from '../i18n.js';
import { html, render, on, raw, esc } from '../ui/dom.js';
import { icon, LOGO_SVG } from '../ui/icons.js';
import { formatAmount, pctChange } from '../core/money.js';
import { filterRange, groupBy, summarize, previousWindow, expensesByTitle, sortAsc } from '../core/accounting.js';
import { bankTotals } from '../core/ledgers.js';
import { isISODate, startOfWeek, addDays, startOfMonth, endOfMonth, startOfYear, endOfYear, todayISO } from '../core/dates.js';
import { setTopbar } from '../app.js';
import { segmented, today } from './shared.js';

const TYPES = ['daily', 'weekly', 'monthly', 'annual', 'custom'];
const ui = { type: 'monthly', date: null, from: null, to: null, lang: null, banks: true, expenses: true, preview: false };

function rangeFor() {
  const d = ui.date || today();
  switch (ui.type) {
    case 'daily': return { from: d, to: d };
    case 'weekly': { const s = startOfWeek(d); return { from: s, to: addDays(s, 6) }; }
    case 'monthly': return { from: startOfMonth(d), to: endOfMonth(d) };
    case 'annual': return { from: startOfYear(d), to: endOfYear(d) };
    default: return { from: ui.from || startOfMonth(today()), to: ui.to || today() };
  }
}

export function mount({ root, query }) {
  if (TYPES.includes(query.type)) ui.type = query.type;
  if (isISODate(query.date)) ui.date = query.date;
  if (isISODate(query.from)) ui.from = query.from;
  if (isISODate(query.to)) ui.to = query.to;
  if (!ui.lang) ui.lang = getLang();
  if (query.auto) ui.preview = true;
  if (!ui.date) ui.date = state.dailyRecords[0]?.date || today();

  setTopbar({ title: t('rep.title'), back: '#/more' });

  const draw = () => {
    const { from, to } = rangeFor();
    const dateInput = (() => {
      if (ui.type === 'custom') return html`<div class="form-grid form-grid--2">
        <label class="field"><span class="field__label">${t('period.from')}</span><input class="input" type="date" data-k="from" value="${from}" /></label>
        <label class="field"><span class="field__label">${t('period.to')}</span><input class="input" type="date" data-k="to" value="${to}" /></label></div>`;
      if (ui.type === 'monthly') return html`<label class="field"><span class="field__label">${t('f.month')}</span><input class="input" type="month" data-k="month" value="${ui.date.slice(0, 7)}" /></label>`;
      if (ui.type === 'annual') {
        const years = [...new Set([today().slice(0, 4), ...state.dailyRecords.map((r) => r.date.slice(0, 4))])].sort().reverse();
        return html`<label class="field"><span class="field__label">${t('rep.yearOf')}</span><select class="select" data-k="year">${years.map((y) => html`<option ${y === ui.date.slice(0, 4) ? raw('selected') : ''}>${y}</option>`)}</select></label>`;
      }
      return html`<label class="field"><span class="field__label">${ui.type === 'weekly' ? t('rep.weekOf') : t('f.date')}</span><input class="input" type="date" data-k="date" value="${ui.date}" max="${today()}" /></label>`;
    })();

    render(root, html`<div class="stack">
      <div class="stack-sm">
        ${segmented(TYPES.map((k) => [k, t('rep.s.' + k)]), ui.type, 'data-type')}
        ${dateInput}
        <div class="row wrap" style="gap:var(--s-4)">
          <div class="field" style="min-width:160px"><span class="field__label">${t('rep.lang')}</span>
            ${segmented([['ar', 'العربية'], ['fr', 'Français']], ui.lang, 'data-lang')}</div>
          <fieldset class="field" style="border:0;padding:0;margin:0"><legend class="field__label">${t('rep.sections')}</legend>
            <div class="row wrap" style="gap:var(--s-4)">
              <label class="check"><input type="checkbox" data-opt="expenses" ${ui.expenses ? raw('checked') : ''} /><span>${t('rep.includeExpenses')}</span></label>
              <label class="check"><input type="checkbox" data-opt="banks" ${ui.banks ? raw('checked') : ''} /><span>${t('rep.includeBanks')}</span></label>
            </div></fieldset>
        </div>
        <div class="row wrap">
          <button type="button" class="btn btn--primary btn--lg" data-print>${icon('printer')}${t('rep.print')}</button>
          <button type="button" class="btn btn--ghost btn--lg" data-preview>${icon('report')}${ui.preview ? t('rep.close') : t('rep.generate')}</button>
        </div>
        <p class="muted" style="font-size:var(--fs-12)">${t('rep.hint')}</p>
      </div>
      ${ui.preview ? html`<div class="report-preview"><div class="report-paper">${raw(buildReport({ from, to }))}</div></div>` : ''}
    </div>`);
  };

  draw();
  if (query.auto) setTimeout(() => root.querySelector('.report-preview')?.scrollIntoView({ behavior: 'smooth' }), 100);

  const offs = [
    on(root, 'click', '[data-type]', (e, el) => { ui.type = el.dataset.type; draw(); }),
    on(root, 'click', '[data-lang]', (e, el) => { ui.lang = el.dataset.lang; draw(); }),
    on(root, 'change', '[data-opt]', (e, el) => { ui[el.dataset.opt] = el.checked; draw(); }),
    on(root, 'change', '[data-k]', (e, el) => {
      const k = el.dataset.k;
      const v = el.value;
      if (k === 'month' && /^\d{4}-\d{2}$/.test(v)) ui.date = v + '-01';
      else if (k === 'year') ui.date = v + '-01-01';
      else if (k === 'date' && isISODate(v)) ui.date = v;
      else if ((k === 'from' || k === 'to') && isISODate(v)) ui[k] = v;
      draw();
    }),
    on(root, 'click', '[data-preview]', () => { ui.preview = !ui.preview; draw(); }),
    on(root, 'click', '[data-print]', () => printReport(buildReport(rangeFor()))),
  ];
  return () => offs.forEach((f) => f());
}

// ---------------- report document ----------------
function buildReport({ from, to }) {
  const L = ui.lang;
  const T = (k, p) => t(k, p, L);
  const D = (d, o) => fmtDate(d, o, L);
  const A = (v) => formatAmount(v);
  const cur = globalThis.__currency || 'MRU';
  const s = state.settings;
  const name = (L === 'fr' ? s.pharmacyNameFr || s.pharmacyName : s.pharmacyName || s.pharmacyNameFr) || T('app.name');
  const recs = sortAsc(filterRange(state.dailyRecords, from, to));
  const sum = summarize(recs);
  const pw = previousWindow(from, to);
  const prev = summarize(filterRange(state.dailyRecords, pw.from, pw.to));
  const title = T('rep.' + ui.type);
  const periodLabel = ui.type === 'daily' ? D(from, { weekday: true })
    : ui.type === 'monthly' ? fmtMonth(from.slice(0, 7), L)
    : ui.type === 'annual' ? from.slice(0, 4)
    : `${D(from)} — ${D(to)}`;
  const pct = (a, b) => {
    const p = pctChange(a, b);
    return p === null ? '—' : (p > 0 ? '+' : p < 0 ? '−' : '') + Math.abs(p).toFixed(1) + '%';
  };
  const e = esc;
  const logo = s.pharmacyLogo ? `<img src="${e(s.pharmacyLogo)}" alt="">` : LOGO_SVG;

  let out = `<article class="rpt" dir="${L === 'ar' ? 'rtl' : 'ltr'}" lang="${L}">
  <header class="rpt__head">
    <div class="rpt__brand"><span class="rpt__logo">${logo}</span><div><div class="rpt__name">${e(name)}</div>
      <div class="rpt__contact">${e([s.pharmacyAddress, s.pharmacyPhone].filter(Boolean).join(' · '))}</div></div></div>
    <div class="rpt__title"><div class="rpt__kind">${e(title)}</div><div class="rpt__period">${e(periodLabel)}</div></div>
  </header>`;

  if (!recs.length) {
    out += `<p class="rpt__empty">${e(T('ledger.empty'))}</p>`;
  } else if (ui.type === 'daily') {
    const r = recs[0];
    out += `<section class="rpt__sec"><h2>${e(T('rep.summary'))}</h2>
      <table class="rpt__eq"><tbody>
        <tr><td>${e(T('f.current'))}</td><td class="n">${A(r.currentBalance)}</td></tr>
        <tr><td>+ ${e(T('f.expenses'))}</td><td class="n">${A(r.totalExpenses)}</td></tr>
        <tr><td>− ${e(T('f.previous'))}</td><td class="n">${A(r.yesterdayBalance)}</td></tr>
        <tr class="tot"><td>= ${e(T('f.result'))}</td><td class="n">${A(r.cashSalesResult)} ${cur}</td></tr>
      </tbody></table></section>`;
    if (r.expenses.length) {
      out += `<section class="rpt__sec"><h2>${e(T('f.expenses'))}</h2><table><thead><tr><th>${e(T('f.title'))}</th><th class="n">${e(T('f.amount'))}</th></tr></thead><tbody>
        ${r.expenses.map((x) => `<tr><td>${e(x.title || '—')}</td><td class="n">${A(x.amount)}</td></tr>`).join('')}
        <tr class="tot"><td>${e(T('rep.total'))}</td><td class="n">${A(r.totalExpenses)}</td></tr></tbody></table></section>`;
    }
    if (r.notes) out += `<section class="rpt__sec"><h2>${e(T('f.notes'))}</h2><p>${e(r.notes)}</p></section>`;
  } else {
    const kpis = [
      [T('an.sales'), A(sum.sales), pct(sum.sales, prev.sales)],
      [T('an.expenses'), A(sum.expenses), pct(sum.expenses, prev.expenses)],
      [T('an.avg'), A(sum.avg), pct(sum.avg, prev.avg)],
      [T('an.days'), String(sum.days), ''],
    ];
    out += `<section class="rpt__sec"><h2>${e(T('rep.summary'))}</h2>
      <div class="rpt__kpis">${kpis.map(([k, v, p]) => `<div><span>${e(k)}</span><b>${e(v)}</b>${p && prev.days && sum.days ? `<small>${e(T('an.prevPeriod'))}: <bdi dir="ltr">${e(p)}</bdi></small>` : ''}</div>`).join('')}</div>
      <table><tbody>
        <tr><td>${e(T('an.best'))}</td><td>${e(D(sum.best.date, { weekday: true }))}</td><td class="n">${A(sum.best.cashSalesResult)}</td></tr>
        <tr><td>${e(T('an.worst'))}</td><td>${e(D(sum.worst.date, { weekday: true }))}</td><td class="n">${A(sum.worst.cashSalesResult)}</td></tr>
        <tr><td>${e(T('an.median'))}</td><td></td><td class="n">${A(sum.median)}</td></tr>
      </tbody></table></section>`;

    if (ui.type === 'annual' || recs.length > 62) {
      const months = groupBy(recs, 'month');
      out += `<section class="rpt__sec"><h2>${e(T('rep.details'))}</h2><table><thead><tr><th>${e(T('f.month'))}</th><th class="n">${e(T('c.days'))}</th><th class="n">${e(T('an.sales'))}</th><th class="n">${e(T('an.expenses'))}</th><th class="n">${e(T('ledger.avg'))}</th></tr></thead><tbody>
        ${months.map((m) => `<tr><td>${e(fmtMonth(m.key, L))}</td><td class="n">${m.days}</td><td class="n">${A(m.sales)}</td><td class="n">${A(m.expenses)}</td><td class="n">${A(m.avg)}</td></tr>`).join('')}
        <tr class="tot"><td>${e(T('rep.total'))}</td><td class="n">${sum.days}</td><td class="n">${A(sum.sales)}</td><td class="n">${A(sum.expenses)}</td><td class="n">${A(sum.avg)}</td></tr></tbody></table></section>`;
    } else {
      out += `<section class="rpt__sec"><h2>${e(T('rep.details'))}</h2><table><thead><tr><th>${e(T('f.date'))}</th><th class="n">${e(T('f.previous'))}</th><th class="n">${e(T('f.current'))}</th><th class="n">${e(T('f.expenses'))}</th><th class="n">${e(T('f.result'))}</th></tr></thead><tbody>
        ${recs.map((r) => `<tr><td>${e(D(r.date, { weekday: true, short: true, year: false }))}</td><td class="n">${A(r.yesterdayBalance)}</td><td class="n">${A(r.currentBalance)}</td><td class="n">${A(r.totalExpenses)}</td><td class="n"><b>${A(r.cashSalesResult)}</b></td></tr>`).join('')}
        <tr class="tot"><td>${e(T('rep.total'))}</td><td></td><td></td><td class="n">${A(sum.expenses)}</td><td class="n">${A(sum.sales)}</td></tr></tbody></table></section>`;
    }
    if (ui.expenses) {
      const ex = expensesByTitle(recs);
      if (ex.length) {
        out += `<section class="rpt__sec"><h2>${e(T('an.topExpenses'))}</h2><table><thead><tr><th>${e(T('f.title'))}</th><th class="n">${e(T('f.amount'))}</th><th class="n">%</th></tr></thead><tbody>
          ${ex.map((x) => `<tr><td>${e(x.title)}</td><td class="n">${A(x.amount)}</td><td class="n">${sum.expenses ? ((x.amount / sum.expenses) * 100).toFixed(1) : '0'}</td></tr>`).join('')}
          <tr class="tot"><td>${e(T('rep.total'))}</td><td class="n">${A(sum.expenses)}</td><td class="n">100</td></tr></tbody></table></section>`;
      }
    }
  }

  if (ui.banks) {
    const bt = bankTotals(state.bankAppEntries, state.bankApps, from, to);
    if (bt.count) {
      const nm = (a) => (L === 'fr' ? a.nameFr || a.nameAr : a.nameAr || a.nameFr);
      out += `<section class="rpt__sec"><h2>${e(T('an.banks'))} <small>${e(T('home.banksNote'))}</small></h2><table><thead><tr><th>${e(T('banks.title'))}</th><th class="n">${e(T('banks.in'))}</th><th class="n">${e(T('banks.out'))}</th><th class="n">${e(T('banks.net'))}</th></tr></thead><tbody>
        ${bt.rows.filter((r) => r.count).map((r) => `<tr><td>${e(nm(r.app))}</td><td class="n">${A(r.in)}</td><td class="n">${A(r.out)}</td><td class="n">${A(r.net)}</td></tr>`).join('')}
        <tr class="tot"><td>${e(T('rep.total'))}</td><td class="n">${A(bt.in)}</td><td class="n">${A(bt.out)}</td><td class="n">${A(bt.net)}</td></tr></tbody></table></section>`;
    }
  }

  const now = new Date();
  out += `<footer class="rpt__foot"><div>${e(T('rep.generated', { date: fmtDateTime(now.toISOString(), L) }))} · ${e(T('app.name'))} · ${cur}</div>
    <div class="rpt__sign">${e(T('rep.signature'))}</div></footer></article>`;
  return out;
}

function printReport(markup) {
  let host = document.getElementById('print-root');
  if (!host) {
    host = document.createElement('div');
    host.id = 'print-root';
    document.body.appendChild(host);
  }
  host.innerHTML = markup;
  document.documentElement.classList.add('printing');
  const done = () => {
    document.documentElement.classList.remove('printing');
    host.innerHTML = '';
    window.removeEventListener('afterprint', done);
  };
  window.addEventListener('afterprint', done);
  const imgs = [...host.querySelectorAll('img')];
  Promise.all(imgs.map((im) => (im.complete ? null : new Promise((r) => { im.onload = im.onerror = r; })))).then(() => {
    setTimeout(() => window.print(), 50);
  });
}

export { todayISO };
