// Ledger: period filter, monthly grouping (collapsed by default), day details, export.

import { state, exportData } from '../data/store.js';
import { t, fmtDate, fmtMonth } from '../i18n.js';
import { html, render, on, money, download, raw } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { openSheet, toast } from '../ui/overlay.js';
import { formatAmount } from '../core/money.js';
import { filterRange, groupBy, auditRecords, previousWindow, previousRecord } from '../core/accounting.js';
import { buildBackup } from '../core/backup.js';
import { isISODate } from '../core/dates.js';
import { setTopbar, go } from '../app.js';
import { periodRange, segmented, recordRow, openDayDetail, recordsCSV, emptyState, delta, today, periodFor } from './shared.js';
import { periodFigures } from '../core/collections.js';

const ui = { period: 'month', custom: {}, open: new Set(), showIssues: false, chosen: false };

export function mount({ root, query }) {
  let focusDate = null;
  if (query.period && ['month', 'lastMonth', '3m', 'year', 'all', 'custom'].includes(query.period)) { ui.period = query.period; ui.chosen = true; }
  else if (isISODate(query.date)) {
    // Arriving from an edit: show the period and month that contain that day.
    focusDate = query.date;
    ui.period = periodFor(focusDate);
    ui.open = new Set([focusDate.slice(0, 7)]);
  } else if (!ui.chosen) {
    // First visit: open on the latest period that actually has records.
    const latest = state.dailyRecords.reduce((m, r) => (r.date > m ? r.date : m), '');
    if (latest) ui.period = periodFor(latest);
  }
  if (isISODate(query.from)) ui.custom.from = query.from;
  if (isISODate(query.to)) ui.custom.to = query.to;

  setTopbar({
    title: t('ledger.title'),
    actions: html`<button type="button" class="icon-btn" data-export aria-label="${t('ledger.export')}">${icon('download')}</button>`,
  });

  const draw = () => {
    const { from, to } = periodRange(ui.period, ui.custom);
    const recs = filterRange(state.dailyRecords, from, to);
    const P = periodFigures(state.dailyRecords, state.bankAppEntries, from, to);
    const months = groupBy(recs, 'month').reverse();
    const prevWin = from && to ? previousWindow(from, to) : null;
    const PP = prevWin ? periodFigures(state.dailyRecords, state.bankAppEntries, prevWin.from, prevWin.to) : null;
    const cmp = PP && PP.daysRecorded && P.daysRecorded;
    const issues = auditRecords(recs).filter((i) => i.type === 'chain' && recs.some((r) => r.date === i.prevDate));
    if (!ui.open.size && months[0]) ui.open.add(months[0].key);
    const monthFig = (key) => periodFigures(state.dailyRecords, state.bankAppEntries, key + '-01', key + '-31');

    render(root, html`<div class="stack">
      <div class="toolbar">
        ${segmented([
          ['month', t('period.month')], ['lastMonth', t('period.lastMonth')], ['3m', t('period.3m')],
          ['year', t('period.year')], ['all', t('period.all')], ['custom', t('period.custom')],
        ], ui.period)}
        <label class="btn btn--ghost datejump">${icon('calendar')}<span>${t('ledger.search')}</span>
          <input type="date" data-jump max="${today()}" aria-label="${t('ledger.search')}" /></label>
      </div>
      ${ui.period === 'custom' ? html`<div class="form-grid form-grid--2">
        <label class="field"><span class="field__label">${t('period.from')}</span><input class="input" type="date" data-from value="${from || ''}" /></label>
        <label class="field"><span class="field__label">${t('period.to')}</span><input class="input" type="date" data-to value="${to || ''}" /></label>
      </div>` : ''}

      <div class="panel panel--pad ltot">
        <div class="ltot__main"><span>${t('gt.title')}</span><b class="num">${money(P.total)}</b>${cmp ? delta(P.total, PP.total) : ''}</div>
        <div class="ltot__grid">
          <div><span><i class="bg-cash"></i>${t('gt.cash')}</span><b class="num t-cash">${formatAmount(P.cash)}</b></div>
          <div><span><i class="bg-bank"></i>${t('gt.bankS')}</span><b class="num t-bank">${formatAmount(P.bank)}</b></div>
          <div><span><i class="bg-exp"></i>${t('f.expenses')}</span><b class="num t-exp">${formatAmount(P.expenses)}</b></div>
          <div><span>${t('ledger.avgTotal')}</span><b class="num">${P.avgTotal !== null ? formatAmount(Math.round(P.avgTotal)) : '—'}</b></div>
        </div>
        <div class="ltot__foot"><span>${t('an.days')}: <b class="num">${P.daysRecorded}</b></span>${P.incomplete.length ? html`<span class="warn-t">${icon('alert')}${t('ledger.incomplete', { n: P.incomplete.length })}</span>` : ''}${P.review.length ? html`<a class="warn-t" href="#/banks?review=1">${icon('alert')}${t('rv.badge', { n: P.review.length })}</a>` : ''}</div>
      </div>

      ${issues.length ? html`<div class="notice notice--warn">${icon('alert')}<div class="grow"><b>${t('ledger.issues')}</b> · ${t('set.integrityIssues', { n: issues.length })}
        <button type="button" class="btn btn--quiet btn--sm" data-issues style="margin-inline-start:4px">${ui.showIssues ? t('c.less') : t('c.details')}</button>
        ${ui.showIssues ? html`<ul style="margin:8px 0 0;padding-inline-start:18px">${issues.map((i) => html`<li><a href="#" data-day-date="${i.date}">${fmtDate(i.date)}</a>: ${t('f.previous')} ${formatAmount(i.found)} ≠ ${formatAmount(i.expected)} (${fmtDate(i.prevDate, { year: false })})</li>`)}</ul>` : ''}
      </div></div>` : ''}

      ${months.length ? html`<div>${months.map((m) => {
        const open = ui.open.has(m.key);
        const F = monthFig(m.key);
        return html`<section class="month">
          <button type="button" class="month__head" data-month="${m.key}" aria-expanded="${String(open)}">
            <span><span class="month__name">${fmtMonth(m.key)}</span><br /><span class="month__meta">${t('ledger.days', { n: F.daysRecorded })} · ${t('ledger.avg')} ${F.avgTotal !== null ? formatAmount(Math.round(F.avgTotal)) : '—'}</span></span>
            <span class="month__sum"><b>${money(F.total, { cur: false })}</b><span class="month__meta">${t('gt.title')}</span></span>
            ${icon('chevronDown', 'icon month__toggle')}
          </button>
          ${open ? html`<div class="month__body">
            <div class="month__stats">
              <span><span>${t('gt.cash')}</span><b class="num t-cash">${formatAmount(F.cash)}</b></span>
              <span><span>${t('gt.bankS')}</span><b class="num t-bank">${formatAmount(F.bank)}</b></span>
              <span><span>${t('f.expenses')}</span><b class="num t-exp">${formatAmount(F.expenses)}</b></span>
              ${F.best ? html`<span><span>${t('an.best')} · ${fmtDate(F.best.date, { year: false })}</span><b class="num">${formatAmount(F.best.total)}</b></span>` : ''}
            </div>
            <ul class="list">${m.records.map((r) => recordRow(r, { prev: previousRecord(state.dailyRecords, r.date) }))}</ul>
          </div>` : ''}
        </section>`;
      })}</div>` : emptyState({ title: t('ledger.empty'), action: html`<a class="btn btn--primary" href="#/entry">${icon('plus')}${t('home.record')}</a>` })}
    </div>`);
  };

  draw();
  if (focusDate) {
    const r = state.dailyRecords.find((x) => x.date === focusDate);
    const row = r && root.querySelector(`[data-day="${r.id}"]`);
    if (row) {
      row.scrollIntoView({ block: 'center' });
      row.classList.add('is-flash');
      setTimeout(() => row.classList.remove('is-flash'), 1600);
    }
  }
  const offs = [
    on(root, 'click', '[data-period]', (e, el) => { ui.period = el.dataset.period; ui.chosen = true; ui.open.clear(); draw(); }),
    on(root, 'click', '[data-month]', (e, el) => {
      const k = el.dataset.month;
      ui.open.has(k) ? ui.open.delete(k) : ui.open.add(k);
      draw();
      root.querySelector(`[data-month="${k}"]`)?.focus();
    }),
    on(root, 'click', '[data-day]', (e, el) => openDayDetail(el.dataset.day)),
    on(root, 'click', '[data-day-date]', (e, el) => {
      e.preventDefault();
      const r = state.dailyRecords.find((x) => x.date === el.dataset.dayDate);
      if (r) openDayDetail(r.id);
    }),
    on(root, 'click', '[data-issues]', () => { ui.showIssues = !ui.showIssues; draw(); }),
    on(root, 'change', '[data-from],[data-to]', (e, el) => {
      if (!isISODate(el.value)) return;
      ui.custom[el.hasAttribute('data-from') ? 'from' : 'to'] = el.value;
      ui.open.clear();
      draw();
    }),
    on(root, 'click', '[data-jump]', (e, el) => { try { el.showPicker(); } catch {} }),
    on(root, 'change', '[data-jump]', (e, el) => {
      const d = el.value;
      if (!isISODate(d)) return;
      const r = state.dailyRecords.find((x) => x.date === d);
      if (r) openDayDetail(r.id);
      else toast(t('ledger.notFound', { date: fmtDate(d) }), { type: 'error', action: d <= today() ? { label: t('home.record'), fn: () => go('entry?date=' + d) } : null });
      el.value = '';
    }),
  ];
  const exportBtn = document.querySelector('[data-export]');
  const onExport = () => openExport();
  exportBtn?.addEventListener('click', onExport);

  function openExport() {
    const { from, to } = periodRange(ui.period, ui.custom);
    const recs = filterRange(state.dailyRecords, from, to);
    const sheet = openSheet({
      title: t('ledger.export'),
      body: html`<div class="stack-sm">
        <p class="muted" style="font-size:var(--fs-13)">${from ? `${fmtDate(from)} — ${fmtDate(to)}` : t('period.all')} · ${t('ledger.days', { n: recs.length })}</p>
        <div class="panel"><ul class="list">
          <li><button type="button" class="item" data-x="csv"><span class="tile__ico">${icon('file')}</span><span class="item__main"><span class="item__title">${t('ledger.exportCsv')}</span><span class="item__sub">Excel · LibreOffice</span></span></button></li>
          <li><button type="button" class="item" data-x="pdf"><span class="tile__ico">${icon('printer')}</span><span class="item__main"><span class="item__title">${t('ledger.exportPdf')}</span><span class="item__sub">${t('rep.hint')}</span></span></button></li>
          <li><button type="button" class="item" data-x="json"><span class="tile__ico">${icon('download')}</span><span class="item__main"><span class="item__title">${t('ledger.exportJson')}</span><span class="item__sub">${t('set.export')}</span></span></button></li>
        </ul></div></div>`,
    });
    sheet.el.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-x]');
      if (!b) return;
      const kind = b.dataset.x;
      const stamp = today();
      if (kind === 'csv') download(`journal-${from || 'all'}_${to || stamp}.csv`, recordsCSV(recs), 'text/csv;charset=utf-8');
      if (kind === 'json') {
        const backup = await buildBackup(exportData());
        download(`pharmacy-accountant-backup-${stamp}.json`, JSON.stringify(backup, null, 2));
      }
      sheet.close();
      if (kind === 'pdf') go(`reports?type=custom&from=${from || (recs[recs.length - 1]?.date ?? stamp)}&to=${to || stamp}&auto=1`);
    });
  }

  return () => { offs.forEach((f) => f()); exportBtn?.removeEventListener('click', onExport); };
}
