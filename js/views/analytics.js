// Analytics (v3.3): every figure follows the chosen indicator — total collections by default, or
// cash sales, app sales, or cash vs apps. Real data only: unrecorded days are not zeros, and no growth
// is shown without a period to compare with.

import { state } from '../data/store.js';
import { t, fmtDate, fmtMonth, getLang, weekdayName } from '../i18n.js';
import { html, render, on, money } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { mountChart } from '../ui/chart.js';
import { formatAmount, toCents } from '../core/money.js';
import { previousWindow, expensesByTitle, trendSlope, filterRange } from '../core/accounting.js';
import { periodFigures, metricValue, stats, appRanking, lastCollectionDates } from '../core/collections.js';
import { addDays, startOfMonth, startOfYear, daysBetween, isISODate, weekday } from '../core/dates.js';
import { setTopbar } from '../app.js';
import { segmented, delta, openDayDetail, emptyState, today, grandPanel } from './shared.js';
import { appRow } from './home.js';

const ui = { metric: 'total', period: '30', custom: {}, sel: null };
const METRIC_KEYS = { total: 'm.total', cash: 'm.cash', bank: 'm.bank', compare: 'm.compare' };

function range() {
  const d = today();
  switch (ui.period) {
    case '7': return { from: addDays(d, -6), to: d };
    case '14': return { from: addDays(d, -13), to: d };
    case '30': return { from: addDays(d, -29), to: d };
    case 'month': return { from: startOfMonth(d), to: d };
    case 'year': return { from: startOfYear(d), to: d };
    default: {
      const from = isISODate(ui.custom.from) ? ui.custom.from : addDays(d, -29);
      const to = isISODate(ui.custom.to) ? ui.custom.to : d;
      return from <= to ? { from, to } : { from: to, to: from };
    }
  }
}

export function mount({ root }) {
  setTopbar({ title: t('an.title'), back: '#/more' });
  let charts = [];

  const draw = () => {
    charts.forEach((c) => c.destroy());
    charts = [];
    const lang = getLang();
    const cur = globalThis.__currency;
    const { from, to } = range();
    const P = periodFigures(state.dailyRecords, state.bankAppEntries, from, to);
    const pw = previousWindow(from, to);
    const PP = periodFigures(state.dailyRecords, state.bankAppEntries, pw.from, pw.to);
    const m = ui.metric === 'compare' ? 'total' : ui.metric;
    const vals = P.days.map((d) => metricValue(d, m));
    const S = stats(vals);
    const SP = stats(PP.days.map((d) => metricValue(d, m)));
    const comparable = S.n > 0 && SP.n > 0;
    const pts = P.days.filter((d) => metricValue(d, m) !== null);
    const slope = trendSlope(pts.map((d) => ({ cashSalesResult: metricValue(d, m) })));
    const trendText = slope === null ? t('an.trendNA') : Math.abs(slope) < Math.max(1, (S.avg || 0) * 0.002) ? t('an.trendFlat') : t(slope > 0 ? 'an.trendUp' : 'an.trendDown', { v: formatAmount(Math.round(Math.abs(slope))) });
    const monthly = daysBetween(from, to) > 62;
    const best = pts.reduce((b, d) => (!b || metricValue(d, m) > metricValue(b, m) ? d : b), null);
    const worst = pts.reduce((b, d) => (!b || metricValue(d, m) < metricValue(b, m) ? d : b), null);
    // weekday profile of the chosen indicator (recorded days only)
    const wd = Array.from({ length: 7 }, () => []);
    for (const d of pts) wd[weekday(d.date)].push(metricValue(d, m));
    const recs = filterRange(state.dailyRecords, from, to);
    const topExp = expensesByTitle(recs).slice(0, 6);
    const ranked = appRanking(state.bankApps.filter((a) => !a.hidden), P.byApp).filter((r) => r.recorded);
    const lastDates = lastCollectionDates(state.bankAppEntries);
    const sel = ui.sel && P.days.find((d) => d.date === ui.sel);
    const mLabel = t(METRIC_KEYS[ui.metric]);

    render(root, html`<div class="stack-md">
      <div class="stack-sm">
        <div class="seg seg--metric" role="group" aria-label="${t('an.metric')}">${Object.keys(METRIC_KEYS).map((k) => html`<button type="button" data-metric="${k}" aria-pressed="${String(k === ui.metric)}">${t(METRIC_KEYS[k] + 'S')}</button>`)}</div>
        ${segmented([['7', t('p.7')], ['14', t('p.14')], ['30', t('p.30')], ['month', t('period.month')], ['year', t('period.year')], ['custom', t('period.custom')]], ui.period)}
        ${ui.period === 'custom' ? html`<div class="form-grid form-grid--2">
          <label class="field"><span class="field__label">${t('period.from')}</span><input class="input" type="date" data-from value="${from}" max="${today()}" /></label>
          <label class="field"><span class="field__label">${t('period.to')}</span><input class="input" type="date" data-to value="${to}" max="${today()}" /></label></div>` : ''}
        <p class="muted" style="font-size:var(--fs-12)">${fmtDate(from)} — ${fmtDate(to)}${comparable ? ` · ${t('c.vs')} ${fmtDate(pw.from, { year: false })} — ${fmtDate(pw.to, { year: false })}` : ''}</p>
      </div>

      ${!P.daysRecorded ? emptyState({ icon: 'chart', title: t('an.empty') }) : html`
      <div class="kv kv--4">
        <div class="kv__cell"><span class="kv__label">${mLabel}</span><span class="kv__value">${money(ui.metric === 'compare' ? P.total : S.sum, { cur: false })}</span>${comparable ? delta(S.sum, SP.sum) : ''}</div>
        <div class="kv__cell"><span class="kv__label">${t('an.avgOf')}</span><span class="kv__value">${S.avg !== null ? money(Math.round(S.avg), { cur: false }) : '—'}</span>${comparable ? delta(S.avg, SP.avg) : ''}</div>
        <div class="kv__cell"><span class="kv__label">${t('an.days')}</span><span class="kv__value num">${S.n}</span>${m === 'bank' && S.n < P.daysRecorded ? html`<span class="muted" style="font-size:var(--fs-12)">${t('an.bankDaysNote', { n: P.daysRecorded - S.n })}</span>` : ''}</div>
        <div class="kv__cell"><span class="kv__label">${t('an.median')}</span><span class="kv__value">${S.median !== null ? money(Math.round(S.median), { cur: false }) : '—'}</span></div>
      </div>
      ${!comparable ? html`<p class="muted" style="font-size:var(--fs-12);margin-top:-8px">${t('an.noPrev')}</p>` : ''}

      <section class="section">
        <div class="section__head"><h2 class="section__title">${mLabel}${monthly ? ' · ' + t('g.month') : ''}</h2><span class="section__note">${t('an.tapHint')}</span></div>
        <div class="panel panel--pad">
          <div id="an-main"></div>
          <div class="chart__legend">${ui.metric === 'compare'
            ? html`<span><i style="background:var(--chart-cash)"></i>${t('gt.cash')}</span><span><i style="background:var(--chart-bank)"></i>${t('gt.bankS')}</span>`
            : html`<span><i></i>${mLabel}</span>`}</div>
          <div id="an-day">${sel ? dayCard(sel) : ''}</div>
          <p class="notice notice--info" style="margin-top:var(--s-3)">${icon(slope === null ? 'info' : slope > 0 ? 'up' : slope < 0 ? 'down' : 'flat')}<span>${t('an.trend')} (${mLabel}): ${trendText}</span></p>
        </div>
      </section>

      <section class="section">
        <div class="section__head"><h2 class="section__title">${t('gt.title')}</h2><span class="section__note">${t('gt.dist')}</span></div>
        ${grandPanel(P)}
      </section>

      <div class="grid-2">
        <section class="section"><h2 class="section__title">${t('an.best')} / ${t('an.worst')} · ${mLabel}</h2>
          <div class="panel panel--flush"><ul class="list">
            ${[['an.best', best, 'up'], ['an.worst', worst, 'down']].filter((x) => x[1]).map(([k, d, ic]) => html`<li><button type="button" class="item item--tight" data-day="${d.id}">
              <span class="item__lead">${icon(ic)}</span>
              <span class="item__main"><span class="item__title">${t(k)}</span><span class="item__sub">${fmtDate(d.date, { weekday: true })}</span></span>
              <span class="item__end"><span class="item__amount amt-sm">${money(metricValue(d, m), { cur: false })}</span></span></button></li>`)}
          </ul></div></section>
        <section class="section"><h2 class="section__title">${t('an.weekday')}</h2>
          <div class="panel panel--pad"><div id="an-wd"></div></div></section>
      </div>

      <section class="section"><div class="section__head"><h2 class="section__title">${t('an.banks')}</h2><span class="section__note num">${formatAmount(P.bank)}</span></div>
        ${ranked.length ? html`<div class="panel panel--flush"><ul class="list">${ranked.map((r) => appRow(r, lastDates.get(r.app.id), { href: `#/banks/${encodeURIComponent(r.app.id)}` }))}</ul></div>`
          : html`<div class="panel">${emptyState({ icon: 'wallet', title: t('banks.none') })}</div>`}
      </section>

      ${topExp.length ? html`<section class="section"><h2 class="section__title">${t('an.topExpenses')}</h2>
        <div class="panel panel--flush"><ul class="list">${topExp.map((e) => html`<li><div class="item item--tight">
          <span class="item__main"><span class="item__title">${e.title}</span>
            <span class="approw__bar"><span style="width:${P.expenses ? Math.max(2, (e.amount / P.expenses) * 100) : 0}%;background:var(--chart-exp, #B86E22)"></span></span></span>
          <span class="item__end"><span class="item__amount amt-sm">${money(e.amount, { cur: false })}</span><span class="item__sub num">${P.expenses ? Math.round((e.amount / P.expenses) * 100) : 0}%</span></span>
        </div></li>`)}</ul></div></section>` : ''}
      `}
    </div>`);

    // ---- main chart: one point per recorded day (or per month on long ranges); no invented zeros
    const main = root.querySelector('#an-main');
    if (main) {
      let data;
      if (monthly) {
        const map = new Map();
        for (const d of P.days) {
          const k = d.date.slice(0, 7);
          const x = map.get(k) || { cash: 0, bank: 0, total: 0, n: 0, bn: 0 };
          x.cash += toCents(d.cash); x.total += toCents(d.total); x.n++;
          if (d.bankRecorded) { x.bank += toCents(d.bank); x.bn++; }
          map.set(k, x);
        }
        data = [...map].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, x]) => {
          const v = { total: x.total / 100, cash: x.cash / 100, bank: x.bn ? x.bank / 100 : null };
          return { label: k, value: ui.metric === 'compare' ? v.total : v[m], parts: [v.cash, v.bank || 0], v, n: x.n };
        }).filter((d) => d.value !== null);
      } else {
        data = (ui.metric === 'compare' ? P.days : pts).map((d) => ({ label: d.date, value: ui.metric === 'compare' ? d.total : metricValue(d, m), parts: [d.cash, d.bankRecorded ? d.bank : 0], day: d }));
      }
      const tip = (d) => {
        const head = monthly ? fmtMonth(d.label) : fmtDate(d.label, { weekday: true }, lang);
        if (monthly) return `${head}<b>${formatAmount(d.value)} ${cur}</b>${t('gt.cash')}: ${formatAmount(d.v.cash)}<br>${t('gt.bankS')}: ${d.v.bank !== null ? formatAmount(d.v.bank) : '—'}<br>${d.n} ${t('c.days')}`;
        const x = d.day;
        return `${head}<b>${formatAmount(d.value)} ${cur}</b>${t('gt.title')}: ${formatAmount(x.total)}<br>${t('gt.cash')}: ${formatAmount(x.cash)} · ${t('gt.bankS')}: ${x.bankRecorded ? formatAmount(x.bank) : '—'}`;
      };
      charts.push(mountChart(main, {
        type: ui.metric === 'compare' || monthly || data.length <= 31 ? 'bar' : 'line',
        stack: ui.metric === 'compare' ? ['var(--chart-cash)', 'var(--chart-bank)'] : undefined,
        colors: ui.metric === 'bank' ? () => 'var(--chart-bank)' : ui.metric === 'cash' ? () => 'var(--chart-cash)' : undefined,
        height: 220,
        data,
        xLabel: (d) => (monthly ? fmtMonth(d.label, lang, true).split(' ')[0] : `${+d.label.slice(8, 10)}/${+d.label.slice(5, 7)}`),
        tooltip: tip,
        ariaLabel: mLabel,
        onSelect: monthly ? null : (d) => {
          if (ui.sel === d.label) return;
          ui.sel = d.label;
          const box = root.querySelector('#an-day');
          if (box) render(box, dayCard(d.day || P.days.find((x) => x.date === d.label)));
        },
      }));
      if (sel && !monthly) {
        const i = data.findIndex((x) => x.label === sel.date);
        if (i > -1) charts[0].show(i, false);
      }
    }
    const wdEl = root.querySelector('#an-wd');
    if (wdEl) {
      const order = [1, 2, 3, 4, 5, 6, 0];
      const avgs = order.map((i) => stats(wd[i]));
      const top = Math.max(...avgs.map((s) => s.avg || 0));
      charts.push(mountChart(wdEl, {
        type: 'bar', height: 170,
        data: order.map((i, j) => ({ label: weekdayName(i, lang, true), value: avgs[j].avg ?? 0, count: avgs[j].n, highlight: avgs[j].avg === top && top > 0, i })),
        xLabel: (d) => d.label,
        tooltip: (d) => `${weekdayName(d.i, lang)}<b>${d.count ? formatAmount(d.value) + ' ' + cur : '—'}</b>${d.count} ${t('c.days')}`,
        ariaLabel: t('an.weekday'),
      }));
    }
  };

  draw();
  const offs = [
    on(root, 'click', '[data-metric]', (e, el) => { ui.metric = el.dataset.metric; draw(); }),
    on(root, 'click', '[data-period]', (e, el) => { ui.period = el.dataset.period; ui.sel = null; draw(); }),
    on(root, 'click', '[data-day]', (e, el) => openDayDetail(el.dataset.day)),
    on(root, 'change', '[data-from],[data-to]', (e, el) => { if (isISODate(el.value)) { ui.custom[el.hasAttribute('data-from') ? 'from' : 'to'] = el.value; ui.sel = null; draw(); } }),
  ];
  return () => { offs.forEach((f) => f()); charts.forEach((c) => c.destroy()); };
}


/** Details of the day chosen on the chart. */
function dayCard(sel) {
  if (!sel) return '';
  return html`<div class="daycard">
    <div class="daycard__head"><b>${fmtDate(sel.date, { weekday: true })}</b><button type="button" class="link link-btn" data-day="${sel.id}">${t('c.details')}${icon('chevron', 'chev')}</button></div>
    <div class="daycard__grid">
      <div><span>${t('gt.title')}</span><b class="num">${formatAmount(sel.total)}</b></div>
      <div><span>${t('gt.cash')}</span><b class="num t-cash">${formatAmount(sel.cash)}</b></div>
      <div><span>${t('gt.bankS')}</span><b class="num t-bank">${sel.bankRecorded ? formatAmount(sel.bank) : '—'}</b></div>
      <div><span>${t('f.expenses')}</span><b class="num t-exp">${formatAmount(sel.expenses)}</b></div>
    </div></div>`;
}
