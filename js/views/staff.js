// Staff accounts: salaries, advances, dues, settlements, statements.

import { state, saveEmployee, deleteEmployee, saveStaffTx, deleteStaffTx } from '../data/store.js';
import { t, fmtDate, fmtMonth } from '../i18n.js';
import { html, render, on, money, raw, initials } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { openSheet, confirmDialog, toast } from '../ui/overlay.js';
import { formatAmount, parseAmount, sum } from '../core/money.js';
import { staffMonth, staffStatement, STAFF_TX_TYPES } from '../core/ledgers.js';
import { monthKey, isISODate } from '../core/dates.js';
import { setTopbar } from '../app.js';
import { emptyState, today, segmented } from './shared.js';

const ui = { q: '', type: 'all', openMonths: new Set() };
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
        <div class="panel panel--flush"><ul class="list">${rows.length ? rows.map(({ e, month, st }) => html`<li><a class="item" href="#/staff/${encodeURIComponent(e.id)}">
          <span class="item__lead">${initials(e.name)}</span>
          <span class="item__main"><span class="item__title">${e.name}</span>
            <span class="item__sub">${e.role || '—'} · ${formatAmount(e.monthlySalary)}${e.active === false ? ' · ' + t('staff.inactive') : ''}</span></span>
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
  const draw = () => {
    const m = thisMonth();
    const cur = staffMonth(emp, state.staffTransactions, m);
    const st = staffStatement(emp, state.staffTransactions, m);
    if (!ui.openMonths.size) ui.openMonths.add(m);
    const typeFilter = (tx) => ui.type === 'all' || tx.type === ui.type;
    render(root, html`<div class="stack">
      <div class="panel statement-head">
        <span class="muted" style="font-size:var(--fs-13)">${t('staff.balance')} · ${st.balance >= 0 ? t('staff.owes') : t('staff.overpaid')}</span>
        <span class="statement-head__amount ${st.balance < 0 ? 'neg' : ''}">${money(Math.abs(st.balance))}</span>
        <span class="muted" style="font-size:var(--fs-12)">${t('f.salary')}: ${formatAmount(emp.monthlySalary)} · ${t('f.startMonth')}: ${fmtMonth(emp.startMonth || m)}</span>
      </div>
      <section class="section"><div class="section__head"><h2 class="section__title">${t('staff.thisMonth')} · ${fmtMonth(m)}</h2></div>
        <div class="kv">
          <div class="kv__cell"><span class="kv__label">${t('staff.due')}</span><span class="kv__value">${money(cur.due, { cur: false })}</span></div>
          <div class="kv__cell"><span class="kv__label">${t('staff.paid')}</span><span class="kv__value">${money(cur.paid, { cur: false })}</span></div>
          <div class="kv__cell"><span class="kv__label">${t('staff.remaining')}</span><span class="kv__value ${cur.remaining < 0 ? 'neg' : ''}">${money(cur.remaining, { cur: false })}</span></div>
        </div></section>
      <button type="button" class="btn btn--primary btn--lg" data-add-tx>${icon('plus')}${t('staff.addTx')}</button>
      <section class="section">
        <div class="section__head"><h2 class="section__title">${t('staff.statement')}</h2></div>
        ${segmented([['all', t('staff.allTypes')], ...STAFF_TX_TYPES.map((k) => [k, t('staff.type.' + k)])], ui.type, 'data-type')}
        ${st.rows.map((r) => {
          const open = ui.openMonths.has(r.month);
          const txs = r.txs.filter(typeFilter);
          return html`<section class="month">
            <button type="button" class="month__head" data-month="${r.month}" aria-expanded="${String(open)}">
              <span><span class="month__name">${fmtMonth(r.month)}</span><br /><span class="month__meta">${t('staff.due')} ${formatAmount(r.due)} · ${t('staff.paid')} ${formatAmount(r.paid)}</span></span>
              <span class="month__sum"><b class="${r.remaining < 0 ? 'neg' : ''}">${money(r.remaining, { cur: false })}</b><span class="month__meta">${t('staff.balance')} ${formatAmount(r.balance)}</span></span>
              ${icon('chevronDown', 'icon month__toggle')}
            </button>
            ${open ? html`<div class="month__body">
              <div class="month__stats"><span>${t('f.salary')} <b class="num">${formatAmount(r.salary)}</b></span>
                ${r.bonus ? html`<span>${t('staff.type.bonus')} <b class="num">+${formatAmount(r.bonus)}</b></span>` : ''}
                ${r.deduction ? html`<span>${t('staff.type.deduction')} <b class="num">−${formatAmount(r.deduction)}</b></span>` : ''}
                ${r.advance ? html`<span>${t('staff.type.advance')} <b class="num">${formatAmount(r.advance)}</b></span>` : ''}</div>
              ${txs.length ? html`<ul class="list">${txs.map((tx) => html`<li><button type="button" class="item" data-tx="${tx.id}">
                <span class="item__main"><span class="item__title">${t('staff.type.' + tx.type)}</span><span class="item__sub">${fmtDate(tx.date, { weekday: true })}${tx.note ? ' · ' + tx.note : ''}</span></span>
                <span class="item__end"><span class="item__amount" style="font-size:var(--fs-14)">${money(['bonus'].includes(tx.type) ? tx.amount : -tx.amount, { cur: false, sign: tx.type === 'bonus' })}</span></span>
              </button></li>`)}</ul>` : html`<p class="muted" style="padding:12px 16px;font-size:var(--fs-13)">${t('c.none')}</p>`}
            </div>` : ''}
          </section>`;
        })}
      </section>
    </div>`);
  };
  draw();
  const offs = [
    on(root, 'click', '[data-add-tx]', () => openTxForm(emp)),
    on(root, 'click', '[data-tx]', (e, el) => openTxForm(emp, state.staffTransactions.find((x) => x.id === el.dataset.tx))),
    on(root, 'click', '[data-type]', (e, el) => { ui.type = el.dataset.type; draw(); }),
    on(root, 'click', '[data-month]', (e, el) => {
      const k = el.dataset.month;
      ui.openMonths.has(k) ? ui.openMonths.delete(k) : ui.openMonths.add(k);
      draw();
    }),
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
    hint.textContent = `${t('staff.remaining')} ${fmtMonth(m)}: ${formatAmount(s.remaining)}` + (f.type.value === 'settlement' ? ' · ' + t('staff.settleHint') : '');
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
    ui.openMonths.add(f.month.value);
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
