// Home: the daily financial centre. Readable in three seconds:
// 1) today's result  2) status + action  3) cash box  4) trend  5) banks (separate)  6) recent.

import { state } from '../data/store.js';
import { t, fmtDate, getLang, weekdayName } from '../i18n.js';
import { html, render, on, money } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { mountChart } from '../ui/chart.js';
import { formatAmount } from '../core/money.js';
import { previousRecord, summarize, sortAsc } from '../core/accounting.js';
import { bankTotals, grandTotal, dayGrand, duplicateBankIds } from '../core/ledgers.js';
import { parseISO, addDays, startOfMonth, endOfMonth } from '../core/dates.js';
import { setTopbar } from '../app.js';
import { delta, recordRow, openDayDetail, today, appName, appMark, openBankDaySheet, grandPanel } from './shared.js';

export function mount({ root }) {
  const d = today();
  const recs = state.dailyRecords; // desc
  const todayRec = recs.find((r) => r.date === d) || null;
  const shown = todayRec || recs[0] || null;
  const prev = shown ? previousRecord(recs, shown.date) : null;
  const last30 = recs.filter((r) => r.date > addDays(d, -30) && r.date <= d);
  const avg30 = summarize(last30).avg;
  const wd = parseISO(d).getUTCDay();

  setTopbar({ title: t('nav.home'), brand: true, actions: html`<a class="icon-btn" href="#/settings" aria-label="${t('nav.settings')}">${icon('settings')}</a>` });

  const dateHead = html`<div class="datehead">
    <span class="datehead__day">${weekdayName(wd)}</span>
    <span class="datehead__date">${fmtDate(d)}</span>
  </div>`;

  if (!recs.length) {
    render(root, html`<div class="stack">
      ${dateHead}
      <section class="hero" aria-labelledby="h-empty">
        <div class="hero__top"><span class="hero__label" id="h-empty">${t('f.resultToday')}</span><span class="hero__status">${t('home.status.pending')}</span></div>
        <div class="hero__amount amount num">0<span class="cur">${globalThis.__currency}</span></div>
        <div class="hero__eq"><span>${t('f.equation')}</span></div>
        <div class="hero__actions"><a class="btn btn--accent btn--lg" href="#/entry">${icon('plus')}${t('home.record')}</a></div>
      </section>
      <div class="empty empty--sm" style="align-items:flex-start;text-align:start">
        <h2>${t('home.empty.title')}</h2>
        <p>${t('home.empty.body')}</p>
        <a class="btn btn--ghost" href="#/settings?import=1">${icon('upload')}${t('home.empty.import')}</a>
      </div>
    </div>`);
    return;
  }

  const isToday = !!todayRec;
  const heroLabel = isToday ? t('f.resultToday') : `${t('home.lastResult')} · ${fmtDate(shown.date, { year: false })}`;

  // ---- Bank summary (this month), kept visually and logically apart from the cash box
  const mFrom = startOfMonth(d);
  const mTo = endOfMonth(d);
  const bt = bankTotals(state.bankAppEntries, state.bankApps.filter((a) => !a.hidden), mFrom, mTo);
  const bToday = bankTotals(state.bankAppEntries, state.bankApps, d, d);
  const dup = duplicateBankIds(state.bankAppEntries);
  const dayG = dayGrand(shown, state.bankAppEntries, dup);
  dayG.detail = grandTotal([shown], state.bankAppEntries, shown.date, shown.date, dup).detail;
  const gm = startOfMonth(shown.date);
  const monthG = grandTotal(state.dailyRecords, state.bankAppEntries, gm, endOfMonth(shown.date), dup);

  const bankSub = (id) => {
    const todayNet = bToday.rows.find((x) => x.app.id === id)?.net || 0;
    if (todayNet) return `${t('home.bankToday')}: ${formatAmount(todayNet)}`;
    const last = state.bankAppEntries.filter((e) => e.appId === id).reduce((m, e) => (!m || e.date > m.date ? e : m), null);
    return last ? `${t('banks.lastEntry')}: ${fmtDate(last.date, { year: false })}` : t('banks.none');
  };

  render(root, html`
    <div class="home">
      <div class="stack">
        ${dateHead}
        <section class="hero" aria-labelledby="h-res">
          <div class="hero__top">
            <span class="hero__label" id="h-res">${heroLabel}</span>
            <span class="hero__status ${isToday ? 'hero__status--done' : ''}">${isToday ? t('home.status.done') : t('home.status.pending')}</span>
          </div>
          <div class="hero__amount amount num" aria-live="polite">${formatAmount(shown.cashSalesResult)}<span class="cur">${globalThis.__currency}</span></div>
          <div class="hero__meta">
            ${prev ? html`<span>${delta(shown.cashSalesResult, prev.cashSalesResult)} ${t('home.vsPrev', { date: fmtDate(prev.date, { year: false }) })}</span>` : ''}
            ${avg30 && last30.length > 2 ? html`<span>${t('home.vsAvg')}: <span class="amount num">${formatAmount(avg30)}</span></span>` : ''}
          </div>
          <div class="hero__eq eqs" aria-label="${t('f.equation')}">
            <span class="eqs__t"><small>${t('f.current')}</small><b>${formatAmount(shown.currentBalance)}</b></span>
            <span class="eqs__t"><small>+ ${t('f.expenses')}</small><b>${formatAmount(shown.totalExpenses)}</b></span>
            <span class="eqs__t"><small>− ${t('f.previousShort')}</small><b>${formatAmount(shown.yesterdayBalance)}</b></span>
          </div>
          <div class="hero__actions">
            ${isToday
              ? html`<a class="btn btn--ghost-hero" href="#/entry/${todayRec.id}">${icon('edit')}${t('home.edit')}</a><button type="button" class="btn btn--accent" data-day="${todayRec.id}">${t('c.details')}</button>`
              : html`<a class="btn btn--accent btn--lg" href="#/entry">${icon('plus')}${t('home.record')}</a>`}
          </div>
        </section>

        <section class="section" aria-labelledby="h-gt">
          <div class="section__head"><h2 class="section__title" id="h-gt">${t('gt.title')}</h2><span class="section__note">${fmtDate(shown.date, { weekday: true, year: false })}</span></div>
          ${grandPanel(dayG, { month: monthG, monthLabel: t('gt.month') })}
        </section>

        <section class="section" aria-labelledby="h-cash">
          <div class="section__head"><h2 class="section__title" id="h-cash">${t('home.cashbox')}</h2><span class="section__note">${fmtDate(shown.date, { weekday: true, year: false })}</span></div>
          <div class="kv">
            <div class="kv__cell"><span class="kv__label">${t('f.current')}</span><span class="kv__value">${money(shown.currentBalance, { cur: false })}</span></div>
            <div class="kv__cell"><span class="kv__label">${t('f.previousShort')}</span><span class="kv__value">${money(shown.yesterdayBalance, { cur: false })}</span></div>
            <div class="kv__cell"><span class="kv__label">${t('f.expenses')}</span><span class="kv__value">${money(shown.totalExpenses, { cur: false })}</span></div>
          </div>
        </section>

        <section class="section" aria-labelledby="h-trend">
          <div class="section__head"><h2 class="section__title" id="h-trend">${t('home.trend')}</h2><a class="link" href="#/analytics">${t('nav.analytics')}${icon('chevron', 'chev')}</a></div>
          <div class="panel"><div class="sparkline-wrap"><div id="trend"></div>
            <div class="chart__legend"><span><i></i>${t('home.days14')}</span></div></div></div>
        </section>
      </div>

      <div class="stack home__side">
        <section class="section" aria-labelledby="h-banks">
          <div class="section__head">
            <h2 class="section__title" id="h-banks">${t('home.banks')}</h2>
            <a class="link" href="#/banks">${t('home.seeAll')}${icon('chevron', 'chev')}</a>
          </div>
          <div class="panel panel--flush">
            <div style="padding:var(--s-4) var(--s-4) var(--s-3);display:flex;flex-direction:column;gap:6px">
              <span class="section__note">${t('home.banksNote')}</span>
              <div class="row row--between" style="align-items:baseline">
                <span style="font-size:var(--fs-13);color:var(--ink-2)">${t('home.thisMonth')}</span>
                <span style="font-size:var(--fs-22);font-weight:600">${money(bt.net)}</span>
              </div>
              ${bt.in > 0 ? html`<div class="sharebar" aria-hidden="true">${bt.rows.filter((r) => r.in > 0).map((r) => html`<span style="width:${(r.share * 100).toFixed(2)}%;background:${r.app.color}"></span>`)}</div>` : ''}
            </div>
            <ul class="list" style="border-top:1px solid var(--line)">
              ${bt.rows.map((r) => html`<li><button type="button" class="item" data-bank="${r.app.id}" style="min-height:52px">
                ${appMark(r.app)}
                <span class="item__main"><span class="item__title">${appName(r.app)}</span>
                  <span class="item__sub">${bankSub(r.app.id)}</span></span>
                <span class="item__end"><span class="item__amount" style="font-size:var(--fs-14)">${money(r.net, { cur: false })}</span></span>
              </button></li>`)}
            </ul>
            <div style="padding:var(--s-3);border-top:1px solid var(--line)"><button type="button" class="btn btn--ghost btn--block" data-bank-new>${icon('plus')}${t('home.addBank')}</button></div>
          </div>
        </section>

        <section class="section" aria-labelledby="h-recent">
          <div class="section__head"><h2 class="section__title" id="h-recent">${t('home.recent')}</h2><a class="link" href="#/ledger">${t('home.seeAll')}${icon('chevron', 'chev')}</a></div>
          <div class="panel panel--flush"><ul class="list">
            ${recs.slice(0, 5).map((r) => recordRow(r, { prev: previousRecord(recs, r.date), showMonth: false }))}
          </ul></div>
        </section>
      </div>
    </div>
  `);

  // trend chart: last 14 records
  const series = sortAsc(recs.slice(0, 14));
  const lang = getLang();
  const chart = mountChart(root.querySelector('#trend'), {
    type: 'line',
    height: 150,
    showLast: true,
    data: series.map((r) => ({ label: r.date, value: r.cashSalesResult, r })),
    xLabel: (p) => String(parseISO(p.label).getUTCDate()),
    ariaLabel: `${t('home.trend')} — ${t('home.days14')}`,
    tooltip: (p) => `${fmtDate(p.label, { weekday: true, year: false }, lang)}<b>${formatAmount(p.value)} ${globalThis.__currency}</b>`,
  });

  const off = [
    on(root, 'click', '[data-day]', (e, el) => openDayDetail(el.dataset.day)),
    on(root, 'click', '[data-bank]', (e, el) => openBankDaySheet({ appId: el.dataset.bank })),
    on(root, 'click', '[data-bank-new]', () => openBankDaySheet({})),
  ];
  return () => { chart.destroy(); off.forEach((f) => f()); };
}
