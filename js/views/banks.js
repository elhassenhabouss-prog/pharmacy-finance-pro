// Bank applications: separate from the cash box.

import { state, saveBankApp, deleteBankApp, reorderBankApps, subscribe } from '../data/store.js';
import { t, fmtDate, fmtMonth, getLang } from '../i18n.js';
import { html, render, on, money, raw } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { openSheet, confirmDialog, toast } from '../ui/overlay.js';
import { compressLogo, LOGO_TYPES } from '../ui/image.js';
import { mountChart } from '../ui/chart.js';
import { formatAmount, parseAmount } from '../core/money.js';
import { bankTotals, bankBalance, bankByMonth, bankEntryType, bankEligible, duplicateBankIds } from '../core/ledgers.js';
import { monthKey, inRange } from '../core/dates.js';
import { setTopbar } from '../app.js';
import { periodFor, periodRange, segmented, appName, appMark, openBankDaySheet, openBankEntryEdit, emptyState, dateLead, kindTag } from './shared.js';

const ui = { period: 'month', chosen: false };
const COLORS = ['#C27A12', '#1F6FA8', '#1E7A4C', '#8A5A2B', '#5B5BB5', '#A3417A', '#2F7F86', '#6B7A2E', '#B0412D', '#4F5B66'];

export function mount(ctx) {
  return ctx.params[0] ? mountDetail(ctx) : mountList(ctx);
}

function periodSeg() {
  return segmented([
    ['month', t('period.month')], ['lastMonth', t('period.lastMonth')], ['3m', t('period.3m')], ['year', t('period.year')], ['all', t('period.all')],
  ], ui.period);
}

function mountList({ root }) {
  if (!ui.chosen) {
    // Open on the latest period that actually has movements.
    const latest = state.bankAppEntries.reduce((m, e) => (e.date > m ? e.date : m), '');
    if (latest) ui.period = periodFor(latest);
  }
  setTopbar({
    title: t('banks.title'),
    actions: html`<button type="button" class="icon-btn" data-manage aria-label="${t('banks.manage')}">${icon('sliders')}</button>`,
  });
  const draw = () => {
    const { from, to } = periodRange(ui.period);
    const apps = state.bankApps;
    const visible = apps.filter((a) => !a.hidden);
    const tot = bankTotals(state.bankAppEntries, visible, from, to);
    const el = bankEligible(state.bankAppEntries, from, to);
    render(root, html`<div class="stack">
      <p class="notice notice--info">${icon('info')}<span>${t('banks.subtitle')}</span></p>
      ${periodSeg()}
      <div class="panel gt">
        <div class="gt__row"><span class="gt__label" style="font-weight:600;color:var(--ink)"><i class="bg-bank"></i>${t('gt.bank')}</span><span class="gt__value t-bank" style="font-size:var(--fs-18)">${money(el.eligible)}</span></div>
        ${el.excluded ? html`<div class="gt__row"><span class="gt__label">${t('gt.excluded')}</span><span class="gt__value muted">${formatAmount(el.excluded)}</span></div><span class="gt__note">${t('gt.excludedHint')}</span>` : ''}
        ${el.duplicateCount ? html`<span class="gt__warn">${icon('alert')}${t('gt.dupWarn', { n: el.duplicateCount })}</span>` : ''}
      </div>
      <div class="kv kv--4">
        <div class="kv__cell"><span class="kv__label">${t('banks.in')}</span><span class="kv__value">${money(tot.in, { cur: false })}</span></div>
        <div class="kv__cell"><span class="kv__label">${t('banks.out')}</span><span class="kv__value">${money(tot.out, { cur: false })}</span></div>
        <div class="kv__cell"><span class="kv__label">${t('banks.net')}</span><span class="kv__value">${money(tot.net, { cur: false })}</span></div>
        <div class="kv__cell"><span class="kv__label">${t('banks.entries')}</span><span class="kv__value num">${tot.count}</span></div>
      </div>
      ${tot.in > 0 ? html`<div class="sharebar" role="img" aria-label="${t('banks.share')}">${tot.rows.filter((r) => r.in > 0).map((r) => html`<span title="${appName(r.app)}" style="width:${(r.share * 100).toFixed(2)}%;background:${r.app.color}"></span>`)}</div>` : ''}
      <button type="button" class="btn btn--primary btn--lg" data-record>${icon('plus')}${t('banks.record')}</button>
      ${visible.length ? html`<div class="panel panel--flush"><ul class="list">
        ${tot.rows.map((r) => {
          const bal = bankBalance(r.app, state.bankAppEntries);
          return html`<li><a class="item" href="#/banks/${encodeURIComponent(r.app.id)}">
            ${appMark(r.app)}
            <span class="item__main"><span class="item__title">${appName(r.app)}</span>
              <span class="item__sub">${r.count ? `${r.count} · ${t('banks.lastEntry')} ${fmtDate(r.last.date, { year: false })}` : t('banks.none')}${bal !== null ? ` · ${t('banks.balance')} ${formatAmount(bal)}` : ''}</span></span>
            <span class="item__end"><span class="item__amount">${money(r.net, { cur: false })}</span><span class="item__sub num">${tot.in ? Math.round(r.share * 100) + '%' : ''}</span></span>
            ${icon('chevron', 'chev')}
          </a></li>`;
        })}
      </ul></div>` : emptyState({ icon: 'bank', title: t('banks.noApps'), action: html`<button type="button" class="btn btn--primary" data-add-app>${icon('plus')}${t('banks.add')}</button>` })}
      ${apps.some((a) => a.hidden) ? html`<p class="muted" style="font-size:var(--fs-12)">${apps.filter((a) => a.hidden).map(appName).join('، ')} — ${t('banks.hidden')}</p>` : ''}
    </div>`);
  };
  draw();
  const offs = [
    on(root, 'click', '[data-period]', (e, el) => { ui.period = el.dataset.period; ui.chosen = true; draw(); }),
    on(root, 'click', '[data-record]', () => openBankDaySheet({})),
    on(root, 'click', '[data-add-app]', () => openAppForm()),
  ];
  const mb = document.querySelector('[data-manage]');
  const om = () => openManage();
  mb?.addEventListener('click', om);
  return () => { offs.forEach((f) => f()); mb?.removeEventListener('click', om); };
}

function mountDetail({ root, params }) {
  const id = params[0];
  const app = state.bankApps.find((a) => a.id === id);
  if (!app) {
    setTopbar({ title: t('banks.title'), back: '#/banks' });
    render(root, emptyState({ icon: 'bank', title: t('c.notFound') }));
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
    const { from, to } = periodRange(ui.period);
    const entries = state.bankAppEntries.filter((e) => e.appId === id && inRange(e.date, from, to)).sort((a, b) => (a.date < b.date ? 1 : -1));
    const tot = bankTotals(entries, [app], from, to).rows[0];
    const dup = duplicateBankIds(state.bankAppEntries);
    const bal = bankBalance(app, state.bankAppEntries);
    const byMonth = bankByMonth(state.bankAppEntries.filter((e) => e.appId === id), [app]).slice(-12);
    const groups = new Map();
    for (const e of entries) {
      const k = monthKey(e.date);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(e);
    }
    render(root, html`<div class="stack">
      <div class="row">${appMark(app)}<div class="grow"><div style="font-weight:600">${appName(app)}</div><div class="muted" style="font-size:var(--fs-12)">${t('home.banksNote')}</div></div></div>
      ${periodSeg()}
      <div class="kv kv--4">
        <div class="kv__cell"><span class="kv__label">${t('banks.in')}</span><span class="kv__value">${money(tot.in, { cur: false })}</span></div>
        <div class="kv__cell"><span class="kv__label">${t('banks.out')}</span><span class="kv__value">${money(tot.out, { cur: false })}</span></div>
        <div class="kv__cell"><span class="kv__label">${t('banks.net')}</span><span class="kv__value">${money(tot.net, { cur: false })}</span></div>
        <div class="kv__cell"><span class="kv__label">${t('banks.balance')}</span><span class="kv__value">${bal !== null ? money(bal, { cur: false }) : html`<span class="muted" style="font-size:var(--fs-12);font-weight:400">${t('banks.balanceHint')}</span>`}</span></div>
      </div>
      ${byMonth.length > 1 ? html`<section class="section"><h2 class="section__title">${t('g.month')}</h2><div class="panel panel--pad"><div id="bank-chart"></div></div></section>` : ''}
      <button type="button" class="btn btn--primary" data-record>${icon('plus')}${t('banks.record')}</button>
      ${groups.size ? [...groups.entries()].map(([k, list]) => html`<section class="section">
        <div class="section__head"><h2 class="section__title">${fmtMonth(k)}</h2><span class="section__note num">${formatAmount(list.reduce((s, e) => s + (bankEntryType(e) === 'out' ? -e.amount : e.amount), 0))}</span></div>
        <div class="panel panel--flush"><ul class="list">${list.map((e) => html`<li><button type="button" class="item" data-entry="${e.id}">
          ${dateLead(e.date)}
          <span class="item__main"><span class="item__title">${fmtDate(e.date, { weekday: true, year: false })} ${kindTag(e, dup)}</span><span class="item__sub">${bankEntryType(e) === 'out' ? t('banks.out') : t('banks.in')}${e.note ? ' · ' + e.note : ''}</span></span>
          <span class="item__end"><span class="item__amount">${money(bankEntryType(e) === 'out' ? -e.amount : e.amount, { cur: false, tone: bankEntryType(e) === 'out' })}</span></span>
        </button></li>`)}</ul></div></section>`) : emptyState({ icon: 'bank', title: t('banks.none') })}
    </div>`);
    chart?.destroy();
    const el = root.querySelector('#bank-chart');
    if (el) {
      chart = mountChart(el, {
        type: 'bar', height: 170,
        data: byMonth.map((m) => ({ label: m.key, value: m.values[id] || 0 })),
        xLabel: (d) => fmtMonth(d.label, getLang(), true).split(' ')[0],
        colors: () => app.color,
        tooltip: (d) => `${fmtMonth(d.label)}<b>${formatAmount(d.value)} ${globalThis.__currency}</b>`,
        ariaLabel: appName(app),
      });
    }
  };
  draw();
  const offs = [
    on(root, 'click', '[data-period]', (e, el) => { ui.period = el.dataset.period; ui.chosen = true; draw(); }),
    on(root, 'click', '[data-record]', () => openBankDaySheet({ appId: id })),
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
      <div class="field"><span class="field__label">${t('f.opening')}</span>
        <div class="money money--sm"><input class="input" name="opening" inputmode="decimal" value="${app?.openingBalance !== null && app?.openingBalance !== undefined ? formatAmount(app.openingBalance) : ''}" placeholder="—" /><span class="money__cur">${globalThis.__currency}</span></div>
        <span class="field__hint">${t('banks.balanceHint')}</span></div>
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
    let opening = null;
    if (f.opening.value.trim()) {
      const p = parseAmount(f.opening.value, { allowNegative: true });
      if (!p.ok) { err.hidden = false; err.textContent = t(p.error); return; }
      opening = p.value;
    }
    const colorVal = f.querySelector('[name=color]:checked')?.value || color;
    const base = app || { id: slugId(nameFr || nameAr) };
    await saveBankApp({ ...base, nameAr: nameAr || nameFr, nameFr: nameFr || nameAr, color: colorVal, openingBalance: opening, logo });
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
