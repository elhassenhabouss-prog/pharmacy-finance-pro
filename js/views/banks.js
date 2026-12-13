// Payment apps (v3.3): Bankily, Masrvi, Sedad… are ways customers pay for sales. Each app gets one
// collection per day; collections are added to cash sales to give the total. No in/out, no balances.

import { state, saveBankApp, deleteBankApp, reorderBankApps, subscribe } from '../data/store.js';
import { t, fmtDate, fmtMonth, getLang } from '../i18n.js';
import { html, render, on, money, raw } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { openSheet, confirmDialog, toast } from '../ui/overlay.js';
import { compressLogo, LOGO_TYPES } from '../ui/image.js';
import { mountChart } from '../ui/chart.js';
import { formatAmount, toCents } from '../core/money.js';
import { bankInRange, appRanking, lastCollectionDates, collectionIndex, stats } from '../core/collections.js';
import { monthKey, inRange, isISODate } from '../core/dates.js';
import { setTopbar } from '../app.js';
import { periodFor, periodRange, segmented, appName, appMark, openBankDaySheet, openBankEntryEdit, emptyState, dateLead, reviewTag } from './shared.js';
import { appRow } from './home.js';

const ui = { period: 'month', custom: {}, chosen: false, q: '', sort: 'amount', withData: false, review: false, dSort: 'date' };
const COLORS = ['#C27A12', '#1F6FA8', '#1E7A4C', '#8A5A2B', '#5B5BB5', '#A3417A', '#2F7F86', '#6B7A2E', '#B0412D', '#4F5B66'];

export function mount(ctx) {
  return ctx.params[0] ? mountDetail(ctx) : mountList(ctx);
}

function periodControls() {
  return html`${segmented([
    ['month', t('period.month')], ['lastMonth', t('period.lastMonth')], ['3m', t('period.3m')], ['year', t('period.year')], ['all', t('period.all')], ['custom', t('period.custom')],
  ], ui.period)}
  ${ui.period === 'custom' ? html`<div class="form-grid form-grid--2">
    <label class="field"><span class="field__label">${t('period.from')}</span><input class="input" type="date" data-from value="${periodRange('custom', ui.custom).from}" /></label>
    <label class="field"><span class="field__label">${t('period.to')}</span><input class="input" type="date" data-to value="${periodRange('custom', ui.custom).to}" /></label></div>` : ''}`;
}

const periodEvents = (root, draw) => [
  on(root, 'click', '[data-period]', (e, el) => { ui.period = el.dataset.period; ui.chosen = true; draw(); }),
  on(root, 'change', '[data-from],[data-to]', (e, el) => { if (isISODate(el.value)) { ui.custom[el.hasAttribute('data-from') ? 'from' : 'to'] = el.value; draw(); } }),
];

function mountList({ root, query }) {
  if (query.review) ui.review = true;
  if (!ui.chosen) {
    // Open on the latest period that actually has collections.
    const latest = state.bankAppEntries.reduce((m, e) => (e.date > m ? e.date : m), '');
    if (latest) ui.period = periodFor(latest);
  }
  setTopbar({
    title: t('banks.title'),
    actions: html`<button type="button" class="icon-btn" data-manage aria-label="${t('banks.manage')}">${icon('sliders')}</button>`,
  });
  const draw = (keepFocus) => {
    const { from, to } = periodRange(ui.period, ui.custom);
    const b = bankInRange(state.bankAppEntries, from, to);
    const allReview = collectionIndex(state.bankAppEntries).review;
    const lastDates = lastCollectionDates(state.bankAppEntries);
    let rows = appRanking(state.bankApps, b.byApp);
    const q = ui.q.trim().toLowerCase();
    if (q) rows = rows.filter((r) => [r.app.nameAr, r.app.nameFr, r.app.id].some((x) => String(x || '').toLowerCase().includes(q)));
    if (ui.withData) rows = rows.filter((r) => r.recorded);
    if (ui.sort === 'name') rows.sort((x, y) => appName(x.app).localeCompare(appName(y.app), getLang()));
    if (ui.sort === 'last') rows.sort((x, y) => (lastDates.get(y.app.id) || '').localeCompare(lastDates.get(x.app.id) || ''));
    if (ui.sort === 'amountAsc') rows.sort((x, y) => x.amount - y.amount);
    const daysAvg = stats([...b.byDate.values()]).avg;
    render(root, html`<div class="stack-md">
      <p class="notice notice--info">${icon('info')}<span>${t('banks.subtitle')}</span></p>
      ${allReview.length ? html`<div class="notice notice--warn">${icon('alert')}<div class="grow">${t('rv.banner', { n: allReview.length })}
        <button type="button" class="btn btn--quiet btn--sm" data-review>${ui.review ? t('c.less') : t('rv.open')}</button></div></div>` : ''}
      ${ui.review && allReview.length ? reviewList(allReview) : ''}
      <div class="stack-sm">${periodControls()}</div>
      <div class="panel panel--pad apps-total">
        <div class="apps-total__row"><span>${t('gt.bankTotal')}</span><b class="num t-bank">${money(b.total)}</b></div>
        <div class="apps-total__meta"><span>${t('banks.daysRec', { n: b.days })}</span>${daysAvg !== null ? html`<span>${t('banks.avgDay')}: <bdi dir="ltr">${formatAmount(Math.round(daysAvg))}</bdi></span>` : ''}</div>
        ${b.total > 0 ? html`<div class="sharebar" role="img" aria-label="${t('banks.share')}">${appRanking(state.bankApps, b.byApp).filter((r) => r.amount > 0).map((r) => html`<span title="${appName(r.app)}" style="width:${(r.share * 100).toFixed(2)}%;background:${r.app.color}"></span>`)}</div>` : ''}
      </div>
      <button type="button" class="btn btn--primary btn--lg" data-record>${icon('plus')}${t('banks.record')}</button>
      <div class="apps-tools">
        <label class="search"><span class="search__ico">${icon('search')}</span><input class="input" type="search" data-q value="${ui.q}" placeholder="${t('banks.search')}" aria-label="${t('banks.search')}" /></label>
        <select class="select" data-sort aria-label="${t('banks.sort')}">
          ${[['amount', 'banks.sortAmount'], ['amountAsc', 'banks.sortAmountAsc'], ['last', 'banks.sortLast'], ['name', 'banks.sortName']].map(([v, k]) => html`<option value="${v}" ${ui.sort === v ? raw('selected') : ''}>${t(k)}</option>`)}
        </select>
        <label class="check"><input type="checkbox" data-withdata ${ui.withData ? raw('checked') : ''} /><span>${t('banks.withData')}</span></label>
      </div>
      ${state.bankApps.length ? (rows.length ? html`<div class="panel panel--flush"><ul class="list">
        ${rows.map((r) => appRow(r, lastDates.get(r.app.id), { href: `#/banks/${encodeURIComponent(r.app.id)}` }))}
      </ul></div>` : html`<p class="muted" style="font-size:var(--fs-13)">${t('banks.noMatch')}</p>`)
      : emptyState({ icon: 'wallet', title: t('banks.noApps'), action: html`<button type="button" class="btn btn--primary" data-add-app>${icon('plus')}${t('banks.add')}</button>` })}
    </div>`);
    if (keepFocus) { const i = root.querySelector('[data-q]'); i?.focus(); i?.setSelectionRange(i.value.length, i.value.length); }
  };
  draw();
  const offs = [
    ...periodEvents(root, draw),
    on(root, 'click', '[data-record]', () => openBankDaySheet({})),
    on(root, 'click', '[data-add-app]', () => openAppForm()),
    on(root, 'click', '[data-review]', () => { ui.review = !ui.review; draw(); }),
    on(root, 'click', '[data-rv]', (e, el) => { const x = state.bankAppEntries.find((y) => y.id === el.dataset.rv); if (x) openBankEntryEdit(x); }),
    on(root, 'input', '[data-q]', (e, el) => { ui.q = el.value; draw(true); }),
    on(root, 'change', '[data-sort]', (e, el) => { ui.sort = el.value; draw(); }),
    on(root, 'change', '[data-withdata]', (e, el) => { ui.withData = el.checked; draw(); }),
  ];
  const mb = document.querySelector('[data-manage]');
  const om = () => openManage();
  mb?.addEventListener('click', om);
  return () => { offs.forEach((f) => f()); mb?.removeEventListener('click', om); };
}

/** Entries from older versions whose meaning is unclear, or exact duplicates: not counted until reviewed. */
function reviewList(items) {
  return html`<section class="section"><div class="section__head"><h2 class="section__title">${t('rv.title')}</h2></div>
    <p class="field__hint">${t('rv.body')}</p>
    <div class="panel panel--flush"><ul class="list">${items.map(({ entry: e }) => {
      const a = state.bankApps.find((x) => x.id === e.appId);
      return html`<li><button type="button" class="item item--tight" data-rv="${e.id}">${appMark(a, { size: 'sm' })}
        <span class="item__main"><span class="item__title">${appName(a) || e.appId} ${reviewTag(e, collectionIndex(state.bankAppEntries).dupIds)}</span><span class="item__sub">${fmtDate(e.date, { weekday: true })}${e.note ? ' · ' + e.note : ''}</span></span>
        <span class="item__end"><span class="item__amount amt-sm muted">${formatAmount(e.amount)}</span></span></button></li>`;
    })}</ul></div></section>`;
}

function mountDetail({ root, params }) {
  const id = params[0];
  const app = state.bankApps.find((a) => a.id === id);
  if (!app) {
    setTopbar({ title: t('banks.title'), back: '#/banks' });
    render(root, emptyState({ icon: 'wallet', title: t('c.notFound') }));
    return;
  }
  setTopbar({
    title: appName(app),
    sub: t('banks.title'),
    back: '#/banks',
    actions: html`<button type="button" class="icon-btn" data-edit-app aria-label="${t('banks.editApp')}">${icon('edit')}</button>`,
  });
  let chart;
  const draw = () => {
    const { from, to } = periodRange(ui.period, ui.custom);
    const own = state.bankAppEntries.filter((e) => e.appId === id);
    const idx = collectionIndex(state.bankAppEntries);
    const all = bankInRange(state.bankAppEntries, from, to);
    const mine = all.byApp.get(id) || { amount: 0, count: 0, last: null };
    const share = all.total > 0 ? toCents(mine.amount) / toCents(all.total) : 0;
    const list = own.filter((e) => inRange(e.date, from, to));
    if (ui.dSort === 'amount') list.sort((a, b) => b.amount - a.amount);
    else if (ui.dSort === 'old') list.sort((a, b) => (a.date < b.date ? -1 : 1));
    else list.sort((a, b) => (a.date < b.date ? 1 : -1));
    const counted = list.filter((e) => !idx.review.some((r) => r.entry.id === e.id));
    const avg = stats(counted.map((e) => e.amount)).avg;
    // monthly totals for the chart (last 12 months with data)
    const byM = new Map();
    for (const e of own) if (!idx.review.some((r) => r.entry.id === e.id)) byM.set(monthKey(e.date), (byM.get(monthKey(e.date)) || 0) + toCents(e.amount));
    const months = [...byM].sort((a, b) => (a[0] < b[0] ? -1 : 1)).slice(-12).map(([key, c]) => ({ key, value: c / 100 }));
    const groups = new Map();
    if (ui.dSort === 'date' || ui.dSort === 'old') for (const e of list) { const k = monthKey(e.date); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(e); }
    const row = (e) => html`<li><button type="button" class="item item--tight" data-entry="${e.id}">
      ${dateLead(e.date)}
      <span class="item__main"><span class="item__title">${fmtDate(e.date, { weekday: true, year: ui.dSort === 'amount' })} ${reviewTag(e, idx.dupIds)}</span>${e.note ? html`<span class="item__sub">${e.note}</span>` : ''}</span>
      <span class="item__end"><span class="item__amount amt-sm num">${formatAmount(e.amount)}</span></span>
    </button></li>`;
    render(root, html`<div class="stack-md">
      <div class="app-head">${appMark(app, { size: 'xl' })}<div class="grow"><div class="app-head__name">${appName(app)}</div><div class="muted" style="font-size:var(--fs-12)">${t('home.banksNote')}</div></div></div>
      <div class="stack-sm">${periodControls()}</div>
      <div class="kv kv--4">
        <div class="kv__cell"><span class="kv__label">${t('banks.total')}</span><span class="kv__value t-bank">${money(mine.amount, { cur: false })}</span></div>
        <div class="kv__cell"><span class="kv__label">${t('banks.share')}</span><span class="kv__value num"><bdi dir="ltr">${(share * 100).toFixed(1)}%</bdi></span></div>
        <div class="kv__cell"><span class="kv__label">${t('banks.daysRecS')}</span><span class="kv__value num">${counted.length}</span></div>
        <div class="kv__cell"><span class="kv__label">${t('banks.avgDay')}</span><span class="kv__value">${avg !== null ? money(Math.round(avg), { cur: false }) : '—'}</span></div>
      </div>
      ${months.length > 1 ? html`<section class="section"><h2 class="section__title">${t('g.month')}</h2><div class="panel panel--pad"><div id="bank-chart"></div></div></section>` : ''}
      <button type="button" class="btn btn--primary" data-record>${icon('plus')}${t('home.addBank')}</button>
      ${list.length ? html`<div class="row row--between"><span class="section__title">${t('banks.history')}</span>
        <select class="select select--sm" data-dsort aria-label="${t('banks.sort')}">${[['date', 'banks.sortNew'], ['old', 'banks.sortOld'], ['amount', 'banks.sortAmount']].map(([v, k]) => html`<option value="${v}" ${ui.dSort === v ? raw('selected') : ''}>${t(k)}</option>`)}</select></div>` : ''}
      ${list.length ? (groups.size ? [...groups.entries()].map(([k, l]) => html`<section class="section">
        <div class="section__head"><h3 class="section__title">${fmtMonth(k)}</h3><span class="section__note num">${formatAmount(l.filter((e) => counted.includes(e)).reduce((s, e) => s + toCents(e.amount), 0) / 100)}</span></div>
        <div class="panel panel--flush"><ul class="list">${l.map(row)}</ul></div></section>`)
        : html`<div class="panel panel--flush"><ul class="list">${list.map(row)}</ul></div>`)
      : emptyState({ icon: 'wallet', title: t('banks.none') })}
    </div>`);
    chart?.destroy();
    const el = root.querySelector('#bank-chart');
    if (el) {
      chart = mountChart(el, {
        type: 'bar', height: 170,
        data: months.map((m) => ({ label: m.key, value: m.value })),
        xLabel: (d) => fmtMonth(d.label, getLang(), true).split(' ')[0],
        colors: () => app.color,
        tooltip: (d) => `${fmtMonth(d.label)}<b>${formatAmount(d.value)} ${globalThis.__currency}</b>`,
        ariaLabel: appName(app),
      });
    }
  };
  draw();
  const offs = [
    ...periodEvents(root, draw),
    on(root, 'click', '[data-record]', () => openBankDaySheet({ appId: id })),
    on(root, 'change', '[data-dsort]', (e, el) => { ui.dSort = el.value; draw(); }),
    on(root, 'click', '[data-entry]', (e, el) => {
      const entry = state.bankAppEntries.find((x) => x.id === el.dataset.entry);
      if (entry) openBankEntryEdit(entry);
    }),
  ];
  const eb = document.querySelector('[data-edit-app]');
  const oe = () => openAppForm(app);
  eb?.addEventListener('click', oe);
  return () => { offs.forEach((f) => f()); chart?.destroy(); eb?.removeEventListener('click', oe); };
}

// ---------------- management ----------------
function openManage() {
  const body = () => html`<div class="stack-sm">
    <div class="panel panel--flush"><ul class="list">${state.bankApps.map((a, i) => html`<li><div class="item">
      <button type="button" class="logo-hit" data-edit="${a.id}" aria-label="${t('logo.title')} · ${appName(a)}">${appMark(a)}</button>
      <span class="item__main"><span class="item__title">${appName(a)}</span><span class="item__sub">${a.hidden ? t('banks.hidden') : ''}</span></span>
      <button type="button" class="icon-btn" data-up="${a.id}" aria-label="${t('banks.moveUp')}" ${i === 0 ? raw('disabled style="opacity:.3"') : ''}>${icon('arrowUpDown')}</button>
      <button type="button" class="icon-btn" data-toggle="${a.id}" aria-label="${a.hidden ? t('banks.show') : t('banks.hide')}">${icon(a.hidden ? 'eyeOff' : 'eye')}</button>
      <button type="button" class="icon-btn" data-edit="${a.id}" aria-label="${t('c.edit')}">${icon('edit')}</button>
    </div></li>`)}</ul></div>
  </div>`;
  let unsub = null;
  const sheet = openSheet({
    title: t('banks.manage'),
    body: body(),
    foot: html`<button type="button" class="btn btn--primary" data-new>${icon('plus')}${t('banks.add')}</button>`,
    onClose: () => unsub?.(),
  });
  // keep the list current after an app is added, renamed or gets a new logo
  unsub = subscribe((what) => { if (what === 'bankApps' || what === 'all') sheet.setBody(body()); });
  sheet.el.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.new !== undefined) { openAppForm(); return; }
    if (b.dataset.up) {
      const ids = state.bankApps.map((a) => a.id);
      const i = ids.indexOf(b.dataset.up);
      if (i > 0) { [ids[i - 1], ids[i]] = [ids[i], ids[i - 1]]; await reorderBankApps(ids); sheet.setBody(body()); }
    }
    if (b.dataset.toggle) {
      const a = state.bankApps.find((x) => x.id === b.dataset.toggle);
      await saveBankApp({ ...a, hidden: !a.hidden });
      sheet.setBody(body());
    }
    if (b.dataset.edit) openAppForm(state.bankApps.find((x) => x.id === b.dataset.edit));
  });
}

function openAppForm(app = null) {
  const color = app?.color || COLORS[state.bankApps.length % COLORS.length];
  const sheet = openSheet({
    title: app ? t('banks.editApp') : t('banks.add'),
    body: html`<form class="stack-sm" novalidate>
      <div class="field"><span class="field__label">${t('logo.title')}</span>
        <div class="logo-pick" data-logo-box></div>
        <input type="file" accept="${LOGO_TYPES.join(',')},.png,.jpg,.jpeg,.webp" data-logo-file hidden />
      </div>
      <label class="field"><span class="field__label">${t('f.nameAr')}</span><input class="input" name="nameAr" value="${app?.nameAr || ''}" maxlength="40" required /></label>
      <label class="field"><span class="field__label">${t('f.nameFr')}</span><input class="input" name="nameFr" value="${app?.nameFr || ''}" maxlength="40" dir="ltr" /></label>
      <fieldset class="field" style="border:0;padding:0;margin:0"><legend class="field__label" style="margin-bottom:6px">${t('f.color')}</legend>
        <div class="color-swatches">${COLORS.map((c) => html`<label><input type="radio" name="color" value="${c}" ${c.toLowerCase() === color.toLowerCase() ? raw('checked') : ''} aria-label="${c}" /><span style="background:${c}"></span></label>`)}</div></fieldset>
      <span class="field__error" hidden></span>
    </form>`,
    foot: html`${app ? html`<button type="button" class="btn btn--danger-ghost" data-del aria-label="${t('c.delete')}">${icon('trash')}</button>` : ''}<button type="button" class="btn btn--ghost" data-close>${t('c.cancel')}</button><button type="button" class="btn btn--primary" data-save>${t('c.save')}</button>`,
  });
  const f = sheet.el.querySelector('form');
  const err = sheet.el.querySelector('.field__error');

  // ---- logo: picked, previewed, applied only on save
  let logo = app?.logo || null;
  let note = '';
  let noteErr = false;
  const box = sheet.el.querySelector('[data-logo-box]');
  const fileInput = sheet.el.querySelector('[data-logo-file]');
  const preview = () => {
    const current = { ...(app || {}), nameAr: f.nameAr.value || app?.nameAr || '?', nameFr: f.nameFr.value || app?.nameFr, color: f.querySelector('[name=color]:checked')?.value || color, logo };
    box.innerHTML = html`
      <span class="logo-pick__tile">${appMark(current, { size: 'xl' })}</span>
      <span class="logo-pick__side">
        <span class="logo-pick__row">${appMark(current)}<span class="logo-pick__name">${appName(current)}</span></span>
        <span class="logo-pick__actions">
          <button type="button" class="btn btn--ghost btn--sm" data-logo-pick>${icon('upload')}${logo ? t('logo.change') : t('logo.add')}</button>
          ${logo ? html`<button type="button" class="btn btn--quiet btn--sm" data-logo-rm>${icon('trash')}${t('logo.remove')}</button>` : ''}
        </span>
        <span class="field__hint ${noteErr ? 'field__hint--err' : ''}" role="status">${note || t('logo.hint')}</span>
      </span>`.value;
  };
  preview();
  f.addEventListener('input', (e) => { if (e.target.name === 'nameAr' || e.target.name === 'nameFr') preview(); });
  f.addEventListener('change', (e) => { if (e.target.name === 'color') preview(); });
  box.addEventListener('click', (e) => {
    if (e.target.closest('[data-logo-pick]')) fileInput.click();
    if (e.target.closest('[data-logo-rm]')) { logo = null; note = t('logo.removed'); noteErr = false; preview(); }
  });
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    note = t('logo.working'); noteErr = false; preview();
    try {
      const r = await compressLogo(file);
      logo = r.dataURL;
      note = t('logo.ready', { w: r.width, h: r.height, kb: Math.max(1, Math.round(r.bytes / 1024)) });
    } catch (ex) {
      note = t('logo.err.' + (ex.code || 'decode'));
      noteErr = true;
    }
    preview();
  });

  sheet.el.querySelector('[data-save]').addEventListener('click', async () => {
    const nameAr = f.nameAr.value.trim();
    const nameFr = f.nameFr.value.trim();
    if (!nameAr && !nameFr) { err.hidden = false; err.textContent = t('err.required'); f.nameAr.focus(); return; }
    const colorVal = f.querySelector('[name=color]:checked')?.value || color;
    const base = app || { id: slugId(nameFr || nameAr) };
    await saveBankApp({ ...base, nameAr: nameAr || nameFr, nameFr: nameFr || nameAr, color: colorVal, openingBalance: app?.openingBalance ?? null, logo });
    sheet.close();
    toast(t('set.saved'));
  });
  sheet.el.querySelector('[data-del]')?.addEventListener('click', async () => {
    const n = state.bankAppEntries.filter((e) => e.appId === app.id).length;
    const ok = await confirmDialog({ title: t('banks.deleteTitle', { name: appName(app) }), body: t('banks.deleteBody', { n }), confirm: t('c.delete'), danger: true });
    if (!ok) return;
    await deleteBankApp(app.id);
    sheet.close();
    if (location.hash.startsWith('#/banks/')) location.hash = '#/banks';
  });
}

function slugId(name) {
  const base = String(name).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'app';
  let id = base;
  let i = 2;
  while (state.bankApps.some((a) => a.id === id)) id = `${base}-${i++}`;
  return id;
}
