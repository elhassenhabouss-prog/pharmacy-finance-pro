// Daily cash operation: entry, live computation, review, save.

import { state, saveRecord } from '../data/store.js';
import { t, fmtDate } from '../i18n.js';
import { html, render, on, money, raw, $, $$, esc } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { openSheet, confirmDialog, toast } from '../ui/overlay.js';
import { parseAmount, formatAmount, toCents } from '../core/money.js';
import { validateDay, suggestedOpening, frequentExpenseTitles, nextRecord, computeResult, summarize } from '../core/accounting.js';
import { isISODate, addDays } from '../core/dates.js';
import { uid } from '../core/backup.js';
import { setTopbar, setLeaveGuard, go } from '../app.js';
import { equation, today } from './shared.js';

export function mount({ root, params, query }) {
  const editing = params[0] ? state.dailyRecords.find((r) => r.id === params[0]) : null;
  if (params[0] && !editing) {
    render(root, html`<div class="empty"><div class="empty__mark">${icon('alert')}</div><h2>${t('c.notFound')}</h2><a class="btn btn--primary" href="#/ledger">${t('nav.ledger')}</a></div>`);
    setTopbar({ title: t('entry.edit'), back: '#/ledger' });
    return { live: false };
  }

  const initialDate = editing ? editing.date : isISODate(query.date) && query.date <= today() ? query.date : today();
  const form = {
    date: initialDate,
    yesterdayBalance: '',
    currentBalance: '',
    expenses: [],
    notes: '',
  };
  let openingLocked = false;
  let openingFrom = null;
  let openingSuggested = null; // previous day's closing cash, when editing

  if (editing) {
    form.yesterdayBalance = formatAmount(editing.yesterdayBalance);
    form.currentBalance = formatAmount(editing.currentBalance);
    form.expenses = editing.expenses.map((e) => ({ id: e.id, title: e.title || '', amount: formatAmount(e.amount) }));
    form.notes = editing.notes || '';
    refreshEditSource();
  } else {
    applySuggestion();
  }
  if (!form.expenses.length) form.expenses.push({ id: uid(), title: '', amount: '' });
  const initialSnapshot = JSON.stringify(form);
  let errors = {};
  let saving = false;

  /** Editing: show where the opening balance comes from, without overwriting it. */
  function refreshEditSource() {
    const sug = suggestedOpening(state.dailyRecords.filter((r) => r.id !== editing.id), form.date);
    openingLocked = false;
    openingFrom = sug ? sug.from : null;
    openingSuggested = sug ? sug.amount : null;
  }

  function applySuggestion() {
    const sug = suggestedOpening(state.dailyRecords.filter((r) => r.id !== editing?.id), form.date);
    if (sug) {
      form.yesterdayBalance = formatAmount(sug.amount);
      openingLocked = true;
      openingFrom = sug.from;
    } else {
      openingLocked = false;
      openingFrom = null;
    }
  }

  setTopbar({
    title: editing ? t('entry.edit') : t('entry.new'),
    sub: fmtDate(form.date, { weekday: true }),
    back: editing ? '#/ledger' : '#/home',
  });

  const frequent = frequentExpenseTitles([...state.dailyRecords].reverse());
  const avg = summarize(state.dailyRecords.slice(0, 30)).avg;

  // ------------- rendering -------------
  function moneyField(name, label, { hint = '', locked = false, src = null } = {}) {
    return html`<div class="field" data-field="${name}">
      <label class="field__label" for="f-${name}"><span>${label}</span>${hint ? html`<span class="field__hint">${hint}</span>` : ''}</label>
      <div class="money ${locked ? 'money--locked' : ''}">
        <input class="input" id="f-${name}" name="${name}" inputmode="decimal" autocomplete="off" enterkeyhint="next"
          value="${form[name]}" placeholder="0" ${locked ? raw('readonly') : ''} aria-describedby="e-${name}" />
        <span class="money__cur">${globalThis.__currency}</span>
        <span class="money__eval" data-eval="${name}"></span>
      </div>
      ${src}
      <span class="field__error" id="e-${name}" ${errors[name] ? '' : raw('hidden')}>${errors[name] ? t(errors[name]) : ''}</span>
    </div>`;
  }

  function existingNotice() {
    if (editing) return '';
    const ex = state.dailyRecords.find((r) => r.date === form.date);
    if (!ex) return '';
    return html`<div class="notice notice--warn" role="alert">${icon('alert')}
      <div class="stack-sm" style="gap:8px"><span><b>${t('entry.existsTitle')}</b><br />${t('entry.existsBody', { date: fmtDate(ex.date), amount: formatAmount(ex.cashSalesResult) })}</span>
      <a class="btn btn--sm btn--primary" style="align-self:flex-start" href="#/entry/${ex.id}" data-force>${icon('edit')}${t('entry.openExisting')}</a></div></div>`;
  }

  function expenseRows() {
    return form.expenses.map((e, i) => html`<div class="exp-row" data-exp="${i}">
      <div class="field">
        <input class="input" name="exp-title" data-i="${i}" value="${e.title}" placeholder="${t('entry.expenseTitle')}" maxlength="80" list="exp-titles" aria-label="${t('entry.expenseTitle')} ${i + 1}" enterkeyhint="next" />
        ${errors[`expense.${i}.title`] ? html`<span class="field__error">${t(errors[`expense.${i}.title`])}</span>` : ''}
      </div>
      <div class="field">
        <div class="money money--sm"><input class="input" name="exp-amount" data-i="${i}" value="${e.amount}" inputmode="decimal" autocomplete="off" placeholder="0" aria-label="${t('f.amount')} ${i + 1}" enterkeyhint="next" ${errors[`expense.${i}.amount`] ? raw('aria-invalid="true"') : ''} /><span class="money__cur">${globalThis.__currency}</span></div>
        ${errors[`expense.${i}.amount`] ? html`<span class="field__error">${t(errors[`expense.${i}.amount`])}</span>` : ''}
      </div>
      <button type="button" class="icon-btn" data-remove="${i}" aria-label="${t('c.delete')} ${i + 1}">${icon('x')}</button>
    </div>`);
  }

  function draw() {
    const typed = parseAmount(form.yesterdayBalance, { allowEmpty: true });
    const differs = editing && openingFrom && openingSuggested !== null && typed.ok && typed.value !== null && toCents(typed.value) !== toCents(openingSuggested);
    const src = differs
      ? html`<div class="field__src field__src--warn">${icon('alert', 'icon icon-sm')}<span class="grow">${t('entry.prevDiffers', { date: fmtDate(openingFrom, { year: false }), amount: formatAmount(openingSuggested) })}</span>
          <button type="button" class="btn btn--quiet btn--sm" data-use-prev>${t('entry.usePrev')}</button></div>`
      : openingFrom
      ? html`<div class="field__src">${icon(openingLocked ? 'lock' : 'unlock', 'icon icon-sm')}<span class="grow">${t('entry.fromRecord', { date: fmtDate(openingFrom, { year: false }) })}</span>
          ${openingLocked ? html`<button type="button" class="btn btn--quiet btn--sm" data-unlock>${t('entry.unlock')}</button>` : ''}</div>`
      : html`<div class="field__src">${icon('info', 'icon icon-sm')}<span>${t('entry.noPrev')}</span></div>`;

    render(root, html`
      <form class="entry" novalidate autocomplete="off">
        <div class="stack">
          <div class="field" data-field="date">
            <label class="field__label" for="f-date">${t('f.date')}</label>
            <input class="input" type="date" id="f-date" name="date" value="${form.date}" max="${today()}" required aria-describedby="e-date" />
            <span class="field__error" id="e-date" ${errors.date && errors.date !== 'err.duplicateDay' ? '' : raw('hidden')}>${errors.date ? t(errors.date) : ''}</span>
          </div>
          <div data-exists>${existingNotice()}</div>

          <div class="form-grid form-grid--2">
            ${moneyField('currentBalance', t('f.current'))}
            ${moneyField('yesterdayBalance', t('f.previous'), { locked: openingLocked, src })}
          </div>

          <section class="section" aria-labelledby="h-exp">
            <div class="section__head"><h2 class="section__title" id="h-exp">${t('f.expenses')}</h2><span class="section__note" data-hint>${matchMedia('(pointer:fine)').matches ? t('entry.exprHint') : ''}</span></div>
            ${frequent.length ? html`<div class="chips" role="group" aria-label="${t('entry.quick')}">${frequent.map((ft) => html`<button type="button" class="chip" data-quick="${ft}">${icon('plus', 'icon icon-sm')}${ft}</button>`)}</div>` : ''}
            <div class="exp-list" data-exp-list>${expenseRows()}</div>
            <button type="button" class="btn btn--ghost" data-add style="align-self:flex-start">${icon('plus')}${t('entry.addExpense')}</button>
            <div class="exp-total"><span>${t('c.total')}</span><b data-exp-total class="amount num"></b></div>
          </section>

          <label class="field"><span class="field__label">${t('f.notes')} <span class="field__hint">${t('c.optional')}</span></span>
            <textarea class="textarea" name="notes" maxlength="1000" rows="2">${form.notes}</textarea></label>
        </div>

        <aside class="entry__aside">
          <div class="panel" data-live-calc></div>
          <button type="submit" class="btn btn--primary btn--lg btn--block" style="margin-top:var(--s-3)">${t('entry.review')}${icon('arrowRight', 'icon flip-rtl')}</button>
        </aside>

        <div class="resultbar">
          <div class="resultbar__val"><span class="resultbar__label">${t('f.result')}</span><span class="resultbar__amount amount num" data-bar-result></span></div>
          <button type="submit" class="btn btn--primary btn--lg">${t('entry.review')}</button>
        </div>
        <datalist id="exp-titles">${frequent.map((ft) => html`<option value="${ft}"></option>`)}</datalist>
      </form>`);
    compute();
  }

  // ------------- live computation -------------
  function lenient(v) {
    const p = parseAmount(v, { allowEmpty: true });
    return p.ok && p.value !== null ? p.value : 0;
  }
  function compute() {
    const totalExpenses = form.expenses.reduce((s, e) => s + toCents(lenient(e.amount)), 0) / 100;
    const cur = lenient(form.currentBalance);
    const prev = lenient(form.yesterdayBalance);
    const result = computeResult(cur, totalExpenses, prev);
    const live = { currentBalance: cur, yesterdayBalance: prev, totalExpenses, cashSalesResult: result };
    const calc = $('[data-live-calc]', root);
    if (calc) render(calc, equation(live));
    if (calc && String(form.currentBalance).trim() === '') calc.querySelector('.calc__total b')?.replaceChildren('—');
    const bar = $('[data-bar-result]', root);
    const pending = String(form.currentBalance).trim() === '';
    if (bar) {
      bar.innerHTML = pending ? '—' : `${esc(formatAmount(result))}<span class="cur">${esc(globalThis.__currency)}</span>`;
      bar.classList.toggle('neg', !pending && result < 0);
    }
    const tot = $('[data-exp-total]', root);
    if (tot) tot.textContent = formatAmount(totalExpenses);
    // expression previews
    for (const name of ['currentBalance', 'yesterdayBalance']) {
      const ev = $(`[data-eval="${name}"]`, root);
      if (!ev) continue;
      const v = String(form[name]);
      ev.textContent = /\d\s*[+\-]\s*\d/.test(v) && parseAmount(v).ok ? '= ' + formatAmount(parseAmount(v).value) : '';
    }
  }

  function setFieldError(name, key) {
    const errEl = $(`#e-${name}`, root);
    const input = $(`#f-${name}`, root);
    if (errEl) { errEl.hidden = !key; errEl.textContent = key ? t(key) : ''; }
    if (input) key ? input.setAttribute('aria-invalid', 'true') : input.removeAttribute('aria-invalid');
  }

  // ------------- events -------------
  draw();
  const offs = [];
  offs.push(on(root, 'input', 'input, textarea', (e, el) => {
    const n = el.name;
    if (n === 'exp-title') form.expenses[+el.dataset.i].title = el.value;
    else if (n === 'exp-amount') { form.expenses[+el.dataset.i].amount = el.value; el.removeAttribute('aria-invalid'); }
    else if (n === 'notes') form.notes = el.value;
    else if (n in form && n !== 'date') { form[n] = el.value; setFieldError(n, null); }
    compute();
  }));
  offs.push(on(root, 'change', 'input[name=date]', (e, el) => {
    if (!isISODate(el.value)) return;
    form.date = el.value;
    errors = { ...errors, date: undefined };
    if (!editing) applySuggestion();
    else refreshEditSource();
    setTopbar({ title: editing ? t('entry.edit') : t('entry.new'), sub: fmtDate(form.date, { weekday: true }), back: editing ? '#/ledger' : '#/home' });
    draw();
  }));
  // tidy number formatting on blur
  offs.push(on(root, 'focusout', 'input[inputmode=decimal]', (e, el) => {
    const p = parseAmount(el.value, { allowEmpty: true });
    if (p.ok && p.value !== null) {
      el.value = formatAmount(p.value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    } else if (!p.ok && el.value.trim()) {
      const n = el.name;
      if (n === 'currentBalance' || n === 'yesterdayBalance') setFieldError(n, p.error);
      else el.setAttribute('aria-invalid', 'true');
    }
  }));
  offs.push(on(root, 'focusin', 'input[inputmode=decimal]', (e, el) => {
    // show the raw digits while editing for easy correction
    if (el.readOnly) return;
    const p = parseAmount(el.value, { allowEmpty: true });
    if (p.ok && p.value !== null && !/[+\-]/.test(el.value)) el.value = String(p.value).replace('.', ',');
    requestAnimationFrame(() => { try { el.select(); } catch {} });
  }));
  offs.push(on(root, 'keydown', 'input', (e, el) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); review(); return; }
    if (e.key !== 'Enter' || el.type === 'date') return;
    e.preventDefault();
    if (el.name === 'exp-amount' && +el.dataset.i === form.expenses.length - 1 && el.value.trim()) {
      addExpense('');
      return;
    }
    const fields = $$('input:not([readonly]), textarea', root).filter((x) => x.offsetParent !== null);
    const i = fields.indexOf(el);
    fields[i + 1]?.focus();
  }));
  offs.push(on(root, 'click', '[data-use-prev]', () => {
    form.yesterdayBalance = formatAmount(openingSuggested);
    draw();
    compute();
  }));
  offs.push(on(root, 'click', '[data-unlock]', () => {
    openingLocked = false;
    draw();
    $('#f-yesterdayBalance', root)?.focus();
  }));
  offs.push(on(root, 'click', '[data-add]', () => addExpense('')));
  offs.push(on(root, 'click', '[data-quick]', (e, el) => addExpense(el.dataset.quick)));
  offs.push(on(root, 'click', '[data-remove]', (e, el) => {
    const i = +el.dataset.remove;
    form.expenses.splice(i, 1);
    if (!form.expenses.length) form.expenses.push({ id: uid(), title: '', amount: '' });
    errors = {};
    redrawExpenses();
  }));
  offs.push(on(root, 'click', '[data-force]', () => setLeaveGuard(null)));
  // The form is re-created by draw(): submit is handled through delegation.
  offs.push(on(root, 'submit', 'form', (e) => { e.preventDefault(); review(); }));

  function redrawExpenses() {
    const list = $('[data-exp-list]', root);
    render(list, html`${expenseRows()}`);
    compute();
  }

  function addExpense(title) {
    // reuse an empty trailing row if there is one
    const last = form.expenses[form.expenses.length - 1];
    if (last && !last.title && !last.amount) last.title = title;
    else form.expenses.push({ id: uid(), title, amount: '' });
    redrawExpenses();
    const i = form.expenses.length - 1;
    const target = title ? $(`input[name=exp-amount][data-i="${i}"]`, root) : $(`input[name=exp-title][data-i="${i}"]`, root);
    target?.focus();
  }

  // ------------- review & save -------------
  function review() {
    if (saving) return;
    const res = validateDay(form, { records: state.dailyRecords, editingId: editing?.id || null, today: today(), averageResult: avg });
    errors = res.errors;
    if (!res.ok) {
      draw();
      toast(t('entry.fixErrors'), { type: 'error' });
      const first = root.querySelector('[aria-invalid="true"], .field__error:not([hidden])');
      const focusEl = first?.matches?.('input') ? first : first?.closest('.field')?.querySelector('input');
      (focusEl || first)?.focus?.();
      if (errors.date === 'err.duplicateDay') root.querySelector('[data-exists]')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    const v = res.value;
    const others = state.dailyRecords.filter((r) => r.id !== editing?.id);
    const nxt = nextRecord(others, v.date);
    const canPropagate = nxt && toCents(nxt.yesterdayBalance) !== toCents(v.currentBalance);
    const sheet = openSheet({
      title: t('entry.reviewTitle'),
      body: html`<div class="stack">
        <div class="row row--between"><span class="muted" style="font-size:var(--fs-13)">${t('f.date')}</span><b>${fmtDate(v.date, { weekday: true })}</b></div>
        <div class="panel">${equation(v)}</div>
        ${v.expenses.length ? html`<div class="panel"><ul class="list">${v.expenses.map((e) => html`<li><div class="item" style="min-height:44px"><span class="item__main"><span class="item__title">${e.title || '—'}</span></span>${money(e.amount, { cur: false })}</div></li>`)}</ul></div>` : ''}
        ${res.warnings.map((w) => html`<div class="notice notice--warn">${icon('alert')}<span>${t(w.key, fmtParams(w.params))}</span></div>`)}
        ${canPropagate ? html`<label class="check"><input type="checkbox" name="propagate" checked /><span>${t('entry.propagate', { date: fmtDate(nxt.date) })}</span></label>` : ''}
      </div>`,
      foot: html`<button type="button" class="btn btn--ghost" data-close>${t('entry.back')}</button><button type="button" class="btn btn--primary" data-confirm>${icon('check')}${t('entry.confirm')}</button>`,
    });
    sheet.el.querySelector('[data-confirm]').addEventListener('click', async (ev) => {
      if (saving) return;
      saving = true;
      ev.currentTarget.disabled = true;
      const propagate = !!sheet.el.querySelector('[name=propagate]')?.checked;
      try {
        await saveRecord(v, { editingId: editing?.id || null, propagateNext: propagate });
        setLeaveGuard(null);
        sheet.close();
        toast(t(editing ? 'entry.updated' : 'entry.saved', { date: fmtDate(v.date, { year: false }) }));
        go(editing ? `ledger?date=${v.date}` : 'home');
      } catch (err) {
        console.error(err);
        saving = false;
        ev.currentTarget.disabled = false;
        toast(String(err?.name) === 'ConstraintError' ? t('err.duplicateDay') : t('err.storage'), { type: 'error' });
      }
    });
  }

  function fmtParams(p = {}) {
    const out = { ...p };
    if (p.date) out.date = fmtDate(p.date);
    if (p.amount !== undefined) out.amount = formatAmount(p.amount);
    if (p.avg !== undefined) out.avg = formatAmount(p.avg);
    return out;
  }

  setLeaveGuard(async () => {
    if (saving || JSON.stringify(form) === initialSnapshot) return true;
    return confirmDialog({ title: t('entry.discardTitle'), body: t('entry.discardBody'), confirm: t('entry.discard'), danger: true });
  });

  return { live: false, teardown: () => offs.forEach((f) => f()) };
}
