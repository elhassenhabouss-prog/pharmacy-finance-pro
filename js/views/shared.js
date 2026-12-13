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
import { dayFigures, previousDay, periodFigures, collectionIndex, bankForDate, reviewReason } from '../core/collections.js';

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

/** A recorded day: total collections first, then cash · apps · expenses and the change vs the previous recorded day. */
export function recordRow(r, { prev = null, showMonth = false } = {}) {
  const d = dayFigures(r, state.bankAppEntries);
  const p = prev ? dayFigures(prev, state.bankAppEntries) : null;
  return html`<li><button type="button" class="item item--day" data-day="${r.id}">
    ${dateLead(r.date)}
    <span class="item__main">
      <span class="item__title">${fmtDate(r.date, { weekday: true, year: showMonth })}</span>
      <span class="dsplit">
        <span title="${t('gt.cash')}"><i class="bg-cash"></i><bdi dir="ltr" class="${d.cash < 0 ? 'neg' : ''}">${formatAmount(d.cash)}</bdi></span>
        <span title="${t('gt.bank')}"><i class="bg-bank"></i>${d.bankRecorded ? html`<bdi dir="ltr">${formatAmount(d.bank)}</bdi>` : html`<em>${t('col.notRecordedS')}</em>`}</span>
        <span title="${t('f.expenses')}"><i class="bg-exp"></i><bdi dir="ltr">${formatAmount(d.expenses)}</bdi></span>
      </span>
    </span>
    <span class="item__end">
      <span class="item__amount">${money(d.total, { cur: false, cls: d.total < 0 ? 'neg' : '' })}</span>
      ${p ? delta(d.total, p.total) : ''}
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
/** PDF of one day, built with the same report engine as the Reports screen. */
export async function dayPdf(date, btn) {
  const [{ paginate }, { financialReport, fileName }, { exportPages }] = await Promise.all([
    import('../report/engine.js'), import('../report/docs.js'), import('../report/viewer.js'),
  ]);
  const lang = getLang();
  const pages = await paginate(financialReport({ type: 'daily', from: date, to: date, lang, banks: true, expenses: true }));
  await exportPages(pages, { mode: 'pdf', filename: fileName('report', 'daily', date, lang), title: t('rep.daily'), btn });
}

export function openDayDetail(id) {
  const r = state.dailyRecords.find((x) => x.id === id);
  if (!r) return;
  const entries = state.bankAppEntries;
  const d = dayFigures(r, entries);
  const prev = previousDay(state.dailyRecords, entries, r.date);
  const prevRec = previousRecord(state.dailyRecords, r.date);
  const month = periodFigures(state.dailyRecords, entries, startOfMonth(r.date), endOfMonth(r.date));
  const lastWeekRec = state.dailyRecords.find((x) => x.date === addDays(r.date, -7));
  const lastWeek = lastWeekRec ? dayFigures(lastWeekRec, entries) : null;
  const review = collectionIndex(entries).review.filter((x) => x.entry.date === r.date);
  const chainOk = !prevRec || toCents(prevRec.currentBalance) === toCents(r.yesterdayBalance);
  const recorded = new Map(d.apps.map((a) => [a.appId, a]));
  const appsShown = [...state.bankApps.filter((a) => recorded.has(a.id)), ...d.apps.filter((a) => !state.bankApps.some((x) => x.id === a.appId)).map((a) => ({ id: a.appId, nameAr: a.appId, nameFr: a.appId, color: '#888' }))];
  const missing = state.bankApps.filter((a) => !a.hidden && !recorded.has(a.id));

  const cmpRow = (label, other, sub) => html`<li><div class="item item--tight">
    <span class="item__main"><span class="item__title">${label}</span><span class="item__sub">${sub}</span></span>
    <span class="item__end">${other !== null && other !== undefined ? html`<span class="item__amount amt-sm">${money(other, { cur: false })}</span>${delta(d.total, other)}` : html`<span class="muted">—</span>`}</span>
  </div></li>`;

  const sheet = openSheet({
    title: fmtDate(r.date, { weekday: true }),
    body: html`
      <div class="stack-md">
        ${!chainOk ? html`<div class="notice notice--warn">${icon('alert')}<span>${t('warn.chainMismatch', { date: fmtDate(prevRec.date), amount: formatAmount(prevRec.currentBalance) })}</span></div>` : ''}
        ${totalCard(d)}
        <section class="section">
          <h3 class="section__title">${t('home.cashbox')}</h3>
          ${cashBox(r)}
        </section>
        <section class="section">
          <div class="section__head"><h3 class="section__title">${t('banks.title')}</h3>
            <button type="button" class="link link-btn" data-edit-apps>${icon('edit')}${t('col.editDay')}</button></div>
          <div class="panel panel--flush"><ul class="list">
            ${appsShown.map((a) => html`<li><div class="item item--tight">${appMark(a, { size: 'sm' })}<span class="item__main"><span class="item__title">${appName(a)}</span></span><span class="item__end"><span class="item__amount amt-sm t-bank">${formatAmount(recorded.get(a.id).amount)}</span></span></div></li>`)}
            ${!appsShown.length ? html`<li><div class="item item--tight"><span class="item__main"><span class="item__sub">${t('col.noneDay')}</span></span></div></li>` : ''}
            <li><div class="item item--tight item--total"><span class="item__main"><span class="item__title">${t('gt.bankTotal')}</span></span><span class="item__end"><span class="item__amount">${d.bankRecorded ? money(d.bank, { cur: false }) : html`<span class="muted">${t('col.notRecorded')}</span>`}</span></span></div></li>
          </ul></div>
          ${missing.length && d.bankRecorded ? html`<p class="field__hint">${t('col.missing', { list: missing.map(appName).join('، ') })}</p>` : ''}
          ${review.length ? html`<div class="notice notice--warn">${icon('alert')}<div class="grow">${t('rv.dayNote', { n: review.length })} <a href="#/banks?review=1" class="link" data-close>${t('rv.open')}</a></div></div>` : ''}
        </section>
        <section class="section">
          <div class="section__head"><h3 class="section__title">${t('f.expenses')}</h3><span class="section__note">${r.expenses.length}</span></div>
          ${r.expenses.length ? html`<div class="panel panel--flush"><ul class="list">${r.expenses.map((e) => html`<li><div class="item item--tight"><span class="item__main"><span class="item__title">${e.title || '—'}</span></span><span class="item__end amt-sm t-exp">${formatAmount(e.amount)}</span></div></li>`)}</ul></div>` : html`<p class="muted" style="font-size:var(--fs-13)">${t('entry.noExpenses')}</p>`}
        </section>
        ${r.notes ? html`<section class="section"><h3 class="section__title">${t('f.notes')}</h3><p class="note-text">${r.notes}</p></section>` : ''}
        <section class="section">
          <h3 class="section__title">${t('ledger.compare')} · ${t('gt.title')}</h3>
          <div class="panel panel--flush"><ul class="list">
            ${cmpRow(t('ledger.vsPrevDay'), prev?.total, prev ? fmtDate(prev.date, { weekday: true }) : '—')}
            ${cmpRow(t('ledger.vsMonthAvg'), month.avgTotal === null ? null : Math.round(month.avgTotal), fmtMonth(r.date.slice(0, 7)))}
            ${cmpRow(t('ledger.vsLastWeek'), lastWeek?.total, fmtDate(addDays(r.date, -7), { weekday: true }))}
          </ul></div>
        </section>
        ${(r.history || []).length ? html`<section class="section">
          <h3 class="section__title">${t('entry.history')}</h3>
          <ul class="list panel">${[...r.history].reverse().map((h) => html`<li><div class="item item--tight"><span class="item__main"><span class="item__title">${fmtDateTime(h.at)}</span><span class="item__sub">${t('gt.cash')}: ${formatAmount(h.cashSalesResult)}</span></span>${icon('history', 'icon muted')}</div></li>`)}</ul>
        </section>` : ''}
        <p class="muted" style="font-size:var(--fs-12)">${fmtDateTime(r.createdAt)}${r.updatedAt !== r.createdAt ? ' · ' + t('c.edit') + ' ' + fmtDateTime(r.updatedAt) : ''}</p>
      </div>`,
    foot: html`
      <button type="button" class="btn btn--danger-ghost" data-del aria-label="${t('c.delete')}">${icon('trash')}</button>
      <button type="button" class="btn btn--ghost" data-pdf>${icon('download')}PDF</button>
      <a class="btn btn--primary" href="#/entry/${r.id}" data-close>${icon('edit')}${t('c.edit')}</a>`,
  });
  sheet.el.querySelector('[data-del]').addEventListener('click', async () => {
    const ok = await confirmDialog({ title: t('ledger.deleteTitle', { date: fmtDate(r.date) }), body: t('ledger.deleteBody2'), confirm: t('c.delete'), danger: true });
    if (!ok) return;
    await deleteRecord(r.id);
    sheet.close();
    toast(t('ledger.deleted'));
  });
  sheet.el.querySelector('[data-pdf]').addEventListener('click', (e) => dayPdf(r.date, e.currentTarget));
  sheet.el.querySelector('[data-edit-apps]').addEventListener('click', () => { sheet.close(); openBankDaySheet({ date: r.date }); });
}

/** Total collections card used in the day detail (same layout family as the home hero). */
export function totalCard(d) {
  const pos = Math.max(0, d.cash) + Math.max(0, d.bank);
  const cs = pos ? (Math.max(0, d.cash) / pos) * 100 : 0;
  const bs = pos ? 100 - cs : 0;
  return html`<div class="panel panel--pad tc">
    <div class="tc__head"><span class="tc__label">${t('gt.title')}</span>${d.bankRecorded ? '' : html`<span class="badge badge--pending">${t('col.appsPending')}</span>`}</div>
    <div class="tc__amount amount num ${d.total < 0 ? 'neg' : ''}">${formatAmount(d.total)}<span class="cur">${globalThis.__currency}</span></div>
    <div class="split">
      <div class="split__c"><span><i class="bg-cash"></i>${t('gt.cash')}<bdi dir="ltr" class="split__pct">${pos ? cs.toFixed(0) + '%' : ''}</bdi></span><b class="num ${d.cash < 0 ? 'neg' : ''}">${formatAmount(d.cash)}</b></div>
      <div class="split__c"><span><i class="bg-bank"></i>${t('gt.bank')}<bdi dir="ltr" class="split__pct">${pos ? bs.toFixed(0) + '%' : ''}</bdi></span><b class="num">${d.bankRecorded ? formatAmount(d.bank) : '—'}</b></div>
    </div>
    ${pos ? html`<div class="gt__bar" role="img" aria-label="${t('gt.dist')}"><span class="bg-cash" style="width:${cs.toFixed(2)}%"></span><span class="bg-bank" style="width:${bs.toFixed(2)}%"></span></div>` : ''}
  </div>`;
}

/** Cash box, shown once: current, previous, expenses and the cash sales result. */
export function cashBox(r) {
  return html`<div class="panel cashbox" aria-label="${t('f.equation')}">
    <div class="cashbox__c"><span>${t('f.current')}</span><b class="num">${formatAmount(r.currentBalance)}</b></div>
    <div class="cashbox__c"><span>${t('f.previousShort')}</span><b class="num">${formatAmount(r.yesterdayBalance)}</b></div>
    <div class="cashbox__c"><span>${t('f.expenses')}</span><b class="num t-exp">${formatAmount(r.totalExpenses)}</b></div>
    <div class="cashbox__c cashbox__c--res"><span>${t('gt.cash')}</span><b class="num ${r.cashSalesResult < 0 ? 'neg' : 't-cash'}">${formatAmount(r.cashSalesResult)}</b></div>
    <p class="cashbox__eq">${t('f.equation2')}</p>
  </div>`;
}

export function appName(a) {
  if (!a) return '';
  return getLang() === 'fr' ? a.nameFr || a.nameAr : a.nameAr || a.nameFr;
}

/** App icon: the user's logo when there is one, otherwise the coloured initials tile. */
export function appMark(a, { size = '' } = {}) {
  const cls = 'app-mark' + (size ? ' app-mark--' + size : '');
  if (a?.logo) return html`<span class="${cls} app-mark--logo" aria-hidden="true"><img src="${a.logo}" alt="" decoding="async" /></span>`;
  const label = (a?.shortName || appName(a) || '?').replace(/\s+/g, '').slice(0, 2).toUpperCase();
  return html`<span class="${cls}" style="background:${a?.color || '#888'}" aria-hidden="true">${label}</span>`;
}

// ---------------- app collections: record (one or several apps), edit, review ----------------
// One collection per app per day. Recording again for the same app and day edits it: nothing is
// ever added twice. An empty field means "not recorded"; 0 means "recorded, nothing collected".

function collectionsOf(date, appId) {
  return bankForDate(state.bankAppEntries, date).apps.find((a) => a.appId === appId)?.entries || [];
}

/**
 * Record app collections. Without appId: every visible app at once for a date.
 * With appId: the simple form (app, amount, date, note).
 */
export function openBankDaySheet({ date = today(), appId = null } = {}) {
  const single = !!appId;
  let current = date;
  let chosen = appId;
  const appsAll = () => state.bankApps.filter((a) => !a.hidden || a.id === chosen);

  const amountRow = (a) => {
    const ex = collectionsOf(current, a.id);
    const multi = ex.length > 1;
    const val = ex.length === 1 ? formatAmount(ex[0].amount) : '';
    return html`<div class="colrow" data-app="${a.id}" data-had="${ex.length}">
      <label class="colrow__name" for="amt-${a.id}">${appMark(a)}<span>${appName(a)}</span></label>
      <div class="money money--sm colrow__amt"><input class="input" id="amt-${a.id}" inputmode="decimal" autocomplete="off" name="amt-${a.id}" value="${val}" placeholder="${t('col.notRecorded')}" ${multi ? raw('disabled') : ''} /><span class="money__cur">${globalThis.__currency || 'MRU'}</span></div>
      ${multi ? html`<span class="field__hint colrow__hint">${t('col.multi', { amount: formatAmount(ex.reduce((s, e) => s + e.amount, 0)) })}</span>` : ''}
      <span class="field__error colrow__hint" hidden></span>
    </div>`;
  };

  const body = () => {
    const apps = appsAll();
    const exNote = single ? collectionsOf(current, chosen)[0]?.note || '' : '';
    return html`<div class="stack-sm">
      <p class="notice notice--info">${icon('info')}<span>${t('banks.subtitle')}</span></p>
      ${single ? html`<label class="field"><span class="field__label">${t('col.app')}</span>
        <select class="select" name="app">${state.bankApps.filter((a) => !a.hidden || a.id === chosen).map((a) => html`<option value="${a.id}" ${a.id === chosen ? raw('selected') : ''}>${appName(a)}</option>`)}</select></label>` : ''}
      <label class="field"><span class="field__label">${t('f.date')}</span>
        <input class="input" type="date" name="date" value="${current}" max="${today()}" required /></label>
      <div class="colrows">${(single ? apps.filter((a) => a.id === chosen) : apps).map(amountRow)}</div>
      <span class="field__hint">${t('col.hint')}</span>
      <label class="field"><span class="field__label">${t('f.note')} <span class="field__hint">${t('c.optional')}</span></span><input class="input" name="note" maxlength="120" value="${exNote}" /></label>
    </div>`;
  };

  const sheet = openSheet({
    title: single ? t('home.addBank') : t('banks.record'),
    body: body(),
    foot: html`<button type="button" class="btn btn--ghost" data-close>${t('c.cancel')}</button><button type="button" class="btn btn--primary" data-save>${t('c.save')}</button>`,
  });
  setTimeout(() => sheet.el.querySelector('.colrow input:not([disabled])')?.focus(), 60);
  sheet.el.addEventListener('change', (e) => {
    if (e.target.name === 'date' && e.target.value) { current = e.target.value; sheet.setBody(body()); }
    if (e.target.name === 'app') { chosen = e.target.value; sheet.setBody(body()); }
  });
  sheet.el.querySelector('[data-save]').addEventListener('click', async () => {
    const dateVal = sheet.el.querySelector('[name=date]').value;
    if (!dateVal || dateVal > today()) return toast(t('err.futureDate'), { type: 'error' });
    const note = sheet.el.querySelector('[name=note]').value.trim();
    const save = [];
    const del = [];
    let bad = false;
    for (const row of $$('[data-app]', sheet.el)) {
      const input = row.querySelector('input');
      if (input.disabled) continue;
      const err = row.querySelector('.field__error');
      err.hidden = true;
      input.removeAttribute('aria-invalid');
      const ex = collectionsOf(dateVal, row.dataset.app);
      const v = input.value.trim();
      if (!v) { if (ex.length === 1) del.push(ex[0]); continue; }
      const p = parseAmount(v);
      if (!p.ok) { bad = true; err.hidden = false; err.textContent = t(p.error); input.setAttribute('aria-invalid', 'true'); continue; }
      if (ex.length === 1) {
        if (toCents(ex[0].amount) !== toCents(p.value) || (single && (ex[0].note || '') !== note)) save.push({ ...ex[0], amount: p.value, note: single ? note : ex[0].note || note });
      } else if (!ex.length) {
        save.push({ date: dateVal, appId: row.dataset.app, amount: p.value, type: 'in', kind: 'sale', note });
      }
    }
    if (bad) return;
    if (del.length) {
      const names = del.map((e) => `${appName(state.bankApps.find((a) => a.id === e.appId)) || e.appId} (${formatAmount(e.amount)})`).join('، ');
      const ok = await confirmDialog({ title: t('col.clearTitle'), body: t('col.clearBody', { list: names, date: fmtDate(dateVal) }), confirm: t('c.delete'), danger: true });
      if (!ok) return;
    }
    if (save.length) await saveBankEntries(save);
    for (const e of del) await deleteBankEntry(e.id);
    sheet.close();
    toast(save.length || del.length ? t('banks.saved') : t('col.nothing'));
  });
}

export function openBankEntryEdit(entry) {
  const a = state.bankApps.find((x) => x.id === entry.appId);
  const idx = collectionIndex(state.bankAppEntries);
  const reason = reviewReason(entry, idx.dupIds);
  const sheet = openSheet({
    title: reason ? t('rv.title1') : t('banks.entryEdit'),
    body: html`<div class="stack-sm">
      <div class="row">${appMark(a)}<b>${appName(a) || entry.appId}</b></div>
      ${reason ? html`<div class="notice notice--warn">${icon('alert')}<div class="stack-sm"><span><b>${t('bk.' + (reason === 'duplicate' ? 'dup' : reason))}</b> · ${t('rv.why.' + (reason === 'duplicate' ? 'dup' : 'old'))}</span>
        <span class="muted">${t('rv.what')}</span></div></div>` : ''}
      <label class="field"><span class="field__label">${t('f.date')}</span><input class="input" type="date" name="date" value="${entry.date}" max="${today()}" /></label>
      <div class="field"><span class="field__label">${t('col.amount')}</span><div class="money"><input class="input" name="amount" inputmode="decimal" value="${formatAmount(entry.amount)}" /><span class="money__cur">${globalThis.__currency}</span></div><span class="field__error" hidden></span></div>
      <label class="field"><span class="field__label">${t('f.note')}</span><input class="input" name="note" value="${entry.note || ''}" maxlength="120" /></label>
    </div>`,
    foot: html`<button type="button" class="btn btn--danger-ghost" data-del aria-label="${t('c.delete')}">${icon('trash')}</button><button type="button" class="btn btn--ghost" data-close>${t('c.cancel')}</button><button type="button" class="btn btn--primary" data-save>${reason ? t('rv.accept') : t('c.save')}</button>`,
  });
  const q = (n) => sheet.el.querySelector(`[name=${n}]`);
  sheet.el.querySelector('[data-save]').addEventListener('click', async () => {
    const p = parseAmount(q('amount').value);
    const err = sheet.el.querySelector('.field__error');
    if (!p.ok) { err.hidden = false; err.textContent = t(p.error); return; }
    const date = q('date').value;
    if (!date || date > today()) { toast(t('err.futureDate'), { type: 'error' }); return; }
    // one collection per app and day: never create a second one by moving or accepting an entry
    const clash = collectionsOf(date, entry.appId).filter((x) => x.id !== entry.id);
    if (clash.length && reason !== 'duplicate') { err.hidden = false; err.textContent = t('col.dateTaken', { amount: formatAmount(clash[0].amount) }); return; }
    if (clash.length && reason === 'duplicate' && !(await confirmDialog({ title: t('rv.accept'), body: t('rv.dupConfirm', { amount: formatAmount(clash[0].amount) }), confirm: t('rv.accept') }))) return;
    const next = { ...entry, date, amount: p.value, note: q('note').value.trim() };
    if (reason) Object.assign(next, { type: 'in', kind: 'sale', notDuplicate: reason === 'duplicate' ? true : !!entry.notDuplicate });
    await saveBankEntries([next]);
    sheet.close();
    toast(t('set.saved'));
  });
  sheet.el.querySelector('[data-del]').addEventListener('click', async () => {
    const ok = await confirmDialog({ title: t('c.deleteQ'), body: `${appName(a) || entry.appId} · ${fmtDate(entry.date)} · ${formatAmount(entry.amount)}`, confirm: t('c.delete'), danger: true });
    if (!ok) return;
    await deleteBankEntry(entry.id);
    sheet.close();
  });
}

// ---------------- total collections panel (period) ----------------
/** p: periodFigures() result, or { cash, bank, total }. */
export function grandPanel(p, { month = null, monthLabel = '', compact = false } = {}) {
  const pos = Math.max(0, p.cash) + Math.max(0, p.bank);
  const cs = pos ? (Math.max(0, p.cash) / pos) * 100 : 0;
  const bs = pos ? 100 - cs : 0;
  const pct = (v) => html`<bdi dir="ltr" class="split__pct">${v.toFixed(0)}%</bdi>`;
  const rv = p.review?.length || 0;
  return html`<div class="panel panel--pad gt">
    <div class="gt__row"><span class="gt__label" style="font-weight:600;color:var(--ink)">${t('gt.title')}</span><span class="gt__value gt__total ${p.total < 0 ? 'neg' : ''}">${money(p.total)}</span></div>
    <div class="gt__row"><span class="gt__label"><i class="bg-cash"></i>${t('gt.cash')} ${pos ? pct(cs) : ''}</span><span class="gt__value t-cash ${p.cash < 0 ? 'neg' : ''}">${formatAmount(p.cash)}</span></div>
    <div class="gt__row"><span class="gt__label"><i class="bg-bank"></i>${t('gt.bank')} ${pos ? pct(bs) : ''}</span><span class="gt__value t-bank">${formatAmount(p.bank)}</span></div>
    ${pos ? html`<div class="gt__bar" role="img" aria-label="${t('gt.dist')}"><span class="bg-cash" style="width:${cs.toFixed(2)}%"></span><span class="bg-bank" style="width:${bs.toFixed(2)}%"></span></div>` : ''}
    ${month ? html`<div class="gt__row"><span class="gt__label">${monthLabel}</span><span class="gt__value">${money(month.total, { cur: false })}</span></div>` : ''}
    ${rv ? html`<a class="gt__warn" href="#/banks?review=1">${icon('alert')}${t('rv.badge', { n: rv })}</a>` : ''}
    ${compact ? '' : html`<span class="gt__note">${t('gt.note')}</span>`}
  </div>`;
}

export function reviewTag(entry, dupIds) {
  const r = reviewReason(entry, dupIds);
  if (!r) return '';
  return html`<span class="tag tag--warn">${t('bk.' + (r === 'duplicate' ? 'dup' : r))}</span>`;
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
