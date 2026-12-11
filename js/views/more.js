// "More" hub for mobile: secondary destinations, each with a one-line live summary.

import { state } from '../data/store.js';
import { t, fmtMonth, fmtDateTime } from '../i18n.js';
import { html, render } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { formatAmount, sum } from '../core/money.js';
import { filterRange, summarize, sortDesc } from '../core/accounting.js';
import { partnerStatement } from '../core/ledgers.js';
import { startOfMonth, endOfMonth } from '../core/dates.js';
import { setTopbar } from '../app.js';
import { today } from './shared.js';

export function mount({ root }) {
  setTopbar({ title: t('nav.more') });
  // Summarise the current month, or the latest month that has records.
  const latest = sortDesc(state.dailyRecords)[0];
  const d = latest && latest.date.slice(0, 7) !== today().slice(0, 7) ? latest.date : today();
  const month = summarize(filterRange(state.dailyRecords, startOfMonth(d), endOfMonth(d)));
  const partnersTotal = sum(state.partners.map((p) => partnerStatement(p, state.partnerTransactions).balance));
  const tiles = [
    ['analytics', 'chart', `${fmtMonth(d.slice(0, 7))} · ${t('an.sales')} ${formatAmount(month.sales)}`],
    ['reports', 'report', `${t('rep.daily')} · ${t('rep.monthly')} · PDF`],
    ['staff', 'users', `${state.employees.filter((e) => e.active !== false).length} · ${t('staff.totalPayroll')} ${formatAmount(sum(state.employees.filter((e) => e.active !== false).map((e) => e.monthlySalary)))}`],
    ['partners', 'partners', `${state.partners.length} · ${t('partners.balance')} ${formatAmount(partnersTotal)}`],
    ['settings', 'settings', state.meta.lastBackup ? t('set.lastBackup', { date: fmtDateTime(state.meta.lastBackup) }) : t('set.neverBackup')],
  ];
  render(root, html`<div class="more-grid">
    ${tiles.map(([n, ic, sub]) => html`<a class="tile" href="#/${n}">
      <span class="tile__ico">${icon(ic)}</span>
      <span class="tile__txt"><b>${t('nav.' + n)}</b><span>${sub}</span></span>
      ${icon('chevron', 'chev')}
    </a>`)}
  </div>`);
}
