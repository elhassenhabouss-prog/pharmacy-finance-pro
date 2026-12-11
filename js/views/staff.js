// Staff accounts: salaries, advances, dues, settlements, statements.

import { state, saveEmployee, deleteEmployee, saveStaffTx, deleteStaffTx } from '../data/store.js';
import { t, fmtDate, fmtMonth } from '../i18n.js';
import { html, render, on, money, raw, initials } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { openSheet, confirmDialog, toast } from '../ui/overlay.js';
import { formatAmount, parseAmount, sum } from '../core/money.js';
import { staffMonth, staffStatement, staffLedger, balanceSide, STAFF_TX_TYPES } from '../core/ledgers.js';
import { openStatementSheet, statementRange, STATEMENT_PERIODS } from '../report/viewer.js';
import { staffStatementDoc, fileName } from '../report/docs.js';
import { monthKey, isISODate } from '../core/dates.js';
import { setTopbar } from '../app.js';
import { emptyState, today, segmented } from './shared.js';

const ui = { q: '', q2: '', type: 'all', period: 'thisMonth', custom: {}, openMonths: new Set() };
const thisMonth = () => monthKey(today());

export function mount(ctx) {
  return ctx.params[0] ? mountDetail(ctx) : mountList(ctx);
}

function mountList({ root }) {
  setTopbar({ title: t('staff.title'), back: '#/more', actions: html`<button type="button" class="icon-btn" data-add aria-label="${t('staff.add')}">${icon('plus')}</button>` });
  const draw = () => {
    const m = thisMonth();
    const list = state.employees
      .filter((e) => !ui.q || (e.name + ' ' + (e.role || '')).toLowerCase().includes(ui.q.toLowerCase()))
      .sort((a, b) => (a.active === b.active ? a.name.localeCompare(b.name) : a.active ? -1 : 1));
    const payroll = sum(state.employees.filter((e) => e.active !== false).map((e) => e.monthlySalary));
    const rows = list.map((e) => ({ e, month: staffMonth(e, state.staffTransactions, m), st: staffStatement(e, state.staffTransactions, m) }));
    const totalRemaining = sum(rows.filter((r) => r.e.active !== false).map((r) => r.month.remaining));
    render(root, html`<div class="stack">
      <div class="kv kv--2">
        <div class="kv__cell"><span class="kv__label">${t('staff.totalPayroll')}</span><span class="kv__value">${money(payroll, { cur: false })}</span></div>
        <div class="kv__cell"><span class="kv__label">${t('staff.remaining')} · ${fmtMonth(m)}</span><span class="kv__value">${money(totalRemaining, { cur: false })}</span></div>
      </div>
      ${state.employees.length ? html`
        <label class="field"><span class="sr-only">${t('staff.search')}</span>
          <input class="input" type="search" data-q value="${ui.q}" placeholder="${t('staff.search')}" /></label>
        <div class="panel panel--flush"><ul class="list">${rows.length ? rows.map(({ e, month, st }) => html`<li><a class="item item--wrap" href="#/staff/${encodeURIComponent(e.id)}">
          <span class="item__lead">${initials(e.name)}</span>
          <span class="item__main"><span class="item__title">${e.name}</span>
            <span class="item__sub">${e.role || '—'}${e.active === false ? ' · ' + t('staff.inactive') : ''}</span>
            <span class="item__sub">${t('f.salary')}: <span class="num">${formatAmount(e.monthlySalary)}</span></span></span>
          <span class="item__end"><span class="item__amount" style="font-size:var(--fs-14)">${money(month.remaining, { cur: false, cls: month.remaining < 0 ? 'neg' : '' })}</span>
            <span class="item__sub">${month.paid ? `${t('staff.paid')} ${formatAmount(month.paid)}` : t('staff.remaining')}</span></span>
          ${icon('chevron', 'chev')}</a></li>`) : html`<li><p class="muted" style="padding:16px">${t('c.noResults')}</p></li>`}</ul></div>`
      : emptyState({ icon: 'users', title: t('staff.empty'), action: html`<button type="button" class="btn btn--primary" data-add>${icon('plus')}${t('staff.add')}</button>` })}
    </div>`);
  };
  draw();
  const offs = [
    on(root, 'input', '[data-q]', (e, el) => {
      ui.q = el.value;
      const pos = el.selectionStart;
      draw();
      const n = root.querySelector('[data-q]');
      n.focus();
      n.setSelectionRange(pos, pos);
    }),
    on(root, 'click', '[data-add]', () => openEmployeeForm()),
  ];
  const ab = document.querySelector('.topbar [data-add]');
  const oa = () => openEmployeeForm();
  ab?.addEventListener('click', oa);
  return () => { offs.forEach((f) => f()); ab?.removeEventListener('click', oa); };
}

function mountDetail({ root, params }) {
  const emp = state.employees.find((e) => e.id === params[0]);
  if (!emp) {
    setTopbar({ title: t('staff.title'), back: '#/staff' });
    render(root, emptyState({ icon: 'users', title: t('c.notFound') }));
    return;
  }
  setTopbar({
    title: emp.name, sub: emp.role || t('staff.title'), back: '#/staff',
    actions: html`<button type="button" class="icon-btn" data-edit-emp aria-label="${t('staff.edit')}">${icon('edit')}</button>`,
  });
  if (!ui.period) ui.period = 'thisMonth';
  const lastTxMonth = () => state.staffTransactions.filter((x) => x.employeeId === emp.id).reduce((m, x) => ((x.month || x.date.slice(0, 7)) > m ? (x.month || x.date.slice(0, 7)) : m), thisMonth());
  const ledgerFor = () => {
    const { from, to } = statementRange(ui.period, ui.custom);
    // salary accrues only up to the current month (or the latest month with a transaction)
    const cap = lastTxMonth();
    const toM = to && to.slice(0, 7) < cap ? to.slice(0, 7) : cap;
    return staffLedger(emp, state.staffTransactions, from ? from.slice(0, 7) : null, toM);
  };

  const draw = () => {
    const all = staffLedger(emp, state.staffTransactions, null, lastTxMonth());
    const L = ledgerFor();
    const side = balanceSide(all.closing);
    const q = ui.q2.trim().toLowerCase();
    const rows = [...L.rows].reverse().filter((r) => {
      if (ui.type !== 'all' && r.type !== ui.type) return false;
      if (!q) return true;
      const label = r.kind === 'salary' ? t('st.salaryOf', { m: fmtMonth(r.month) }) : t('staff.type.' + r.type);
      return [label, r.note || '', formatAmount(r.amount), String(r.amount), fmtDate(r.date)].join(' ').toLowerCase().includes(q);
    });
    render(root, html`<div class="stack">
      <div class="panel panel--pad acct-head">
        <div class="acct-head__top">
          <div class="stack-sm" style="gap:4px;min-width:0">
            <span class="acct-head__name">${emp.name}</span>
            <span class="acct-head__meta"><span>${emp.role || '—'}</span><span>${t('f.salary')}: <b class="num">${formatAmount(emp.monthlySalary)}</b></span><span>${t('f.startMonth')}: ${fmtMonth(emp.startMonth || thisMonth())}</span>${emp.active === false ? html`<span class="tag">${t('staff.inactive')}</span>` : ''}</span>
          </div>
          <span class="item__lead" aria-hidden="true">${initials(emp.name)}</span>
        </div>
        <div class="stack-sm" style="gap:4px">
          <span class="muted" style="font-size:var(--fs-13)">${t('st.current')}</span>
          <span class="acct-head__balance ${all.closing < 0 ? 'neg' : ''}">${money(Math.abs(all.closing))}</span>
          <span class="acct-side ${side === 'against' ? 'acct-side--against' : side === 'zero' ? 'acct-side--zero' : ''}">${t(side === 'for' ? 'st.empFor' : side === 'against' ? 'st.empAgainst' : 'st.empZero')}</span>
        </div>
      </div>

      <div class="stack-sm stmt">
        <div class="seg seg--wrap" role="group" aria-label="${t('st.period')}">${STATEMENT_PERIODS.map((k) => html`<button type="button" data-sp="${k}" aria-pressed="${String(k === ui.period)}">${t('st.' + k)}</button>`)}</div>
        ${ui.period === 'custom' ? html`<div class="form-grid form-grid--2">
          <label class="field"><span class="field__label">${t('period.from')}</span><input class="input" type="date" dir="ltr" data-ck="from" value="${statementRange('custom', ui.custom).from}" /></label>
          <label class="field"><span class="field__label">${t('period.to')}</span><input class="input" type="date" dir="ltr" data-ck="to" value="${statementRange('custom', ui.custom).to}" /></label></div>` : ''}
      </div>

      <div class="kv kv--wrap">
        <div class="kv__cell"><span class="kv__label">${t('st.opening')}</span><span class="kv__value">${money(L.opening, { cur: false })}</span></div>
        <div class="kv__cell"><span class="kv__label">${t('st.dues')}</span><span class="kv__value">${money(L.due, { cur: false })}</span></div>
        <div class="kv__cell"><span class="kv__label">${t('st.payments')}</span><span class="kv__value">${money(L.payment, { cur: false })}</span></div>
        <div class="kv__cell"><span class="kv__label">${t('st.advances')}</span><span class="kv__value">${money(L.advance, { cur: false })}</span></div>
        <div class="kv__cell"><span class="kv__label">${t('st.settlements')}</span><span class="kv__value">${money(L.settlement, { cur: false })}</span></div>
        <div class="kv__cell"><span class="kv__label">${t('st.remaining')}</span><span class="kv__value ${L.closing < 0 ? 'neg' : ''}">${money(L.closing, { cur: false })}</span></div>
      </div>
      ${L.advance ? html`<p class="muted" style="font-size:var(--fs-12);margin-top:-8px">${t('st.advanceNote')}</p>` : ''}

      <div class="row wrap" style="gap:var(--s-2)">
        <button type="button" class="btn btn--primary btn--lg grow" data-add-tx>${icon('plus')}${t('staff.addTx')}</button>
        <button type="button" class="btn btn--ghost btn--lg grow" data-statement>${icon('report')}${t('st.btn')}</button>
      </div>

      <section class="section">
        <div class="section__head"><h2 class="section__title">${t('st.tx')}</h2><span class="section__note num">${rows.filter((r) => r.kind === 'tx').length}</span></div>
        <label class="field"><span class="sr-only">${t('st.search')}</span><input class="input" type="search" data-q2 value="${ui.q2}" placeholder="${t('st.search')}" /></label>
        <div class="seg seg--wrap" role="group">${[['all', t('staff.allTypes')], ...STAFF_TX_TYPES.map((k) => [k, t('staff.type.' + k)])].map(([k, l]) => html`<button type="button" data-type="${k}" aria-pressed="${String(k === ui.type)}">${l}</button>`)}</div>
        ${rows.length ? html`<div class="panel panel--flush"><ul class="list">${rows.map((r) => r.kind === 'salary'
          ? html`<li><div class="item stmt-row" style="min-height:48px;opacity:.85">
              <span class="item__main"><span class="item__title"><span class="tag">${t('f.salary')}</span>${t('st.salaryOf', { m: fmtMonth(r.month) })}</span></span>
              <span class="item__end"><span class="item__amount num" style="font-size:var(--fs-14)">+${formatAmount(r.amount)}</span><span class="item__sub num">${formatAmount(r.balance)}</span></span></div></li>`
          : html`<li><button type="button" class="item stmt-row" data-tx="${r.tx.id}">
              <span class="item__main"><span class="item__title"><span class="tag ${r.type === 'advance' ? 'tag--warn' : r.type === 'deduction' ? 'tag--neg' : r.type === 'bonus' ? 'tag--info' : 'tag--pos'}">${t('staff.type.' + r.type)}</span>${fmtDate(r.date, { weekday: true })}</span>
                <span class="item__sub">${fmtMonth(r.month)}${r.note ? ' · ' + r.note : ''}</span></span>
              <span class="item__end"><span class="item__amount" style="font-size:var(--fs-14)">${money(r.credit || -r.debit, { cur: false, sign: true })}</span><span class="item__sub num">${formatAmount(r.balance)}</span></span>
            </button></li>`)}</ul></div>` : html`<div class="panel">${emptyState({ icon: 'users', title: t('st.noTx') })}</div>`}
      </section>
    </div>`);
  };
  draw();
  const refocus = () => {
    const n = root.querySelector('[data-q2]');
    if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); }
  };
  const offs = [
    on(root, 'click', '[data-add-tx]', () => openTxForm(emp)),
    on(root, 'click', '[data-tx]', (e, el) => openTxForm(emp, state.staffTransactions.find((x) => x.id === el.dataset.tx))),
    on(root, 'click', '[data-type]', (e, el) => { ui.type = el.dataset.type; draw(); }),
    on(root, 'click', '[data-sp]', (e, el) => { ui.period = el.dataset.sp; draw(); }),
    on(root, 'change', '[data-ck]', (e, el) => { if (isISODate(el.value)) { ui.custom[el.dataset.ck] = el.value; draw(); } }),
    on(root, 'input', '[data-q2]', (e, el) => { ui.q2 = el.value; draw(); refocus(); }),
    on(root, 'click', '[data-statement]', () => openStatementSheet({
      title: `${t('st.btn')} · ${emp.name}`,
      period: ui.period,
      build: (from, to, lang) => staffStatementDoc(emp, from, to, lang),
      name: (from, to, lang) => fileName('statement', emp.name, from ? from.slice(0, 7) : 'all', to ? to.slice(0, 7) : '', lang),
    })),
  ];
  const eb = document.querySelector('[data-edit-emp]');
  const oe = () => openEmployeeForm(emp);
  eb?.addEventListener('click', oe);
  return () => { offs.forEach((f) => f()); eb?.removeEventListener('click', oe); };
}

function openEmployeeForm(emp = null) {
  const sheet = openSheet({
    title: emp ? t('staff.edit') : t('staff.add'),
    body: html`<form class="stack-sm" novalidate>
      <label class="field"><span class="field__label">${t('f.name')}</span><input class="input" name="name" value="${emp?.name || ''}" maxlength="60" required /></label>
      <label class="field"><span class="field__label">${t('f.role')} <span class="field__hint">${t('c.optional')}</span></span><input class="input" name="role" value="${emp?.role || ''}" maxlength="40" /></label>
      <div class="field"><span class="field__label">${t('f.salary')}</span><div class="money money--sm"><input class="input" name="salary" inputmode="decimal" value="${emp ? formatAmount(emp.monthlySalary) : ''}" placeholder="0" /><span class="money__cur">${globalThis.__currency}</span></div></div>
      <div class="form-grid form-grid--2">
        <label class="field"><span class="field__label">${t('f.startMonth')}</span><input class="input" type="month" name="startMonth" value="${emp?.startMonth || thisMonth()}" /></label>
        <label class="field"><span class="field__label">${t('f.phone')} <span class="field__hint">${t('c.optional')}</span></span><input class="input" name="phone" inputmode="tel" dir="ltr" value="${emp?.phone || ''}" maxlength="20" /></label>
      </div>
      ${emp ? html`<label class="check"><input type="checkbox" name="active" ${emp.active !== false ? raw('checked') : ''} /><span>${t('staff.active')}</span></label>` : ''}
      <span class="field__error" hidden></span>
    </form>`,
    foot: html`${emp ? html`<button type="button" class="btn btn--danger-ghost" data-del aria-label="${t('c.delete')}">${icon('trash')}</button>` : ''}<button type="button" class="btn btn--ghost" data-close>${t('c.cancel')}</button><button type="button" class="btn btn--primary" data-save>${t('c.save')}</button>`,
  });
  const f = sheet.el.querySelector('form');
  const err = sheet.el.querySelector('.field__error');
  sheet.el.querySelector('[data-save]').addEventListener('click', async () => {
    const name = f.name.value.trim();
    if (!name) { err.hidden = false; err.textContent = t('err.required'); f.name.focus(); return; }
    const p = parseAmount(f.salary.value || '0');
    if (!p.ok) { err.hidden = false; err.textContent = t(p.error); f.salary.focus(); return; }
    const startMonth = /^\d{4}-\d{2}$/.test(f.startMonth.value) ? f.startMonth.value : thisMonth();
    const saved = await saveEmployee({
      ...(emp || {}), name, role: f.role.value.trim(), monthlySalary: p.value, startMonth, phone: f.phone.value.trim(),
      active: emp ? f.active.checked : true,
      endMonth: emp && !f.active.checked ? emp.endMonth || thisMonth() : null,
    });
    sheet.close();
    toast(t('set.saved'));
    if (!emp) location.hash = '#/staff/' + encodeURIComponent(saved.id);
  });
  sheet.el.querySelector('[data-del]')?.addEventListener('click', async () => {
    const n = state.staffTransactions.filter((x) => x.employeeId === emp.id).length;
    const ok = await confirmDialog({ title: t('staff.deleteTitle', { name: emp.name }), body: t('staff.deleteBody', { n }), confirm: t('c.delete'), danger: true });
    if (!ok) return;
    await deleteEmployee(emp.id);
    sheet.close();
    location.hash = '#/staff';
  });
}

function openTxForm(emp, tx = null) {
  const sheet = openSheet({
    title: tx ? t('c.edit') : t('staff.addTx'),
    body: html`<form class="stack-sm" novalidate>
      <label class="field"><span class="field__label">${t('f.type')}</span>
        <select class="select" name="type">${STAFF_TX_TYPES.map((k) => html`<option value="${k}" ${(tx?.type || 'payment') === k ? raw('selected') : ''}>${t('staff.type.' + k)}</option>`)}</select></label>
      <div class="field"><span class="field__label"><span>${t('f.amount')}</span><button type="button" class="btn btn--quiet btn--sm" data-fill>${t('staff.settleFill')}</button></span>
        <div class="money"><input class="input" name="amount" inputmode="decimal" value="${tx ? formatAmount(tx.amount) : ''}" placeholder="0" /><span class="money__cur">${globalThis.__currency}</span></div>
        <span class="field__hint" data-hint></span></div>
      <div class="form-grid form-grid--2">
        <label class="field"><span class="field__label">${t('f.date')}</span><input class="input" type="date" name="date" value="${tx?.date || today()}" max="${today()}" /></label>
        <label class="field"><span class="field__label">${t('f.month')}</span><input class="input" type="month" name="month" value="${tx?.month || thisMonth()}" /></label>
      </div>
      <label class="field"><span class="field__label">${t('f.note')} <span class="field__hint">${t('c.optional')}</span></span><input class="input" name="note" value="${tx?.note || ''}" maxlength="120" /></label>
      <span class="field__error" hidden></span>
    </form>`,
    foot: html`${tx ? html`<button type="button" class="btn btn--danger-ghost" data-del aria-label="${t('c.delete')}">${icon('trash')}</button>` : ''}<button type="button" class="btn btn--ghost" data-close>${t('c.cancel')}</button><button type="button" class="btn btn--primary" data-save>${t('c.save')}</button>`,
  });
  const f = sheet.el.querySelector('form');
  const err = sheet.el.querySelector('.field__error');
  const hint = sheet.el.querySelector('[data-hint]');
  const updateHint = () => {
    const m = /^\d{4}-\d{2}$/.test(f.month.value) ? f.month.value : thisMonth();
    const s = staffMonth(emp, state.staffTransactions.filter((x) => x.id !== tx?.id), m);
    hint.textContent = `${t('staff.remaining')} ${fmtMonth(m)}: ${formatAmount(s.remaining)}` + (f.type.value === 'settlement' || f.type.value === 'advance' || f.type.value === 'deduction' ? ' · ' + t('st.settleHint2') : '');
    return s;
  };
  updateHint();
  f.addEventListener('change', updateHint);
  sheet.el.querySelector('[data-fill]').addEventListener('click', () => {
    const s = updateHint();
    f.amount.value = formatAmount(Math.max(0, s.remaining));
  });
  f.date.addEventListener('change', () => { if (isISODate(f.date.value) && !tx) f.month.value = f.date.value.slice(0, 7); updateHint(); });
  sheet.el.querySelector('[data-save]').addEventListener('click', async () => {
    const p = parseAmount(f.amount.value);
    if (!p.ok || p.value === 0) { err.hidden = false; err.textContent = t(p.ok ? 'err.zeroExpense' : p.error); f.amount.focus(); return; }
    if (!isISODate(f.date.value) || f.date.value > today()) { err.hidden = false; err.textContent = t('err.date'); return; }
    await saveStaffTx({ ...(tx || {}), employeeId: emp.id, type: f.type.value, amount: p.value, date: f.date.value, month: /^\d{4}-\d{2}$/.test(f.month.value) ? f.month.value : f.date.value.slice(0, 7), note: f.note.value.trim() });
    sheet.close();
    toast(t('set.saved'));
  });
  sheet.el.querySelector('[data-del]')?.addEventListener('click', async () => {
    const ok = await confirmDialog({ title: t('c.delete') + ' — ' + t('staff.type.' + tx.type), body: `${fmtDate(tx.date)} · ${formatAmount(tx.amount)}`, confirm: t('c.delete'), danger: true });
    if (!ok) return;
    await deleteStaffTx(tx.id);
    sheet.close();
  });
}
