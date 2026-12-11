// Analytics centre: real data only. Empty periods say so instead of inventing numbers.

import { state } from '../data/store.js';
import { t, fmtDate, fmtMonth, getLang, weekdayName } from '../i18n.js';
import { html, render, on, money, esc } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { mountChart } from '../ui/chart.js';
import { formatAmount } from '../core/money.js';
import {
  filterRange, groupBy, summarize, previousWindow, movingAverage, weekdayProfile, expensesByTitle, trendSlope, sortAsc,
} from '../core/accounting.js';
import { bankTotals, bankByMonth, grandTotal, duplicateBankIds } from '../core/ledgers.js';
import { weekday, parseISO, addDays, startOfWeek } from '../core/dates.js';
import { setTopbar } from '../app.js';
import { periodRange, segmented, delta, openDayDetail, emptyState, appName, today, grandPanel } from './shared.js';

const ui = { gran: 'day', period: '3m', custom: {}, table: false };

export function mount({ root }) {
  setTopbar({ title: t('an.title'), back: '#/more' });
  let charts = [];

  const draw = () => {
    charts.forEach((c) => c.destroy());
    charts = [];
    const lang = getLang();
    let { from, to } = periodRange(ui.period, ui.custom);
    const recs = sortAsc(filterRange(state.dailyRecords, from, to));
    if (!from && recs.length) { from = recs[0].date; to = recs[recs.length - 1].date; }
    if (to && to > today()) to = today();
    const sum = summarize(recs);
    const pw = from && to ? previousWindow(from, to) : null;
    const prev = pw ? summarize(filterRange(state.dailyRecords, pw.from, pw.to)) : null;
    const hasPrev = prev && prev.days > 0 && sum.days > 0;
    const groups = ui.gran === 'day' ? null : groupBy(recs, ui.gran);
    const slope = trendSlope(groups ? groups.map((g) => ({ cashSalesResult: g.sales })) : recs);
    const wd = weekdayProfile(recs, weekday);
    const topExp = expensesByTitle(recs).slice(0, 8);
    const visibleApps = state.bankApps.filter((a) => !a.hidden);
    const bt = bankTotals(state.bankAppEntries, visibleApps, from, to);
    const bm = bankByMonth(state.bankAppEntries, visibleApps, from, to);
    const g = grandTotal(recs, state.bankAppEntries, from, to, duplicateBankIds(state.bankAppEntries));
    // cash vs bank per point of the chosen granularity
    const keyOf = (d) => (ui.gran === 'week' ? startOfWeek(d) : ui.gran === 'month' ? d.slice(0, 7) : ui.gran === 'year' ? d.slice(0, 4) : d);
    const distMap = new Map();
    for (const r of recs) { const k = keyOf(r.date); const x = distMap.get(k) || { cash: 0, bank: 0 }; x.cash += r.cashSalesResult; distMap.set(k, x); }
    for (const [d, v] of g.detail.byDate) { const k = keyOf(d); const x = distMap.get(k) || { cash: 0, bank: 0 }; x.bank += v; distMap.set(k, x); }
    const dist = [...distMap.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([key, v]) => ({ key, cash: Math.round(v.cash * 100) / 100, bank: Math.round(v.bank * 100) / 100 }));
    const trendText = slope === null ? t('an.trendNA') : Math.abs(slope) < Math.max(1, sum.avg * 0.002) ? t('an.trendFlat') : t(slope > 0 ? 'an.trendUp' : 'an.trendDown', { v: formatAmount(Math.round(Math.abs(slope))) });

    const gLabel = (g) => {
      if (ui.gran === 'week') return `${t('rep.weekOf')} ${fmtDate(g.key, { year: false })}`;
      if (ui.gran === 'month') return fmtMonth(g.key);
      return g.key;
    };

    render(root, html`<div class="stack">
      <div class="stack-sm">
        ${segmented([['day', t('g.day')], ['week', t('g.week')], ['month', t('g.month')], ['year', t('g.year')]], ui.gran, 'data-gran')}
        ${segmented([['month', t('period.month')], ['3m', t('period.3m')], ['year', t('period.year')], ['all', t('period.all')], ['custom', t('period.custom')]], ui.period)}
        ${ui.period === 'custom' ? html`<div class="form-grid form-grid--2">
          <label class="field"><span class="field__label">${t('period.from')}</span><input class="input" type="date" data-from value="${ui.custom.from || from || ''}" /></label>
          <label class="field"><span class="field__label">${t('period.to')}</span><input class="input" type="date" data-to value="${ui.custom.to || to || ''}" /></label></div>` : ''}
        ${from ? html`<p class="muted" style="font-size:var(--fs-12)">${fmtDate(from)} — ${fmtDate(to)}${hasPrev ? ` · ${t('c.vs')} ${fmtDate(pw.from, { year: false })} — ${fmtDate(pw.to, { year: false })}` : ''}</p>` : ''}
      </div>

      ${!recs.length ? emptyState({ icon: 'chart', title: t('an.empty') }) : html`
      <div class="kv kv--4">
        <div class="kv__cell"><span class="kv__label">${t('an.sales')}</span><span class="kv__value">${money(sum.sales, { cur: false })}</span>${hasPrev ? delta(sum.sales, prev.sales) : ''}</div>
        <div class="kv__cell"><span class="kv__label">${t('an.expenses')}</span><span class="kv__value">${money(sum.expenses, { cur: false })}</span>${hasPrev ? delta(sum.expenses, prev.expenses, { inverse: true }) : ''}</div>
        <div class="kv__cell"><span class="kv__label">${t('an.avg')}</span><span class="kv__value">${money(sum.avg, { cur: false })}</span>${hasPrev ? delta(sum.avg, prev.avg) : ''}</div>
        <div class="kv__cell"><span class="kv__label">${t('an.days')}</span><span class="kv__value num">${sum.days}</span><span class="muted" style="font-size:var(--fs-12)">${t('an.median')} ${formatAmount(sum.median)}</span></div>
      </div>
      ${!hasPrev && pw ? html`<p class="muted" style="font-size:var(--fs-12);margin-top:-12px">${t('an.noPrev')}</p>` : ''}

      <section class="section" aria-labelledby="h-an-gt">
        <div class="section__head"><h2 class="section__title" id="h-an-gt">${t('gt.title')}</h2><span class="section__note">${t('gt.dist')}</span></div>
        <div class="grid-2">
          ${grandPanel(g)}
          ${dist.length >= 2 ? html`<div class="panel panel--pad"><div id="an-dist"></div>
            <div class="chart__legend"><span><i style="background:var(--chart-cash)"></i>${t('gt.cash')}</span><span><i style="background:var(--chart-bank)"></i>${t('gt.bank')}</span></div></div>`
            : html`<div class="panel panel--pad"><p class="muted" style="font-size:var(--fs-13)">${t('rep.lowData')}</p></div>`}
        </div>
      </section>

      <section class="section">
        <div class="section__head"><h2 class="section__title">${t('an.sales')} · ${t('g.' + ui.gran)}</h2>
          <button type="button" class="link" data-table style="background:none;border:0;padding:0">${ui.table ? t('an.chart') : t('an.table')}</button></div>
        <div class="panel panel--pad">
          ${ui.table ? html`<div class="table-wrap" style="border:0"><table class="table">
            <thead><tr><th>${t('rep.period')}</th><th class="n">${t('an.sales')}</th><th class="n">${t('an.expenses')}</th><th class="n">${t('c.days')}</th></tr></thead>
            <tbody>${(groups || recs.map((r) => ({ key: r.date, sales: r.cashSalesResult, expenses: r.totalExpenses, days: 1 }))).slice().reverse().map((g) => html`<tr><td>${ui.gran === 'day' ? fmtDate(g.key, { weekday: true, year: false }) : gLabel(g)}</td><td class="n">${formatAmount(g.sales)}</td><td class="n">${formatAmount(g.expenses)}</td><td class="n">${g.days}</td></tr>`)}</tbody>
          </table></div>` : html`<div id="an-main"></div>
            <div class="chart__legend"><span><i></i>${t('an.sales')}</span>${ui.gran === 'day' && recs.length >= 7 ? html`<span><i class="dash"></i>${t('an.ma')}</span>` : ''}</div>`}
          <p class="notice notice--info" style="margin-top:var(--s-4)">${icon(slope === null ? 'info' : slope > 0 ? 'up' : slope < 0 ? 'down' : 'flat')}<span>${t('an.trend')}: ${trendText}${ui.gran !== 'day' && slope !== null ? ' · ' + t('g.' + ui.gran) : ''}</span></p>
        </div>
      </section>

      <div class="grid-2">
        <section class="section"><h2 class="section__title">${t('an.best')} / ${t('an.worst')}</h2>
          <div class="panel panel--flush"><ul class="list">
            ${[['an.best', sum.best, 'up'], ['an.worst', sum.worst, 'down']].map(([k, r, ic]) => html`<li><button type="button" class="item" data-day="${r.id}">
              <span class="item__lead">${icon(ic)}</span>
              <span class="item__main"><span class="item__title">${t(k)}</span><span class="item__sub">${fmtDate(r.date, { weekday: true })}</span></span>
              <span class="item__end"><span class="item__amount">${money(r.cashSalesResult, { cur: false })}</span></span></button></li>`)}
          </ul></div></section>
        <section class="section"><h2 class="section__title">${t('an.weekday')}</h2>
          <div class="panel panel--pad"><div id="an-wd"></div></div></section>
      </div>

      ${topExp.length ? html`<section class="section"><h2 class="section__title">${t('an.topExpenses')}</h2>
        <div class="panel panel--flush"><ul class="list">${topExp.map((e) => html`<li><div class="item" style="min-height:52px">
          <span class="item__main"><span class="item__title">${e.title}</span>
            <span class="bar-inline" style="width:100%;margin-inline-start:0;max-width:280px"><span style="width:${sum.expenses ? Math.max(2, (e.amount / sum.expenses) * 100) : 0}%"></span></span></span>
          <span class="item__end"><span class="item__amount" style="font-size:var(--fs-14)">${money(e.amount, { cur: false })}</span><span class="item__sub num">${sum.expenses ? Math.round((e.amount / sum.expenses) * 100) : 0}%</span></span>
        </div></li>`)}</ul></div></section>` : ''}
      `}

      <section class="section" aria-labelledby="h-an-banks">
        <div class="section__head"><h2 class="section__title" id="h-an-banks">${t('an.banks')}</h2><span class="section__note">${t('an.banksNote')}</span></div>
        ${bt.count ? html`<div class="panel panel--pad stack-sm">
          <div class="row row--between"><span class="muted" style="font-size:var(--fs-13)">${t('banks.net')}</span><b style="font-size:var(--fs-22)">${money(bt.net)}</b></div>
          ${bm.length > 1 ? html`<div id="an-banks"></div>` : ''}
          <ul class="list">${bt.rows.map((r) => html`<li><a class="item" href="#/banks/${encodeURIComponent(r.app.id)}" style="padding-inline:0;min-height:52px">
            <span class="dot" style="background:${r.app.color}"></span>
            <span class="item__main"><span class="item__title">${appName(r.app)}</span><span class="sharebar" style="height:6px;max-width:280px"><span style="width:${(r.share * 100).toFixed(1)}%;background:${r.app.color}"></span></span></span>
            <span class="item__end"><span class="item__amount" style="font-size:var(--fs-14)">${money(r.net, { cur: false })}</span><span class="item__sub num">${Math.round(r.share * 100)}% · ${r.count}</span></span></a></li>`)}</ul>
        </div>` : html`<div class="panel">${emptyState({ icon: 'bank', title: t('banks.none') })}</div>`}
      </section>
    </div>`);

    // ---- charts
    const cur = globalThis.__currency;
    const main = root.querySelector('#an-main');
    if (main) {
      if (ui.gran === 'day') {
        const ma = movingAverage(recs, 7);
        charts.push(mountChart(main, {
          type: recs.length > 45 ? 'line' : 'bar',
          height: 220,
          data: recs.map((r, i) => ({ label: r.date, value: r.cashSalesResult, value2: recs.length >= 7 ? ma[i] : null, r })),
          xLabel: (d) => `${+d.label.slice(8, 10)}/${+d.label.slice(5, 7)}`,
          tooltip: (d) => `${fmtDate(d.label, { weekday: true }, lang)}<b>${formatAmount(d.value)} ${cur}</b>${d.value2 ? `${t('an.ma')}: ${formatAmount(d.value2)}` : ''}<br>${t('f.expenses')}: ${formatAmount(d.r.totalExpenses)}`,
          ariaLabel: t('an.sales'),
        }));
      } else {
        charts.push(mountChart(main, {
          type: 'bar', height: 220,
          data: groups.map((g) => ({ label: g.key, value: g.sales, g })),
          xLabel: (d) => (ui.gran === 'month' ? fmtMonth(d.label, lang, true).split(' ')[0] : ui.gran === 'week' ? String(parseISO(d.label).getUTCDate()) : d.label),
          tooltip: (d) => `${gLabel(d.g)}<b>${formatAmount(d.value)} ${cur}</b>${t('f.expenses')}: ${formatAmount(d.g.expenses)}<br>${t('ledger.avg')}: ${formatAmount(d.g.avg)} · ${d.g.days} ${t('c.days')}`,
          ariaLabel: t('an.sales'),
        }));
      }
    }
    const distEl = root.querySelector('#an-dist');
    if (distEl) {
      charts.push(mountChart(distEl, {
        type: 'bar', height: 190, stack: ['var(--chart-cash)', 'var(--chart-bank)'],
        data: dist.map((d) => ({ label: d.key, value: d.cash + d.bank, parts: [d.cash, d.bank], d })),
        xLabel: (d) => (ui.gran === 'month' ? fmtMonth(d.label, lang, true).split(' ')[0] : ui.gran === 'year' ? d.label : `${+d.label.slice(8, 10)}/${+d.label.slice(5, 7)}`),
        tooltip: (d) => `${ui.gran === 'day' ? fmtDate(d.label, { weekday: true }, lang) : ui.gran === 'month' ? fmtMonth(d.label) : ui.gran === 'week' ? `${t('rep.weekOf')} ${fmtDate(d.label, { year: false })}` : d.label}<b>${formatAmount(d.value)} ${cur}</b>${t('gt.cash')}: ${formatAmount(d.d.cash)}<br>${t('gt.bank')}: ${formatAmount(d.d.bank)}`,
        ariaLabel: t('gt.dist'),
      }));
    }
    const wdEl = root.querySelector('#an-wd');
    if (wdEl) {
      // order Monday → Sunday for readability
      const order = [1, 2, 3, 4, 5, 6, 0];
      const best = Math.max(...wd.map((w) => w.avg || 0));
      charts.push(mountChart(wdEl, {
        type: 'bar', height: 170,
        data: order.map((i) => ({ label: weekdayName(i, lang, true), value: wd[i].avg ?? 0, count: wd[i].count, highlight: wd[i].avg === best && best > 0, i })),
        xLabel: (d) => d.label,
        tooltip: (d) => `${weekdayName(d.i, lang)}<b>${formatAmount(d.value)} ${cur}</b>${d.count} ${t('c.days')}`,
        ariaLabel: t('an.weekday'),
      }));
    }
    const bEl = root.querySelector('#an-banks');
    if (bEl) {
      charts.push(mountChart(bEl, {
        type: 'bar', height: 150,
        data: bm.map((m) => ({ label: m.key, value: Object.values(m.values).reduce((a, b) => a + b, 0), m })),
        xLabel: (d) => fmtMonth(d.label, lang, true).split(' ')[0],
        colors: () => 'var(--chart-2)',
        tooltip: (d) => `${fmtMonth(d.label)}<b>${formatAmount(d.value)} ${cur}</b>` + visibleApps.filter((a) => d.m.values[a.id]).map((a) => `${esc(appName(a))}: ${formatAmount(d.m.values[a.id])}`).join('<br>'),
        ariaLabel: t('an.banks'),
      }));
    }
  };

  draw();
  const offs = [
    on(root, 'click', '[data-gran]', (e, el) => {
      ui.gran = el.dataset.gran;
      if (ui.gran === 'year' && ['month', '3m'].includes(ui.period)) ui.period = 'all';
      if (ui.gran === 'month' && ui.period === 'month') ui.period = 'year';
      draw();
    }),
    on(root, 'click', '[data-period]', (e, el) => { ui.period = el.dataset.period; draw(); }),
    on(root, 'click', '[data-table]', () => { ui.table = !ui.table; draw(); }),
    on(root, 'click', '[data-day]', (e, el) => openDayDetail(el.dataset.day)),
    on(root, 'change', '[data-from],[data-to]', (e, el) => { ui.custom[el.hasAttribute('data-from') ? 'from' : 'to'] = el.value; draw(); }),
  ];
  return () => { offs.forEach((f) => f()); charts.forEach((c) => c.destroy()); };
}
