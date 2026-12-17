// Staff (v3.4): salaries, payments and advances only.
// List: month summary card (salaries, paid, remaining, advances) with month switcher, then compact
// employee cards. Detail: one main card, three actions, operations history, monthly archive.

import { state, saveEmployee, deleteEmployee, saveStaffTx, deleteStaffTx } from '../data/store.js';
import { t, fmtDate, fmtMonth } from '../i18n.js';
import { html, render, on, raw } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { openSheet, confirmDialog, toast } from '../ui/overlay.js';
import { formatAmount, parseAmount } from '../core/money.js';
import {
  staffMonth, staffArchive, staffTeamMonth, salaryFor, withSalaryChange, startMonthOf, findDuplicate,
  staffReview, archivedOf, txMonth, STAFF_LEGACY,
} from '../core/people.js';
import { openStatementSheet } from '../report/viewer.js';
import { staffStatementDoc, staffTeamDoc, fileName } from '../report/docs.js';
import { monthKey, isISODate, endOfMonth } from '../core/dates.js';
import { setTopbar } from '../app.js';
import { emptyState, today } from './shared.js';
import { avatar, photoPicker, monthSwitch, stepMonth, periodControls, periodDates, reviewBlock, matches } from './people-ui.js';

const thisMonth = () => monthKey(today());
const ui = { month: null, q: '', showStopped: false, d: { month: null, kind: 'all', period: 'all', custom: {}, q: '', archiveAll: false } };

const typeLabel = (tx) => t('staff.type.' + tx.type);
const statusTag = (s) => html`<span class="pstatus pstatus--${s}">${t('pp.status.' + s)}</span>`;

export function mount(ctx) {
  return ctx.params[0] ? mountDetail(ctx) : mountList(ctx);
}

// ---------------- list ----------------

function mountList({ root }) {
  if (!ui.month) ui.month = thisMonth();
  setTopbar({ title: t('staff.title'), back: '#/more', actions: html`<button type="button" class="icon-btn" data-add aria-label="${t('staff.add')}">${icon('plus')}</button>` });
  const draw = (keepFocus) => {
    const m = ui.month;
    const team = staffTeamMonth(state.employees, state.staffTransactions, m);
    const inMonth = new Set(team.rows.map((r) => r.emp.id));
    const q = ui.q.trim().toLowerCase();
    const find = (e) => !q || `${e.name} ${e.role || ''}`.toLowerCase().includes(q);
    const rows = team.rows.filter((r) => find(r.emp)).sort((a, b) => a.emp.name.localeCompare(b.emp.name));
    const stopped = state.employees.filter((e) => !inMonth.has(e.id) && find(e));
    render(root, html`<div class="stack-md">
      <section class="hero pp-hero" aria-label="${t('pp.monthSummary')}">
        <div class="hero__top"><span class="hero__label">${t('pp.salaries')} · ${t('pp.employeesN', { n: team.count })}</span>${monthSwitch(m, { light: true })}</div>
        <div class="pp-hero__grid">
          <div class="pp-hero__main"><span>${t('pp.totalSalaries')}</span><b class="num">${formatAmount(team.salary)}</b></div>
          <div><span><i class="dot-cash"></i>${t('pp.paid')}</span><b class="num">${formatAmount(team.paid)}</b></div>
          <div><span><i class="dot-rest"></i>${t('pp.remaining')}</span><b class="num">${formatAmount(team.remaining)}</b></div>
          <div><span><i class="dot-adv"></i>${t('pp.advances')}</span><b class="num">${formatAmount(team.advance)}</b></div>
        </div>
        <div class="hbar" role="img" aria-label="${t('pp.paidRatio')}: ${Math.round(team.ratio * 100)}%"><span class="hbar__cash" style="width:${(team.ratio * 100).toFixed(1)}%"></span></div>
        <div class="pp-hero__foot"><span>${t('pp.paidRatio')}: <bdi dir="ltr">${Math.round(team.ratio * 100)}%</bdi></span>
          ${team.count ? html`<button type="button" class="link-btn pp-hero__link" data-team-pdf>${icon('report')}${t('pp.teamPdf')}</button>` : ''}</div>
      </section>

      ${state.employees.length ? html`
        <div class="pp-tools">
          <label class="search"><span class="search__ico">${icon('search')}</span><input class="input" type="search" data-q value="${ui.q}" placeholder="${t('staff.search')}" aria-label="${t('staff.search')}" /></label>
          <button type="button" class="btn btn--primary" data-add>${icon('plus')}<span class="pp-tools__lbl">${t('staff.add')}</span></button>
        </div>
        ${rows.length ? html`<div class="pcards">${rows.map(({ emp, m: s }) => card(emp, s))}</div>`
          : html`<p class="muted" style="font-size:var(--fs-13)">${t('c.noResults')}</p>`}
        ${stopped.length ? html`<details class="archived" ${ui.showStopped ? raw('open') : ''} data-stopped><summary>${t('pp.notThisMonth', { n: stopped.length })}</summary>
          <div class="panel panel--flush"><ul class="list">${stopped.map((e) => html`<li><a class="item item--tight" href="#/staff/${encodeURIComponent(e.id)}">${avatar(e, { size: 'sm' })}
            <span class="item__main"><span class="item__title">${e.name}</span><span class="item__sub">${e.role || '—'}${e.active === false ? ' · ' + t('staff.inactive') : ''}</span></span>${icon('chevron', 'chev')}</a></li>`)}</ul></div></details>` : ''}`
      : emptyState({ icon: 'users', title: t('staff.empty'), action: html`<button type="button" class="btn btn--primary" data-add>${icon('plus')}${t('staff.add')}</button>` })}
    </div>`);
    if (keepFocus) { const n = root.querySelector('[data-q]'); n?.focus(); n?.setSelectionRange(n.value.length, n.value.length); }
  };
  draw();
  const offs = [
    on(root, 'input', '[data-q]', (e, el) => { ui.q = el.value; draw(true); }),
    on(root, 'click', '[data-add]', () => openEmployeeForm()),
    on(root, 'click', '[data-month-step]', (e, el) => { ui.month = stepMonth(ui.month, el.dataset.monthStep); draw(); }),
    on(root, 'toggle', '[data-stopped]', (e, el) => { ui.showStopped = el.open; }),
    on(root, 'click', '[data-team-pdf]', () => openStatementSheet({
      title: t('pp.teamPdf'),
      period: ui.month === thisMonth() ? 'thisMonth' : 'custom',
      custom: { from: ui.month + '-01', to: endOfMonth(ui.month + '-01') },
      build: (from, to, lang) => staffTeamDoc(from, to, lang),
      name: (from, to, lang) => fileName('staff', from ? from.slice(0, 7) : 'all', to ? to.slice(0, 7) : '', lang),
    })),
  ];
  const ab = document.querySelector('.topbar [data-add]');
  const oa = () => openEmployeeForm();
  ab?.addEventListener('click', oa);
  return () => { offs.forEach((f) => f()); ab?.removeEventListener('click', oa); };
}

function card(emp, s) {
  return html`<a class="pcard" href="#/staff/${encodeURIComponent(emp.id)}">
    <div class="pcard__head">
      ${avatar(emp)}
      <span class="pcard__who"><b>${emp.name}</b><span>${emp.role || '—'}</span></span>
      ${statusTag(s.status)}
    </div>
    <div class="pcard__nums">
      <div><span>${t('pp.salary')}</span><b class="num">${formatAmount(s.salary)}</b></div>
      <div><span>${t('pp.paid')}</span><b class="num t-cash">${formatAmount(s.paid)}</b></div>
      <div><span>${t('pp.remaining')}</span><b class="num ${s.remaining > 0 ? 't-rest' : ''}">${formatAmount(s.remaining)}</b></div>
      <div><span>${t('pp.advance')}</span><b class="num t-adv">${formatAmount(s.advance)}</b></div>
    </div>
    <span class="pbar" aria-hidden="true"><span style="width:${(s.ratio * 100).toFixed(1)}%"></span></span>
  </a>`;
}

// ---------------- detail ----------------

function mountDetail({ root, params }) {
  const id = params[0];
  const emp0 = state.employees.find((e) => e.id === id);
  if (!emp0) {
    setTopbar({ title: t('staff.title'), back: '#/staff' });
    render(root, emptyState({ icon: 'users', title: t('c.notFound') }));
    return;
  }
  const d = ui.d;
  if (d.emp !== id) Object.assign(d, { emp: id, month: ui.month || thisMonth(), kind: 'all', period: 'all', custom: {}, q: '', archiveAll: false });
  setTopbar({
    title: t('pp.account'), back: '#/staff',
    actions: html`<button type="button" class="icon-btn" data-edit-emp aria-label="${t('staff.edit')}">${icon('edit')}</button>`,
  });

  const draw = (keepFocus) => {
    const emp = state.employees.find((e) => e.id === id);
    if (!emp) { location.hash = '#/staff'; return; }
    const txs = state.staffTransactions;
    const s = staffMonth(emp, txs, d.month);
    const arc = staffArchive(emp, txs, thisMonth());
    const review = staffReview(emp, txs);
    const archived = archivedOf(txs, 'employeeId', emp.id);
    const { from, to } = periodDates(d.period, d.custom);
    const list = txs
      .filter((x) => x.employeeId === emp.id && !x.archived)
      .filter((x) => d.kind === 'all' || (d.kind === 'advance' ? x.type === 'advance' : x.type === 'payment' || x.type === 'settlement'))
      .filter((x) => (!from || x.date >= from) && (!to || x.date <= to))
      .filter((x) => matches(d.q, [typeLabel(x), x.note || '', formatAmount(x.amount), String(x.amount), fmtDate(x.date), fmtMonth(txMonth(x))]))
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (a.createdAt || '') < (b.createdAt || '') ? 1 : -1));
    const archRows = d.archiveAll ? arc.rows : arc.rows.slice(0, 6);
    render(root, html`<div class="stack-md">
      <section class="hero pp-hero pp-hero--person">
        <div class="pp-person">
          ${avatar(emp, { size: 'lg' })}
          <div class="pp-person__who"><b>${emp.name}</b><span>${emp.role || '—'}</span>
            <small>${t('pp.since')} ${emp.startDate ? fmtDate(emp.startDate) : fmtMonth(startMonthOf(emp))}${emp.active === false ? ' · ' + t('staff.inactive') : ''}</small></div>
          ${statusTag(s.status)}
        </div>
        <div class="hero__top">${monthSwitch(d.month, { light: true })}<span class="hero__label">${t('pp.salary')}: <b class="num">${formatAmount(s.salary)}</b></span></div>
        <div class="pp-hero__grid pp-hero__grid--3">
          <div><span><i class="dot-cash"></i>${t('pp.paid')}</span><b class="num">${formatAmount(s.paid)}</b></div>
          <div><span><i class="dot-rest"></i>${t('pp.remaining')}</span><b class="num">${formatAmount(s.remaining)}</b></div>
          <div><span><i class="dot-adv"></i>${t('pp.advance')}</span><b class="num">${formatAmount(s.advance)}</b></div>
        </div>
        <div class="hbar"><span class="hbar__cash" style="width:${(s.ratio * 100).toFixed(1)}%"></span></div>
        ${s.excess ? html`<p class="hero__hint">${icon('info')}${t('pp.excess', { amount: formatAmount(s.excess) })}</p>` : ''}
        ${s.adjust ? html`<p class="hero__hint">${icon('info')}${t('pp.adjustNote', { amount: formatAmount(s.adjust) })}</p>` : ''}
        <div class="pp-actions">
          <button type="button" class="btn btn--accent" data-pay>${icon('plus')}${t('pp.addPayment')}</button>
          <button type="button" class="btn btn--ghost-hero" data-adv>${icon('plus')}${t('pp.addAdvance')}</button>
          <button type="button" class="btn btn--ghost-hero" data-pdf>${icon('report')}PDF</button>
        </div>
      </section>
      ${arc.unpaidBefore > 0 ? html`<div class="notice notice--warn">${icon('alert')}<span>${t('pp.unpaidBefore', { amount: formatAmount(arc.unpaidBefore) })}</span></div>` : ''}

      ${reviewBlock(review, { typeLabel, archived })}

      <section class="section">
        <div class="section__head"><h2 class="section__title">${t('pp.history')}</h2><span class="section__note">${t('pp.countN', { n: list.length })}</span></div>
        <div class="seg" role="group">${[['all', t('pp.all')], ['payment', t('pp.payments')], ['advance', t('pp.advances')]].map(([k, l]) => html`<button type="button" data-kind="${k}" aria-pressed="${String(k === d.kind)}">${l}</button>`)}</div>
        ${periodControls(d.period, d.custom)}
        <label class="search"><span class="search__ico">${icon('search')}</span><input class="input" type="search" data-q value="${d.q}" placeholder="${t('st.search')}" aria-label="${t('st.search')}" /></label>
        ${list.length ? html`<div class="panel panel--flush"><ul class="list">${list.map((x) => html`<li><button type="button" class="item item--tight" data-tx="${x.id}">
          <span class="item__main"><span class="item__title"><span class="tag ${x.type === 'advance' ? 'tag--warn' : STAFF_LEGACY.includes(x.type) ? '' : 'tag--pos'}">${typeLabel(x)}</span> ${fmtDate(x.date, { weekday: true })}</span>
            <span class="item__sub">${x.type === 'advance' ? '' : t('pp.forMonth', { m: fmtMonth(txMonth(x)) })}${x.note ? (x.type === 'advance' ? '' : ' · ') + x.note : ''}</span></span>
          <span class="item__end"><span class="item__amount amt-sm num ${x.type === 'advance' ? 't-adv' : ''}">${formatAmount(x.amount)}</span></span></button></li>`)}</ul></div>`
          : html`<p class="muted" style="font-size:var(--fs-13)">${t('st.noTx')}</p>`}
      </section>

      <section class="section">
        <div class="section__head"><h2 class="section__title">${t('pp.archive')}</h2><span class="section__note">${t('pp.monthsN', { n: arc.rows.length })}</span></div>
        <div class="panel panel--flush ptable-wrap"><table class="ptable">
          <thead><tr><th>${t('f.month')}</th><th>${t('pp.salary')}</th><th>${t('pp.paid')}</th><th>${t('pp.remaining')}</th><th>${t('pp.advance')}</th></tr></thead>
          <tbody>${archRows.map((r) => html`<tr data-arch="${r.month}" class="${r.month === d.month ? 'is-sel' : ''}">
            <td><span class="ptable__m">${fmtMonth(r.month, undefined, true)}</span><i class="pdot pdot--${r.status}" title="${t('pp.status.' + r.status)}"></i></td>
            <td class="num">${formatAmount(r.salary)}</td><td class="num t-cash">${formatAmount(r.paid)}</td>
            <td class="num ${r.remaining > 0 ? 't-rest' : ''}">${formatAmount(r.remaining)}</td><td class="num t-adv">${formatAmount(r.advance)}</td></tr>`)}</tbody>
        </table></div>
        ${arc.rows.length > 6 ? html`<button type="button" class="btn btn--quiet btn--sm" data-arch-all>${d.archiveAll ? t('c.less') : t('home.seeAll')}</button>` : ''}
      </section>
    </div>`);
    if (keepFocus) { const n = root.querySelector('[data-q]'); n?.focus(); n?.setSelectionRange(n.value.length, n.value.length); }
  };
  draw();
  const emp = () => state.employees.find((e) => e.id === id);
  const offs = [
    on(root, 'click', '[data-pay]', () => openPaymentForm(emp(), null, d.month)),
    on(root, 'click', '[data-adv]', () => openAdvanceForm(emp())),
    on(root, 'click', '[data-tx]', (e, el) => {
      const x = state.staffTransactions.find((y) => y.id === el.dataset.tx);
      if (!x) return;
      if (x.type === 'advance') openAdvanceForm(emp(), x);
      else if (x.type === 'payment') openPaymentForm(emp(), x);
      else openReview(emp(), x);
    }),
    on(root, 'click', '[data-review]', (e, el) => { const x = state.staffTransactions.find((y) => y.id === el.dataset.review); if (x) openReview(emp(), x); }),
    on(root, 'click', '[data-kind]', (e, el) => { d.kind = el.dataset.kind; draw(); }),
    on(root, 'click', '[data-period-key]', (e, el) => { d.period = el.dataset.periodKey; draw(); }),
    on(root, 'change', '[data-period-from],[data-period-to]', (e, el) => { if (isISODate(el.value)) { d.custom[el.hasAttribute('data-period-from') ? 'from' : 'to'] = el.value; draw(); } }),
    on(root, 'input', '[data-q]', (e, el) => { d.q = el.value; draw(true); }),
    on(root, 'click', '[data-month-step]', (e, el) => { d.month = stepMonth(d.month, el.dataset.monthStep); draw(); }),
    on(root, 'click', '[data-arch]', (e, el) => { d.month = el.dataset.arch; draw(); root.querySelector('.pp-hero')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }),
    on(root, 'click', '[data-arch-all]', () => { d.archiveAll = !d.archiveAll; draw(); }),
    on(root, 'click', '[data-pdf]', () => openStatementSheet({
      title: `${t('st.btn')} · ${emp().name}`,
      period: 'thisMonth',
      build: (from, to, lang) => staffStatementDoc(emp(), from, to, lang),
      name: (from, to, lang) => fileName('statement', emp().name, from ? from.slice(0, 7) : 'all', to ? to.slice(0, 7) : '', lang),
    })),
  ];
  const eb = document.querySelector('[data-edit-emp]');
  const oe = () => openEmployeeForm(emp());
  eb?.addEventListener('click', oe);
  return () => { offs.forEach((f) => f()); eb?.removeEventListener('click', oe); };
}

// ---------------- forms ----------------

function openEmployeeForm(emp = null) {
  const cur = thisMonth();
  const curSalary = emp ? salaryFor(emp, cur) : 0;
  const sheet = openSheet({
    title: emp ? t('staff.edit') : t('staff.add'),
    body: html`<form class="stack-sm" novalidate>
      <div class="field"><span class="field__label">${t('ph.title')}</span><div class="logo-pick" data-photo-box></div></div>
      <label class="field"><span class="field__label">${t('f.name')}</span><input class="input" name="name" value="${emp?.name || ''}" maxlength="60" required /></label>
      <label class="field"><span class="field__label">${t('f.role')} <span class="field__hint">${t('c.optional')}</span></span><input class="input" name="role" value="${emp?.role || ''}" maxlength="40" /></label>
      <div class="form-grid form-grid--2">
        <div class="field"><span class="field__label">${t('pp.salary')}</span><div class="money money--sm"><input class="input" name="salary" inputmode="decimal" value="${emp ? formatAmount(curSalary) : ''}" placeholder="0" /><span class="money__cur">${globalThis.__currency}</span></div></div>
        <label class="field"><span class="field__label">${t('pp.startDate')}</span><input class="input" type="date" name="startDate" value="${emp?.startDate || (emp ? startMonthOf(emp) + '-01' : today())}" /></label>
      </div>
      ${emp ? html`<div class="field" data-from-box hidden><span class="field__label">${t('pp.salaryFrom')}</span><input class="input" type="month" name="salaryFrom" value="${cur}" /><span class="field__hint">${t('pp.salaryFromHint')}</span></div>` : ''}
      ${emp ? html`<label class="check"><input type="checkbox" name="active" ${emp.active !== false ? raw('checked') : ''} /><span>${t('staff.active')}</span></label>` : ''}
      <span class="field__error" hidden></span>
    </form>`,
    foot: html`${emp ? html`<button type="button" class="btn btn--danger-ghost" data-del aria-label="${t('c.delete')}">${icon('trash')}</button>` : ''}<button type="button" class="btn btn--ghost" data-close>${t('c.cancel')}</button><button type="button" class="btn btn--primary" data-save>${t('c.save')}</button>`,
  });
  const f = sheet.el.querySelector('form');
  const err = sheet.el.querySelector('.field__error');
  const pick = photoPicker(sheet.el.querySelector('[data-photo-box]'), emp?.photo, () => ({ id: emp?.id || 'new', name: f.name.value || '?' }));
  f.name.addEventListener('input', () => pick.redraw());
  const fromBox = sheet.el.querySelector('[data-from-box]');
  f.salary.addEventListener('input', () => {
    if (!fromBox) return;
    const p = parseAmount(f.salary.value || '0');
    fromBox.hidden = !(p.ok && Math.round(p.value * 100) !== Math.round(curSalary * 100));
  });
  sheet.el.querySelector('[data-save]').addEventListener('click', async () => {
    const name = f.name.value.trim();
    if (!name) { err.hidden = false; err.textContent = t('err.required'); f.name.focus(); return; }
    const p = parseAmount(f.salary.value || '0');
    if (!p.ok) { err.hidden = false; err.textContent = t(p.error); f.salary.focus(); return; }
    const startDate = isISODate(f.startDate.value) ? f.startDate.value : today();
    const next = { ...(emp || {}), name, role: f.role.value.trim(), startDate, startMonth: startDate.slice(0, 7), photo: pick.get() };
    if (!emp) next.monthlySalary = p.value;
    else if (Math.round(p.value * 100) !== Math.round(curSalary * 100)) {
      const from = /^\d{4}-\d{2}$/.test(f.salaryFrom.value) ? f.salaryFrom.value : cur;
      next.salaryHistory = withSalaryChange(emp, p.value, from);
      next.monthlySalary = p.value;
    }
    if (emp) {
      next.active = f.active.checked;
      next.endMonth = f.active.checked ? null : emp.endMonth || cur;
    }
    const saved = await saveEmployee(next);
    sheet.close();
    toast(t('set.saved'));
    if (!emp) location.hash = '#/staff/' + encodeURIComponent(saved.id);
  });
  sheet.el.querySelector('[data-del]')?.addEventListener('click', async () => {
    const n = state.staffTransactions.filter((x) => x.employeeId === emp.id).length;
    if (n) {
      // financial records are never removed with the employee: stop the employee instead
      const ok = await confirmDialog({ title: t('pp.cantDelete'), body: t('pp.cantDeleteBody', { n }), confirm: t('pp.stop') });
      if (!ok) return;
      await saveEmployee({ ...emp, active: false, endMonth: emp.endMonth || cur });
      sheet.close();
      toast(t('set.saved'));
      return;
    }
    const ok = await confirmDialog({ title: t('staff.deleteTitle', { name: emp.name }), body: t('pp.deleteEmpty'), confirm: t('c.delete'), danger: true });
    if (!ok) return;
    await deleteEmployee(emp.id);
    sheet.close();
    location.hash = '#/staff';
  });
}

async function confirmIfDuplicate(candidate) {
  const dup = findDuplicate(state.staffTransactions, candidate);
  if (!dup) return true;
  return confirmDialog({ title: t('pp.dupTitle'), body: t('pp.dupBody', { amount: formatAmount(dup.amount), date: fmtDate(dup.date) }), confirm: t('pp.dupSave') });
}

function txFoot(tx) {
  return html`${tx ? html`<button type="button" class="btn btn--danger-ghost" data-del aria-label="${t('c.delete')}">${icon('trash')}</button>` : ''}<button type="button" class="btn btn--ghost" data-close>${t('c.cancel')}</button><button type="button" class="btn btn--primary" data-save>${t('c.save')}</button>`;
}

function bindDelete(sheet, tx) {
  sheet.el.querySelector('[data-del]')?.addEventListener('click', async () => {
    const ok = await confirmDialog({ title: t('c.delete') + ' — ' + typeLabel(tx), body: `${fmtDate(tx.date)} · ${formatAmount(tx.amount)}`, confirm: t('c.delete'), danger: true });
    if (!ok) return;
    await deleteStaffTx(tx.id);
    sheet.close();
    toast(t('pp.deleted'));
  });
}

function openPaymentForm(emp, tx = null, month = thisMonth()) {
  const sheet = openSheet({
    title: tx ? t('pp.editPayment') : t('pp.addPayment'),
    body: html`<form class="stack-sm" novalidate>
      <div class="field"><span class="field__label">${t('f.amount')}</span>
        <div class="money"><input class="input" name="amount" inputmode="decimal" value="${tx ? formatAmount(tx.amount) : ''}" placeholder="0" /><span class="money__cur">${globalThis.__currency}</span></div>
        <div class="row row--between" style="gap:var(--s-2)"><span class="field__hint" data-hint></span><button type="button" class="btn btn--quiet btn--sm" data-fill>${t('pp.payAll')}</button></div></div>
      <div class="form-grid form-grid--2">
        <label class="field"><span class="field__label">${t('f.date')}</span><input class="input" type="date" name="date" value="${tx?.date || today()}" max="${today()}" /></label>
        <label class="field"><span class="field__label">${t('pp.payMonth')}</span><input class="input" type="month" name="month" value="${tx ? txMonth(tx) : month}" /></label>
      </div>
      <label class="field"><span class="field__label">${t('f.note')} <span class="field__hint">${t('c.optional')}</span></span><input class="input" name="note" value="${tx?.note || ''}" maxlength="120" /></label>
      <span class="field__error" hidden></span>
    </form>`,
    foot: txFoot(tx),
  });
  const f = sheet.el.querySelector('form');
  const err = sheet.el.querySelector('.field__error');
  const hint = sheet.el.querySelector('[data-hint]');
  const rest = () => {
    const m = /^\d{4}-\d{2}$/.test(f.month.value) ? f.month.value : thisMonth();
    const s = staffMonth(emp, state.staffTransactions.filter((x) => x.id !== tx?.id), m);
    hint.textContent = `${t('pp.remaining')} ${fmtMonth(m)}: ${formatAmount(s.remaining)}`;
    return s.remaining;
  };
  rest();
  f.month.addEventListener('change', rest);
  sheet.el.querySelector('[data-fill]').addEventListener('click', () => { f.amount.value = formatAmount(rest()); });
  sheet.el.querySelector('[data-save]').addEventListener('click', async () => {
    const p = parseAmount(f.amount.value);
    if (!p.ok || p.value === 0) { err.hidden = false; err.textContent = t(p.ok ? 'pp.zero' : p.error); f.amount.focus(); return; }
    if (!isISODate(f.date.value) || f.date.value > today()) { err.hidden = false; err.textContent = t('err.date'); return; }
    const next = { ...(tx || {}), employeeId: emp.id, type: 'payment', amount: p.value, date: f.date.value, month: /^\d{4}-\d{2}$/.test(f.month.value) ? f.month.value : f.date.value.slice(0, 7), note: f.note.value.trim() };
    if (!(await confirmIfDuplicate(next))) return;
    if (findDuplicate(state.staffTransactions, next)) next.notDuplicate = true;
    await saveStaffTx(next);
    sheet.close();
    toast(t('set.saved'));
  });
  bindDelete(sheet, tx);
}

function openAdvanceForm(emp, tx = null) {
  const sheet = openSheet({
    title: tx ? t('pp.editAdvance') : t('pp.addAdvance'),
    body: html`<form class="stack-sm" novalidate>
      <div class="field"><span class="field__label">${t('pp.advanceAmount')}</span>
        <div class="money"><input class="input" name="amount" inputmode="decimal" value="${tx ? formatAmount(tx.amount) : ''}" placeholder="0" /><span class="money__cur">${globalThis.__currency}</span></div>
        <span class="field__hint">${t('pp.advanceHint')}</span></div>
      <label class="field"><span class="field__label">${t('f.date')}</span><input class="input" type="date" name="date" value="${tx?.date || today()}" max="${today()}" /></label>
      <label class="field"><span class="field__label">${t('f.note')} <span class="field__hint">${t('c.optional')}</span></span><input class="input" name="note" value="${tx?.note || ''}" maxlength="120" /></label>
      <span class="field__error" hidden></span>
    </form>`,
    foot: txFoot(tx),
  });
  const f = sheet.el.querySelector('form');
  const err = sheet.el.querySelector('.field__error');
  sheet.el.querySelector('[data-save]').addEventListener('click', async () => {
    const p = parseAmount(f.amount.value);
    if (!p.ok || p.value === 0) { err.hidden = false; err.textContent = t(p.ok ? 'pp.zero' : p.error); f.amount.focus(); return; }
    if (!isISODate(f.date.value) || f.date.value > today()) { err.hidden = false; err.textContent = t('err.date'); return; }
    // the advance counts in the month of its date (an unchanged older advance keeps its month)
    const month = tx && tx.date === f.date.value ? txMonth(tx) : f.date.value.slice(0, 7);
    const next = { ...(tx || {}), employeeId: emp.id, type: 'advance', amount: p.value, date: f.date.value, month, note: f.note.value.trim() };
    if (!(await confirmIfDuplicate(next))) return;
    if (findDuplicate(state.staffTransactions, next)) next.notDuplicate = true;
    await saveStaffTx(next);
    sheet.close();
    toast(t('set.saved'));
  });
  bindDelete(sheet, tx);
}

/** Older operation or identical copy: keep, convert, archive or restore — never silently. */
function openReview(emp, tx) {
  const legacy = STAFF_LEGACY.includes(tx.type);
  const sheet = openSheet({
    title: tx.archived ? t('pp.archivedOne') : t('pp.reviewOne'),
    body: html`<div class="stack-sm">
      <div class="panel panel--pad"><div class="row row--between"><span><span class="tag ${legacy ? 'tag--warn' : 'tag--pos'}">${typeLabel(tx)}</span> ${fmtDate(tx.date, { weekday: true })}</span><b class="num">${formatAmount(tx.amount)}</b></div>
        <p class="muted" style="font-size:var(--fs-12);margin:6px 0 0">${t('pp.forMonth', { m: fmtMonth(txMonth(tx)) })}${tx.note ? ' · ' + tx.note : ''}</p></div>
      <p class="field__hint">${tx.archived ? t('pp.archivedHint') : legacy ? t('pp.legacyHint.' + tx.type) : t('pp.dupHint')}</p>
    </div>`,
    foot: html`${tx.archived
      ? html`<button type="button" class="btn btn--ghost" data-close>${t('c.cancel')}</button><button type="button" class="btn btn--primary" data-act="restore">${t('pp.restore')}</button>`
      : html`<button type="button" class="btn btn--ghost" data-act="archive">${t('pp.archive1')}</button>
        ${legacy ? html`<button type="button" class="btn btn--ghost" data-act="advance">${t('pp.toAdvance')}</button><button type="button" class="btn btn--primary" data-act="payment">${t('pp.toPayment')}</button>`
          : html`<button type="button" class="btn btn--primary" data-act="real">${t('pp.notDup')}</button>`}`}`,
  });
  sheet.el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    const next = { ...tx };
    if (act === 'restore') delete next.archived;
    if (act === 'archive') {
      const ok = await confirmDialog({ title: t('pp.archive1'), body: t('pp.archiveBody'), confirm: t('pp.archive1') });
      if (!ok) return;
      next.archived = true;
    }
    if (act === 'payment' || act === 'advance') {
      const ok = await confirmDialog({ title: act === 'payment' ? t('pp.toPayment') : t('pp.toAdvance'), body: t('pp.convertBody'), confirm: t('c.save') });
      if (!ok) return;
      next.previousType = tx.type;
      next.type = act;
    }
    if (act === 'real') next.notDuplicate = true;
    await saveStaffTx(next);
    sheet.close();
    toast(t('set.saved'));
  });
}

