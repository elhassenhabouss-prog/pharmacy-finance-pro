// Home (v3.3): total collections is the centre of the screen.
// Order: date · total collections card · cash box · trend · payment apps (top 3) · latest 3 days.
// Every figure comes from core/collections.js, like the ledger, analytics and reports.

import { state } from '../data/store.js';
import { t, fmtDate, fmtMonth, getLang, weekdayName } from '../i18n.js';
import { html, render, on } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { mountChart } from '../ui/chart.js';
import { formatAmount } from '../core/money.js';
import { previousRecord } from '../core/accounting.js';
import { dayFigures, previousDay, periodFigures, stats, appRanking, bankForDate, lastCollectionDates } from '../core/collections.js';
import { parseISO, addDays, startOfMonth } from '../core/dates.js';
import { setTopbar } from '../app.js';
import { delta, recordRow, openDayDetail, today, appName, appMark, openBankDaySheet, cashBox } from './shared.js';

export function mount({ root }) {
  const d = today();
  const recs = state.dailyRecords; // newest first
  const entries = state.bankAppEntries;
  const todayRec = recs.find((r) => r.date === d) || null;
  const shown = todayRec || recs[0] || null;
  const wd = parseISO(d).getUTCDay();
  const cur = globalThis.__currency;

  setTopbar({ title: t('nav.home'), brand: true, actions: html`<a class="icon-btn" href="#/settings" aria-label="${t('nav.settings')}">${icon('settings')}</a>` });

  const dateHead = html`<div class="datehead">
    <span class="datehead__day">${weekdayName(wd)}</span>
    <span class="datehead__date">${fmtDate(d)}</span>
  </div>`;

  if (!recs.length) {
    render(root, html`<div class="stack">
      ${dateHead}
      <section class="hero" aria-labelledby="h-empty">
        <div class="hero__top"><span class="hero__label" id="h-empty">${t('gt.today')}</span><span class="hero__status">${t('home.status.pending')}</span></div>
        <div class="hero__amount amount num">0<span class="cur">${cur}</span></div>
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

  // ---- figures (single accounting source)
  const day = dayFigures(shown, entries);
  const prev = previousDay(recs, entries, shown.date);
  const last30 = recs.filter((r) => r.date > addDays(d, -30) && r.date <= d).map((r) => dayFigures(r, entries));
  const avg30 = stats(last30.map((x) => x.total));
  const monthKey = d.slice(0, 7);
  const month = periodFigures(recs, entries, startOfMonth(d), d);
  const isToday = !!todayRec;
  const todayApps = !isToday ? bankForDate(entries, d) : null; // collections already entered for an unrecorded today
  const pos = Math.max(0, day.cash) + Math.max(0, day.bank);
  const cs = pos ? (Math.max(0, day.cash) / pos) * 100 : 0;
  const bs = pos ? 100 - cs : 0;

  // ---- apps this month
  const ranked = appRanking(state.bankApps.filter((a) => !a.hidden), month.byApp);
  const lastDates = lastCollectionDates(entries);
  const top = ranked.filter((r) => r.recorded).slice(0, 3);

  render(root, html`
    <div class="home">
      <div class="stack">
        ${dateHead}

        <section class="hero hero--total" aria-labelledby="h-total">
          <div class="hero__top">
            <span class="hero__label" id="h-total">${isToday ? t('gt.today') : t('home.lastTotal')}</span>
            <span class="hero__status ${isToday ? 'hero__status--done' : ''}">${isToday ? t('home.status.done') : t('home.status.pending')}</span>
          </div>
          <div class="hero__date">${fmtDate(shown.date, { weekday: true })}</div>
          <div class="hero__amount amount num" aria-live="polite">${formatAmount(day.total)}<span class="cur">${cur}</span></div>
          <div class="hsplit">
            <div class="hsplit__c"><span class="hsplit__l"><i class="dot-cash"></i>${t('gt.cash')}</span><b class="num">${formatAmount(day.cash)}</b><bdi dir="ltr" class="hsplit__p">${pos ? cs.toFixed(0) + '%' : '—'}</bdi></div>
            <div class="hsplit__c"><span class="hsplit__l"><i class="dot-bank"></i>${t('gt.bankS')}</span><b class="num">${day.bankRecorded ? formatAmount(day.bank) : '—'}</b><bdi dir="ltr" class="hsplit__p">${pos && day.bankRecorded ? bs.toFixed(0) + '%' : t('col.notRecordedS')}</bdi></div>
          </div>
          ${pos ? html`<div class="hbar" role="img" aria-label="${t('gt.dist')}: ${cs.toFixed(0)}% / ${bs.toFixed(0)}%"><span class="hbar__cash" style="width:${cs.toFixed(2)}%"></span><span class="hbar__bank" style="width:${bs.toFixed(2)}%"></span></div>` : ''}
          <div class="hstats">
            <div><span>${t('home.vsPrevShort')}</span><b>${prev ? delta(day.total, prev.total) || '—' : '—'}</b>${prev ? html`<small>${fmtDate(prev.date, { year: false })}</small>` : ''}</div>
            <div><span>${t('home.vsAvg')}</span><b class="num">${avg30.n >= 2 ? formatAmount(Math.round(avg30.avg)) : '—'}</b>${avg30.n ? html`<small>${t('home.nDays', { n: avg30.n })}</small>` : ''}</div>
            <div><span>${t('home.monthTotal')}</span><b class="num">${formatAmount(month.total)}</b><small>${fmtMonth(monthKey, getLang(), true)}</small></div>
          </div>
          ${todayApps?.recorded ? html`<p class="hero__hint">${icon('info')}${t('home.todayAppsOnly', { amount: formatAmount(todayApps.amount) })}</p>` : ''}
          <div class="hero__actions">
            ${isToday
              ? html`<button type="button" class="btn btn--accent" data-day="${todayRec.id}">${t('c.details')}</button><a class="btn btn--ghost-hero" href="#/entry/${todayRec.id}">${icon('edit')}${t('home.edit')}</a>`
              : html`<a class="btn btn--accent btn--lg" href="#/entry">${icon('plus')}${t('home.record')}</a>`}
          </div>
        </section>

        <section class="section" aria-labelledby="h-cash">
          <div class="section__head"><h2 class="section__title" id="h-cash">${t('home.cashbox')}</h2><span class="section__note">${fmtDate(shown.date, { weekday: true, year: false })}</span></div>
          ${cashBox(shown)}
        </section>

        <section class="section" aria-labelledby="h-trend">
          <div class="section__head"><h2 class="section__title" id="h-trend">${t('home.trend')}</h2><a class="link" href="#/analytics">${t('nav.analytics')}${icon('chevron', 'chev')}</a></div>
          <div class="panel panel--pad"><div id="trend"></div>
            <div class="chart__legend"><span><i></i>${t('gt.title')} · ${t('home.days14')}</span></div></div>
        </section>
      </div>

      <div class="stack home__side">
        <section class="section" aria-labelledby="h-banks">
          <div class="section__head">
            <h2 class="section__title" id="h-banks">${t('banks.title')}</h2>
            <a class="link" href="#/banks">${t('home.seeAll')}${icon('chevron', 'chev')}</a>
          </div>
          <div class="panel panel--flush">
            <div class="apps-sum">
              <span class="apps-sum__l">${t('home.appsMonth', { month: fmtMonth(monthKey) })}</span>
              <b class="apps-sum__v num t-bank">${formatAmount(month.bank)}</b>
            </div>
            ${top.length ? html`<ul class="list">${top.map((r) => appRow(r, lastDates.get(r.app.id)))}</ul>`
              : html`<p class="apps-empty">${t('home.noApps')}</p>`}
            <div class="apps-foot"><button type="button" class="btn btn--ghost btn--block" data-bank-new>${icon('plus')}${t('banks.record')}</button></div>
          </div>
        </section>

        <section class="section" aria-labelledby="h-recent">
          <div class="section__head"><h2 class="section__title" id="h-recent">${t('home.recent')}</h2><a class="link" href="#/ledger">${t('home.seeAll')}${icon('chevron', 'chev')}</a></div>
          <div class="panel panel--flush"><ul class="list">
            ${recs.slice(0, 3).map((r) => recordRow(r, { prev: previousRecord(recs, r.date) }))}
          </ul></div>
        </section>
      </div>
    </div>
  `);

  // trend: total collections over the last 14 recorded days
  const series = recs.slice(0, 14).map((r) => dayFigures(r, entries)).reverse();
  const lang = getLang();
  const chart = mountChart(root.querySelector('#trend'), {
    type: 'line',
    height: 150,
    showLast: true,
    data: series.map((x) => ({ label: x.date, value: x.total, x })),
    xLabel: (p) => `${+p.label.slice(8, 10)}/${+p.label.slice(5, 7)}`,
    ariaLabel: `${t('home.trend')} — ${t('home.days14')}`,
    tooltip: (p) => `${fmtDate(p.label, { weekday: true, year: false }, lang)}<b>${formatAmount(p.value)} ${cur}</b>${t('gt.cash')}: ${formatAmount(p.x.cash)}<br>${t('gt.bankS')}: ${p.x.bankRecorded ? formatAmount(p.x.bank) : '—'}`,
  });

  const off = [
    on(root, 'click', '[data-day]', (e, el) => openDayDetail(el.dataset.day)),
    on(root, 'click', '[data-bank]', (e, el) => openBankDaySheet({ appId: el.dataset.bank })),
    on(root, 'click', '[data-bank-new]', () => openBankDaySheet({})),
  ];
  return () => { chart.destroy(); off.forEach((f) => f()); };
}

/** One payment app: logo, name, amount, share of app sales, small bar in the app's colour, last record. */
export function appRow(r, lastDate, { href = null } = {}) {
  const inner = html`
    ${appMark(r.app)}
    <span class="item__main">
      <span class="approw__top"><span class="item__title">${appName(r.app)}</span><span class="item__amount amt-sm num">${r.recorded ? formatAmount(r.amount) : '—'}</span></span>
      <span class="approw__bar" aria-hidden="true"><span style="width:${(r.share * 100).toFixed(1)}%;background:${r.app.color || 'var(--chart-bank)'}"></span></span>
      <span class="approw__meta"><span>${lastDate ? `${t('banks.lastEntry')}: ${fmtDate(lastDate, { year: false })}` : t('banks.none')}</span><bdi dir="ltr">${r.recorded ? (r.share * 100).toFixed(1) + '%' : ''}</bdi></span>
    </span>`;
  return href
    ? html`<li><a class="item approw" href="${href}">${inner}${icon('chevron', 'chev')}</a></li>`
    : html`<li><button type="button" class="item approw" data-bank="${r.app.id}">${inner}</button></li>`;
}
