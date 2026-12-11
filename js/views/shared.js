// UI pieces shared by several screens.

import { state, deleteRecord, saveBankEntries, deleteBankEntry } from '../data/store.js';
import { t, fmtDate, getLang, weekdayName, fmtDateTime, fmtMonth } from '../i18n.js';
import { html, raw, money, esc, $, $$ } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { openSheet, confirmDialog, toast } from '../ui/overlay.js';
import { formatAmount, pctChange, parseAmount, toCents } from '../core/money.js';
import {
  todayISO, addDays, startOfWeek, startOfMonth, endOfMonth, addMonths, startOfYear, endOfYear, parseISO, weekday,
} from '../core/dates.js';
import { previousRecord, groupBy, sortAsc } from '../core/accounting.js';

export const today = () => todayISO();

// ---------------- periods ----------------
export const PERIODS = ['month', 'lastMonth', '3m', 'year', 'all', 'custom'];

/** The smallest preset period that contains `date` (used to open screens where the data is). */
export function periodFor(date) {
  const now = today();
  if (date >= startOfMonth(now)) return 'month';
  if (date >= startOfMonth(addMonths(now, -1))) return 'lastMonth';
  if (date >= startOfYear(now)) return 'year';
  return 'all';
}

export function periodRange(key, custom = {}) {
  const d = today();
  switch (key) {
    case 'today': return { from: d, to: d };
    case 'week': return { from: startOfWeek(d), to: d };
    // ranges that include today stop at today, so comparisons use equal, real windows
    case 'month': return { from: startOfMonth(d), to: d };
    case 'lastMonth': { const p = addMonths(startOfMonth(d), -1); return { from: p, to: endOfMonth(p) }; }
    case '3m': return { from: startOfMonth(addMonths(d, -2)), to: d };
    case 'year': return { from: startOfYear(d), to: d };
    case 'custom': return { from: custom.from || startOfMonth(d), to: custom.to || d };
    default: return { from: null, to: null };
  }
}

export function segmented(items, current, attr = 'data-period') {
  return html`<div class="seg" role="group">${items.map(([k, label]) => html`<button type="button" ${raw(attr)}="${k}" aria-pressed="${String(k === current)}">${label}</button>`)}</div>`;
}

// ---------------- deltas ----------------
export function delta(current, previous, { inverse = false, showAbs = false } = {}) {
  const p = pctChange(current, previous);
  if (p === null) return '';
  const up = p > 0.05;
  const down = p < -0.05;
  const good = inverse ? down : up;
  const bad = inverse ? up : down;
  const cls = good ? 'pos' : bad ? 'neg' : 'muted';
  const ic = up ? 'up' : down ? 'down' : 'flat';
  const pct = Math.abs(p) >= 100 ? Math.round(Math.abs(p)) : Math.abs(p).toFixed(1).replace('.', getLang() === 'fr' ? ',' : '.');
  return html`<span class="delta ${cls}">${icon(ic)}${up ? '+' : down ? '−' : ''}${pct}%${showAbs ? html` <span class="muted" style="font-weight:500">(${formatAmount(current - previous, { sign: true })})</span>` : ''}</span>`;
}

// ---------------- list rows ----------------
export function dateLead(iso) {
  const d = parseISO(iso);
  return html`<span class="item__lead item__lead--date" aria-hidden="true"><b class="num">${d.getUTCDate()}</b><span>${weekdayName(d.getUTCDay(), getLang(), true)}</span></span>`;
}

export function recordRow(r, { prev = null, maxSales = 0, showMonth = false } = {}) {
  const pct = maxSales > 0 ? Math.max(2, Math.round((Math.max(0, r.cashSalesResult) / maxSales) * 100)) : 0;
  return html`<li><button type="button" class="item" data-day="${r.id}">
    ${dateLead(r.date)}
    <span class="item__main">
      <span class="item__title">${fmtDate(r.date, { weekday: true, year: showMonth })}</span>
      <span class="item__sub">${t('f.expenses')} ${formatAmount(r.totalExpenses)}${r.notes ? ' · ' + r.notes : ''}</span>
    </span>
    <span class="item__end">
      <span class="item__amount">${money(r.cashSalesResult, { cur: false, cls: r.cashSalesResult < 0 ? 'neg' : '' })}</span>
      ${prev ? delta(r.cashSalesResult, prev.cashSalesResult) : maxSales ? html`<span class="bar-inline" aria-hidden="true"><span style="width:${pct}%"></span></span>` : ''}
    </span>
  </button></li>`;
}

// ---------------- equation block ----------------
export function equation(r) {
  return html`<div class="calc" aria-label="${t('f.equation')}">
    <div class="calc__line"><span><span class="calc__op"></span>${t('f.current')}</span><b>${money(r.currentBalance)}</b></div>
    <div class="calc__line"><span><span class="calc__op">+</span>${t('f.expenses')}</span><b>${money(r.totalExpenses)}</b></div>
    <div class="calc__line"><span><span class="calc__op">−</span>${t('f.previous')}</span><b>${money(r.yesterdayBalance)}</b></div>
    <div class="calc__line calc__total"><span><span class="calc__op">=</span>${t('f.result')}</span><b class="${r.cashSalesResult < 0 ? 'neg' : ''}">${money(r.cashSalesResult)}</b></div>
  </div>`;
}

// ---------------- day detail sheet ----------------
export function openDayDetail(id, { go } = {}) {
  const r = state.dailyRecords.find((x) => x.id === id);
  if (!r) return;
  const prev = previousRecord(state.dailyRecords, r.date);
  const monthRecs = state.dailyRecords.filter((x) => x.date.slice(0, 7) === r.date.slice(0, 7));
  const monthAvg = groupBy(monthRecs, 'month')[0]?.avg ?? null;
  const lastWeek = state.dailyRecords.find((x) => x.date === addDays(r.date, -7));
  const banksDay = state.bankAppEntries.filter((e) => e.date === r.date);
  const chainOk = !prev || toCents(prev.currentBalance) === toCents(r.yesterdayBalance);

  const cmpRow = (label, other, sub) => html`<li><div class="item" style="min-height:52px">
    <span class="item__main"><span class="item__title">${label}</span><span class="item__sub">${sub}</span></span>
    <span class="item__end">${other !== null && other !== undefined ? html`<span class="item__amount" style="font-size:var(--fs-14)">${money(other, { cur: false })}</span>${delta(r.cashSalesResult, other)}` : html`<span class="muted">—</span>`}</span>
  </div></li>`;

  const sheet = openSheet({
    title: fmtDate(r.date, { weekday: true }),
    body: html`
      <div class="stack">
        ${!chainOk ? html`<div class="notice notice--warn">${icon('alert')}<span>${t('warn.chainMismatch', { date: fmtDate(prev.date), amount: formatAmount(prev.currentBalance) })}</span></div>` : ''}
        <div class="panel">${equation(r)}</div>
        <section class="section">
          <div class="section__head"><h3 class="section__title">${t('f.expenses')}</h3><span class="section__note">${r.expenses.length}</span></div>
          ${r.expenses.length ? html`<div class="panel"><ul class="list">${r.expenses.map((e) => html`<li><div class="item" style="min-height:48px"><span class="item__main"><span class="item__title">${e.title || '—'}</span></span><span class="item__end">${money(e.amount, { cur: false })}</span></div></li>`)}</ul></div>` : html`<p class="muted" style="font-size:var(--fs-14)">${t('entry.noExpenses')}</p>`}
        </section>
        ${r.notes ? html`<section class="section"><h3 class="section__title">${t('f.notes')}</h3><p style="font-size:var(--fs-14);white-space:pre-wrap">${r.notes}</p></section>` : ''}
        <section class="section">
          <h3 class="section__title">${t('ledger.compare')}</h3>
          <div class="panel"><ul class="list">
            ${cmpRow(t('ledger.vsPrevDay'), prev?.cashSalesResult, prev ? fmtDate(prev.date, { weekday: true }) : '—')}
            ${cmpRow(t('ledger.vsMonthAvg'), monthAvg, fmtMonth(r.date.slice(0, 7)))}
            ${cmpRow(t('ledger.vsLastWeek'), lastWeek?.cashSalesResult, fmtDate(addDays(r.date, -7), { weekday: true }))}
          </ul></div>
        </section>
        ${banksDay.length ? html`<section class="section">
          <div class="section__head"><h3 class="section__title">${t('home.banks')}</h3><span class="section__note">${t('home.banksNote')}</span></div>
          <div class="panel"><ul class="list">${banksDay.map((e) => { const a = state.bankApps.find((x) => x.id === e.appId); return html`<li><div class="item" style="min-height:48px"><span class="dot" style="background:${a?.color || '#888'}"></span><span class="item__main"><span class="item__title">${appName(a) || e.appId}</span></span><span class="item__end">${money(e.type === 'out' ? -e.amount : e.amount, { cur: false })}</span></div></li>`; })}</ul></div>
        </section>` : ''}
        ${(r.history || []).length ? html`<section class="section">
          <h3 class="section__title">${t('entry.history')}</h3>
          <ul class="list panel">${[...r.history].reverse().map((h) => html`<li><div class="item" style="min-height:48px"><span class="item__main"><span class="item__title">${fmtDateTime(h.at)}</span><span class="item__sub">${t('f.result')}: ${formatAmount(h.cashSalesResult)}</span></span>${icon('history', 'icon muted')}</div></li>`)}</ul>
        </section>` : ''}
        <p class="muted" style="font-size:var(--fs-12)">${fmtDateTime(r.createdAt)}${r.updatedAt !== r.createdAt ? ' · ' + t('c.edit') + ' ' + fmtDateTime(r.updatedAt) : ''}</p>
      </div>`,
    foot: html`
      <button type="button" class="btn btn--danger-ghost" data-del>${icon('trash')}${t('c.delete')}</button>
      <a class="btn btn--primary" href="#/entry/${r.id}" data-close>${icon('edit')}${t('c.edit')}</a>`,
  });
  sheet.el.querySelector('[data-del]').addEventListener('click', async () => {
    const ok = await confirmDialog({ title: t('ledger.deleteTitle', { date: fmtDate(r.date) }), body: t('ledger.deleteBody'), confirm: t('c.delete'), danger: true });
    if (!ok) return;
    await deleteRecord(r.id);
    sheet.close();
    toast(t('ledger.deleted'));
  });
}

export function appName(a) {
  if (!a) return '';
  return getLang() === 'fr' ? a.nameFr || a.nameAr : a.nameAr || a.nameFr;
}

export function appMark(a) {
  const label = (a?.shortName || appName(a) || '?').replace(/\s+/g, '').slice(0, 2).toUpperCase();
  return html`<span class="app-mark" style="background:${a?.color || '#888'}" aria-hidden="true">${label}</span>`;
}

// ---------------- bank day entry sheet ----------------
export function openBankDaySheet({ date = today(), appId = null } = {}) {
  const apps = state.bankApps.filter((a) => !a.hidden || a.id === appId);
  let current = date;

  const body = () => {
    const existing = state.bankAppEntries.filter((e) => e.date === current);
    return html`<div class="stack">
      <p class="notice notice--info">${icon('info')}<span>${t('banks.subtitle')}</span></p>
      <label class="field"><span class="field__label">${t('f.date')}</span>
        <input class="input" type="date" name="date" value="${current}" max="${today()}" required /></label>
      <div class="stack-sm">
        ${apps.map((a) => {
          const ex = existing.filter((e) => e.appId === a.id);
          const exTotal = ex.reduce((s, e) => s + (e.type === 'out' ? -e.amount : e.amount), 0);
          return html`<div class="field" data-app="${a.id}">
            <div class="row" style="gap:10px">${appMark(a)}<span class="grow" style="font-weight:600;font-size:var(--fs-14)">${appName(a)}</span>
              ${ex.length ? html`<span class="field__hint">${t('banks.existing', { amount: formatAmount(exTotal) })}</span>` : ''}</div>
            <div class="money money--sm"><input class="input" inputmode="decimal" autocomplete="off" name="amt-${a.id}" aria-label="${appName(a)}" placeholder="0" /><span class="money__cur">${globalThis.__currency || 'MRU'}</span></div>
            <span class="field__error" hidden></span>
          </div>`;
        })}
      </div>
      <details><summary class="link" style="cursor:pointer">${t('banks.out')} / ${t('f.note')}</summary>
        <div class="stack-sm" style="margin-top:12px">
          <label class="field"><span class="field__label">${t('f.type')}</span>
            <select class="select" name="type"><option value="in">${t('banks.in')}</option><option value="out">${t('banks.out')}</option></select></label>
          <label class="field"><span class="field__label">${t('f.note')} <span class="field__hint">${t('c.optional')}</span></span><input class="input" name="note" maxlength="120" /></label>
        </div>
      </details>
    </div>`;
  };

  const sheet = openSheet({
    title: t('banks.record'),
    body: body(),
    foot: html`<button type="button" class="btn btn--ghost" data-close>${t('c.cancel')}</button><button type="button" class="btn btn--primary" data-save>${t('c.save')}</button>`,
  });
  if (appId) setTimeout(() => sheet.el.querySelector(`[name="amt-${appId}"]`)?.focus(), 60);
  sheet.el.addEventListener('change', (e) => {
    if (e.target.name === 'date' && e.target.value) {
      current = e.target.value;
      sheet.setBody(body());
    }
  });
  sheet.el.querySelector('[data-save]').addEventListener('click', async () => {
    const type = sheet.el.querySelector('[name=type]').value;
    const note = sheet.el.querySelector('[name=note]').value.trim();
    const dateVal = sheet.el.querySelector('[name=date]').value;
    if (!dateVal || dateVal > today()) return toast(t('err.futureDate'), { type: 'error' });
    const out = [];
    let bad = false;
    for (const wrap of $$('[data-app]', sheet.el)) {
      const input = wrap.querySelector('input');
      const err = wrap.querySelector('.field__error');
      const v = input.value.trim();
      err.hidden = true;
      input.removeAttribute('aria-invalid');
      if (!v) continue;
      const p = parseAmount(v);
      if (!p.ok || p.value === 0) {
        bad = true;
        err.hidden = false;
        err.textContent = t(p.ok ? 'err.zeroExpense' : p.error);
        input.setAttribute('aria-invalid', 'true');
        continue;
      }
      out.push({ date: dateVal, appId: wrap.dataset.app, amount: p.value, type, note });
    }
    if (bad) return;
    if (!out.length) return sheet.close();
    await saveBankEntries(out);
    sheet.close();
    toast(t('banks.saved'));
  });
}

export function openBankEntryEdit(entry) {
  const a = state.bankApps.find((x) => x.id === entry.appId);
  const sheet = openSheet({
    title: t('banks.entryEdit'),
    body: html`<div class="stack-sm">
      <div class="row">${appMark(a)}<b>${appName(a) || entry.appId}</b></div>
      <label class="field"><span class="field__label">${t('f.date')}</span><input class="input" type="date" name="date" value="${entry.date}" max="${today()}" /></label>
      <label class="field"><span class="field__label">${t('f.type')}</span><select class="select" name="type">
        <option value="in" ${entry.type !== 'out' ? raw('selected') : ''}>${t('banks.in')}</option>
        <option value="out" ${entry.type === 'out' ? raw('selected') : ''}>${t('banks.out')}</option></select></label>
      <div class="field"><span class="field__label">${t('f.amount')}</span><div class="money"><input class="input" name="amount" inputmode="decimal" value="${formatAmount(entry.amount)}" /><span class="money__cur">${globalThis.__currency}</span></div><span class="field__error" hidden></span></div>
      <label class="field"><span class="field__label">${t('f.note')}</span><input class="input" name="note" value="${entry.note || ''}" maxlength="120" /></label>
    </div>`,
    foot: html`<button type="button" class="btn btn--danger-ghost" data-del aria-label="${t('c.delete')}">${icon('trash')}</button><button type="button" class="btn btn--ghost" data-close>${t('c.cancel')}</button><button type="button" class="btn btn--primary" data-save>${t('c.save')}</button>`,
  });
  const q = (n) => sheet.el.querySelector(`[name=${n}]`);
  sheet.el.querySelector('[data-save]').addEventListener('click', async () => {
    const p = parseAmount(q('amount').value);
    const err = sheet.el.querySelector('.field__error');
    if (!p.ok || p.value === 0) { err.hidden = false; err.textContent = t(p.ok ? 'err.zeroExpense' : p.error); return; }
    if (!q('date').value || q('date').value > today()) { toast(t('err.futureDate'), { type: 'error' }); return; }
    await saveBankEntries([{ ...entry, date: q('date').value, type: q('type').value, amount: p.value, note: q('note').value.trim() }]);
    sheet.close();
    toast(t('set.saved'));
  });
  sheet.el.querySelector('[data-del]').addEventListener('click', async () => {
    const ok = await confirmDialog({ title: t('c.deleteQ'), body: `${appName(a)} · ${fmtDate(entry.date)} · ${formatAmount(entry.amount)}`, confirm: t('c.delete'), danger: true });
    if (!ok) return;
    await deleteBankEntry(entry.id);
    sheet.close();
  });
}

// ---------------- CSV ----------------
export function toCSV(rows) {
  const escCell = (v) => {
    const s = String(v ?? '');
    return /[",;\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  return '﻿' + rows.map((r) => r.map(escCell).join(';')).join('\r\n');
}

export function recordsCSV(records) {
  const head = [t('f.date'), t('f.previous'), t('f.current'), t('f.expenses'), t('f.result'), t('f.notes'), 'expenses_detail'];
  const rows = sortAsc(records).map((r) => [
    r.date, r.yesterdayBalance, r.currentBalance, r.totalExpenses, r.cashSalesResult, r.notes || '',
    r.expenses.map((e) => `${e.title || '-'}:${e.amount}`).join(' | '),
  ]);
  return toCSV([head, ...rows]);
}

export function emptyState({ icon: ic = 'ledger', title, body = '', action = '' }) {
  return html`<div class="empty"><div class="empty__mark">${icon(ic)}</div><h2>${title}</h2>${body ? html`<p>${body}</p>` : ''}${action}</div>`;
}

export { esc, weekday };
