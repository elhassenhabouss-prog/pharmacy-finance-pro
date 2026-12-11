// Settings: pharmacy identity, language/theme, backup & restore, integrity, storage.

import { state, saveSettings, saveMeta, exportData, importData, listSnapshots, restoreSnapshot, wipeAll } from '../data/store.js';
import { t, fmtDateTime, fmtDate } from '../i18n.js';
import { html, render, on, raw, download, readFileText, readFileDataURL } from '../ui/dom.js';
import { icon, LOGO_SVG } from '../ui/icons.js';
import { openSheet, confirmDialog, toast } from '../ui/overlay.js';
import { buildBackup, inspectBackup, APP_VERSION } from '../core/backup.js';
import { auditRecords } from '../core/accounting.js';
import { formatAmount } from '../core/money.js';
import { setTopbar } from '../app.js';
import { segmented, today } from './shared.js';

let deferredInstall = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredInstall = e; });

export function mount({ root, query }) {
  setTopbar({ title: t('set.title'), back: '#/more' });
  let snapshots = [];
  const draw = () => {
    const s = state.settings;
    const issues = auditRecords(state.dailyRecords);
    const chain = issues.filter((i) => i.type === 'chain').length;
    const hard = issues.filter((i) => i.type !== 'chain').length;
    render(root, html`<div class="stack" style="max-width:760px">
      <section class="section" id="sec-data" aria-labelledby="h-data">
        <h2 class="section__title" id="h-data">${t('set.data')}</h2>
        <div class="panel panel--pad stack-sm">
          <p class="muted" style="font-size:var(--fs-13)">${state.meta.lastBackup ? t('set.lastBackup', { date: fmtDateTime(state.meta.lastBackup) }) : t('set.neverBackup')}</p>
          <div class="row wrap">
            <button type="button" class="btn btn--primary" data-export>${icon('download')}${t('set.export')}</button>
            <label class="btn btn--ghost ${query.import ? 'btn--accent' : ''}" style="position:relative">${icon('upload')}${t('set.import')}
              <input type="file" accept="application/json,.json" data-import style="position:absolute;inset:0;opacity:0;cursor:pointer" aria-label="${t('set.import')}" /></label>
          </div>
          <div class="notice ${hard ? 'notice--error' : chain ? 'notice--warn' : 'notice--ok'}">${icon(hard || chain ? 'alert' : 'check')}
            <span><b>${t('set.integrity')}:</b> ${!issues.length ? t('set.integrityOk', { n: state.dailyRecords.length }) : t('set.integrityIssues', { n: issues.length })}
            ${chain ? html` · <a href="#/ledger?period=all">${t('nav.ledger')}</a>` : ''}</span></div>
          <div class="notice ${state.persistent ? 'notice--info' : 'notice--error'}">${icon('info')}<span><b>${t('set.storage')}:</b> ${!state.persistent ? t('set.memoryOnly') : globalThis.__persisted ? t('set.persisted') : t('set.notPersisted')}</span></div>
        </div>
        <div class="stack-sm">
          <h3 class="section__title" style="font-size:var(--fs-13)">${t('set.snapshots')}</h3>
          ${snapshots.length ? html`<div class="panel panel--flush"><ul class="list">${snapshots.map((sn) => html`<li><div class="item">
            <span class="item__main"><span class="item__title">${fmtDateTime(sn.id)}</span><span class="item__sub">${t('set.snapshot.' + sn.reason)} · ${sn.counts.dailyRecords} ${t('imp.records')}</span></span>
            <button type="button" class="btn btn--ghost btn--sm" data-restore="${sn.id}">${t('set.restore')}</button></div></li>`)}</ul></div>`
            : html`<p class="muted" style="font-size:var(--fs-12)">${t('set.noSnapshots')}</p>`}
        </div>
      </section>

      <section class="section" aria-labelledby="h-ph">
        <h2 class="section__title" id="h-ph">${t('set.pharmacy')}</h2>
        <form class="panel panel--pad stack-sm" data-form novalidate>
          <div class="row" style="gap:var(--s-4)">
            <span class="brandmark__logo" style="width:56px;height:56px;border-radius:14px">${s.pharmacyLogo ? html`<img src="${s.pharmacyLogo}" alt="${t('set.logo')}" />` : raw(LOGO_SVG)}</span>
            <div class="row wrap" style="gap:var(--s-2)">
              <label class="btn btn--ghost btn--sm" style="position:relative">${t('set.logoChange')}<input type="file" accept="image/*" data-logo style="position:absolute;inset:0;opacity:0;cursor:pointer" aria-label="${t('set.logoChange')}" /></label>
              ${s.pharmacyLogo ? html`<button type="button" class="btn btn--quiet btn--sm" data-logo-rm>${t('set.logoRemove')}</button>` : ''}
            </div>
          </div>
          <div class="form-grid form-grid--2">
            <label class="field"><span class="field__label">${t('set.pharmacyName')}</span><input class="input" name="pharmacyName" value="${s.pharmacyName || ''}" maxlength="80" /></label>
            <label class="field"><span class="field__label">${t('set.pharmacyNameFr')}</span><input class="input" name="pharmacyNameFr" dir="ltr" value="${s.pharmacyNameFr || ''}" maxlength="80" /></label>
            <label class="field"><span class="field__label">${t('set.phone')}</span><input class="input" name="pharmacyPhone" dir="ltr" inputmode="tel" value="${s.pharmacyPhone || ''}" maxlength="30" /></label>
            <label class="field"><span class="field__label">${t('set.currency')}</span><input class="input" name="currency" dir="ltr" value="${s.currency || 'MRU'}" maxlength="6" /></label>
          </div>
          <label class="field"><span class="field__label">${t('set.address')}</span><input class="input" name="pharmacyAddress" value="${s.pharmacyAddress || ''}" maxlength="160" /></label>
          <button type="submit" class="btn btn--primary" style="align-self:flex-start">${t('c.save')}</button>
        </form>
      </section>

      <section class="section" aria-labelledby="h-ap">
        <h2 class="section__title" id="h-ap">${t('set.appearance')}</h2>
        <div class="panel panel--pad stack-sm">
          <div class="field"><span class="field__label">${t('set.lang')}</span>${segmented([['ar', 'العربية'], ['fr', 'Français']], s.lang || 'ar', 'data-lang')}</div>
          <div class="field"><span class="field__label">${t('set.theme')}</span>${segmented([['auto', t('set.theme.auto')], ['light', t('set.theme.light')], ['dark', t('set.theme.dark')]], s.theme || 'auto', 'data-theme-opt')}</div>
        </div>
      </section>

      <section class="section" aria-labelledby="h-ab">
        <h2 class="section__title" id="h-ab">${t('set.about')}</h2>
        <div class="panel panel--pad stack-sm">
          <p style="font-size:var(--fs-14)"><b>${t('app.name')}</b> · v${APP_VERSION}</p>
          <p class="muted" style="font-size:var(--fs-12)">${t('f.equation')} = ${t('f.result')}</p>
          ${deferredInstall ? html`<button type="button" class="btn btn--ghost" data-install style="align-self:flex-start">${icon('download')}${t('set.install')}</button>` : ''}
          <button type="button" class="btn btn--danger-ghost" data-wipe style="align-self:flex-start">${icon('trash')}${t('set.wipe')}</button>
        </div>
      </section>
    </div>`);
  };
  draw();
  listSnapshots().then((s) => { snapshots = s; draw(); if (query.import) root.querySelector('#sec-data')?.scrollIntoView(); });

  const offs = [
    on(root, 'click', '[data-export]', async () => {
      const backup = await buildBackup(exportData());
      const stamp = new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-');
      download(`pharmacy-accountant-backup-${stamp}.json`, JSON.stringify(backup, null, 2));
      await saveMeta({ lastBackup: new Date().toISOString() });
      toast(t('set.exported'));
      draw();
    }),
    on(root, 'change', '[data-import]', async (e, el) => {
      const file = el.files?.[0];
      el.value = '';
      if (!file) return;
      openImport(file, () => listSnapshots().then((s) => { snapshots = s; draw(); }));
    }),
    on(root, 'submit', '[data-form]', async (e, el) => {
      e.preventDefault();
      const f = el;
      await saveSettings({
        pharmacyName: f.pharmacyName.value.trim(), pharmacyNameFr: f.pharmacyNameFr.value.trim(),
        pharmacyPhone: f.pharmacyPhone.value.trim(), pharmacyAddress: f.pharmacyAddress.value.trim(),
        currency: (f.currency.value.trim() || 'MRU').toUpperCase(),
      });
      toast(t('set.saved'));
    }),
    on(root, 'change', '[data-logo]', async (e, el) => {
      const file = el.files?.[0];
      if (!file) return;
      try {
        await saveSettings({ pharmacyLogo: await resizeImage(file, 256) });
        toast(t('set.saved'));
      } catch { toast(t('err.generic'), { type: 'error' }); }
    }),
    on(root, 'click', '[data-logo-rm]', async () => { await saveSettings({ pharmacyLogo: null }); }),
    on(root, 'click', '[data-lang]', (e, el) => saveSettings({ lang: el.dataset.lang })),
    on(root, 'click', '[data-theme-opt]', (e, el) => saveSettings({ theme: el.dataset.themeOpt })),
    on(root, 'click', '[data-install]', async () => { if (deferredInstall) { deferredInstall.prompt(); await deferredInstall.userChoice; deferredInstall = null; draw(); } }),
    on(root, 'click', '[data-restore]', async (e, el) => {
      const ok = await confirmDialog({ title: t('set.restoreTitle'), body: t('set.restoreBody'), confirm: t('set.restore') });
      if (!ok) return;
      await restoreSnapshot(el.dataset.restore);
      toast(t('imp.done'));
    }),
    on(root, 'click', '[data-wipe]', async () => {
      const ok = await confirmDialog({ title: t('set.wipeTitle'), body: t('set.wipeBody'), confirm: t('set.wipe'), danger: true, requireText: t('set.wipeWord') });
      if (!ok) return;
      await wipeAll();
      toast(t('set.saved'));
    }),
  ];
  return () => offs.forEach((f) => f());
}

async function openImport(file, after) {
  const sheet = openSheet({ title: t('imp.title'), body: html`<div class="stack-sm"><div class="skeleton" style="height:20px"></div><p class="muted">${t('imp.checking')}</p></div>` });
  let res;
  try {
    if (file.size > 50 * 1024 * 1024) throw new Error('too large');
    res = await inspectBackup(await readFileText(file));
  } catch {
    res = { ok: false, errors: [{ key: 'backup.notJson' }], warnings: [] };
  }
  const fmtP = (p = {}) => ({ ...p, date: p.date ? fmtDate(p.date) : p.date });
  const c = res.counts || {};
  sheet.setBody(html`<div class="stack">
    <div class="notice ${res.ok ? 'notice--ok' : 'notice--error'}">${icon(res.ok ? 'check' : 'alert')}<span><b>${res.ok ? t('imp.valid') : t('imp.invalid')}</b> · ${file.name}</span></div>
    ${res.errors.length ? html`<ul class="notice notice--error" style="display:block;padding-inline-start:28px;margin:0">${res.errors.slice(0, 12).map((e) => html`<li>${t(e.key, fmtP(e.params))}</li>`)}${res.errors.length > 12 ? html`<li>… +${res.errors.length - 12}</li>` : ''}</ul>` : ''}
    ${res.ok ? html`
      <div class="stack-sm" style="font-size:var(--fs-13)">
        <span>${res.sourceVersion < 3 ? t('imp.migrated', { v: res.sourceVersion }) : t('imp.version', { v: res.sourceVersion })}</span>
        <span class="${res.checksum === 'invalid' ? 'warn-c' : res.checksum === 'valid' ? 'pos' : 'muted'}">${t('imp.checksum.' + res.checksum)}</span>
      </div>
      <div class="panel panel--flush"><ul class="list">
        ${[['imp.records', c.dailyRecords], ['imp.bankEntries', c.bankAppEntries], ['imp.apps', c.bankApps], ['imp.employees', c.employees], ['imp.staffTx', c.staffTransactions], ['imp.partners', c.partners], ['imp.partnerTx', c.partnerTransactions]]
          .map(([k, n]) => html`<li><div class="item" style="min-height:44px"><span class="item__main"><span class="item__title">${t(k)}</span></span><b class="num">${n}</b></div></li>`)}
      </ul></div>
      ${res.data.dailyRecords.length ? html`<p class="muted" style="font-size:var(--fs-12)">${fmtDate(res.data.dailyRecords.map((r) => r.date).sort()[0])} — ${fmtDate(res.data.dailyRecords.map((r) => r.date).sort().at(-1))} · ${t('an.sales')} ${formatAmount(res.data.dailyRecords.reduce((s, r) => s + r.cashSalesResult, 0))}</p>` : ''}
      ${res.warnings.slice(0, 6).map((w) => html`<div class="notice notice--warn">${icon('alert')}<span>${t(w.key, fmtP(w.params))}</span></div>`)}
      ${state.dailyRecords.length ? html`<p class="notice notice--info">${icon('info')}<span>${t('imp.replaceWarn', { n: state.dailyRecords.length })}</span></p>` : ''}
    ` : ''}
  </div>`);
  if (!res.ok) {
    sheet.setFoot(html`<button type="button" class="btn btn--ghost" data-close>${t('c.close')}</button>`);
    return;
  }
  sheet.setFoot(html`
    ${state.dailyRecords.length ? html`<button type="button" class="btn btn--ghost" data-mode="merge" title="${t('imp.mergeHint')}">${t('imp.merge')}</button>` : ''}
    <button type="button" class="btn btn--primary" data-mode="replace">${state.dailyRecords.length ? t('imp.replace') : t('set.import')}</button>`);
  sheet.el.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', async () => {
    sheet.el.querySelectorAll('[data-mode]').forEach((x) => { x.disabled = true; });
    try {
      await importData(res.data, b.dataset.mode);
      sheet.close();
      toast(t('imp.done'));
      after?.();
    } catch (err) {
      console.error(err);
      toast(t('err.storage'), { type: 'error' });
      sheet.el.querySelectorAll('[data-mode]').forEach((x) => { x.disabled = false; });
    }
  }));
}

async function resizeImage(file, size) {
  const url = await readFileDataURL(file);
  const img = new Image();
  await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const s = Math.min(img.width, img.height);
  ctx.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
  return c.toDataURL('image/jpeg', 0.88);
}

export { today };
