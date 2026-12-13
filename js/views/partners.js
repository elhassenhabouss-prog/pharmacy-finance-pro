// Partners (v3.4): withdrawals only. Month summary, partner cards, partner detail with
// "record withdrawal", PDF statement and the history of withdrawals.

import { state, savePartner, deletePartner, savePartnerTx, deletePartnerTx } from '../data/store.js';
import { t, fmtDate, fmtMonth } from '../i18n.js';
import { html, render, on } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { openSheet, confirmDialog, toast } from '../ui/overlay.js';
import { formatAmount, parseAmount } from '../core/money.js';
import { partnerWithdrawals, partnersTotals, partnerReview, archivedOf, findDuplicate, PARTNER_TYPE } from '../core/people.js';
import { openStatementSheet } from '../report/viewer.js';
import { partnerStatementDoc, partnersTeamDoc, fileName } from '../report/docs.js';
import { monthKey, isISODate, endOfMonth } from '../core/dates.js';
import { setTopbar } from '../app.js';
import { emptyState, today } from './shared.js';
import { avatar, photoPicker, monthSwitch, stepMonth, periodControls, periodDates, reviewBlock, matches } from './people-ui.js';

const thisMonth = () => monthKey(today());
const ui = { month: null, q: '', d: { id: null, period: 'thisMonth', custom: {}, q: '' } };
const monthRange = (m) => ({ from: m + '-01', to: endOfMonth(m + '-01') });
const typeLabel = (tx) => t(tx.type === PARTNER_TYPE ? 'pp.withdrawal' : 'partners.type.' + tx.type);

export function mount(ctx) {
  return ctx.params[0] ? mountDetail(ctx) : mountList(ctx);
}

// ---------------- list ----------------

function mountList({ root }) {
  if (!ui.month) ui.month = thisMonth();
  setTopbar({ title: t('partners.title'), back: '#/more', actions: html`<button type="button" class="icon-btn" data-add aria-label="${t('partners.add')}">${icon('plus')}</button>` });
  const draw = (keepFocus) => {
    const { from, to } = monthRange(ui.month);
    const all = partnersTotals(state.partners, state.partnerTransactions, from, to);
    const q = ui.q.trim().toLowerCase();
    const rows = all.rows.filter((r) => !q || r.partner.name.toLowerCase().includes(q)).sort((a, b) => b.total - a.total || a.partner.name.localeCompare(b.partner.name));
    render(root, html`<div class="stack-md">
      <section class="hero pp-hero" aria-label="${t('pp.monthSummary')}">
        <div class="hero__top"><span class="hero__label">${t('pp.partnersN', { n: state.partners.length })}</span>${monthSwitch(ui.month, { light: true })}</div>
        <div class="pp-hero__grid pp-hero__grid--2">
          <div class="pp-hero__main"><span>${t('pp.monthWithdrawals')}</span><b class="num">${formatAmount(all.total)}</b></div>
          <div><span>${t('pp.opsN')}</span><b class="num">${all.count}</b></div>
        </div>
        ${state.partners.length ? html`<div class="pp-hero__foot"><span></span><button type="button" class="link-btn pp-hero__link" data-team-pdf>${icon('report')}${t('pp.partnersPdf')}</button></div>` : ''}
      </section>
      ${state.partners.length ? html`
        <div class="pp-tools">
          <label class="search"><span class="search__ico">${icon('search')}</span><input class="input" type="search" data-q value="${ui.q}" placeholder="${t('partners.search')}" aria-label="${t('partners.search')}" /></label>
          <button type="button" class="btn btn--primary" data-add>${icon('plus')}<span class="pp-tools__lbl">${t('partners.add')}</span></button>
        </div>
        ${rows.length ? html`<div class="panel panel--flush"><ul class="list">${rows.map((r) => html`<li><a class="item pitem" href="#/partners/${encodeURIComponent(r.partner.id)}">
          ${avatar(r.partner)}
          <span class="item__main"><span class="item__title">${r.partner.name}</span><span class="item__sub">${t('pp.withdrawalsN', { n: r.count })}</span></span>
          <span class="item__end"><span class="item__amount num ${r.total ? 't-adv' : 'muted'}">${formatAmount(r.total)}</span><span class="item__sub">${fmtMonth(ui.month, undefined, true)}</span></span>
          ${icon('chevron', 'chev')}</a></li>`)}</ul></div>` : html`<p class="muted" style="font-size:var(--fs-13)">${t('c.noResults')}</p>`}`
      : emptyState({ icon: 'partners', title: t('partners.empty'), action: html`<button type="button" class="btn btn--primary" data-add>${icon('plus')}${t('partners.add')}</button>` })}
    </div>`);
    if (keepFocus) { const n = root.querySelector('[data-q]'); n?.focus(); n?.setSelectionRange(n.value.length, n.value.length); }
  };
  draw();
  const offs = [
    on(root, 'input', '[data-q]', (e, el) => { ui.q = el.value; draw(true); }),
    on(root, 'click', '[data-add]', () => openPartnerForm()),
    on(root, 'click', '[data-month-step]', (e, el) => { ui.month = stepMonth(ui.month, el.dataset.monthStep); draw(); }),
    on(root, 'click', '[data-team-pdf]', () => openStatementSheet({
      title: t('pp.partnersPdf'),
      period: ui.month === thisMonth() ? 'thisMonth' : 'custom',
      custom: monthRange(ui.month),
      build: (from, to, lang) => partnersTeamDoc(from, to, lang),
      name: (from, to, lang) => fileName('partners', from || 'all', to || '', lang),
    })),
  ];
  const ab = document.querySelector('.topbar [data-add]');
  const oa = () => openPartnerForm();
  ab?.addEventListener('click', oa);
  return () => { offs.forEach((f) => f()); ab?.removeEventListener('click', oa); };
}

// ---------------- detail ----------------

function mountDetail({ root, params }) {
  const id = params[0];
  if (!state.partners.find((p) => p.id === id)) {
    setTopbar({ title: t('partners.title'), back: '#/partners' });
    render(root, emptyState({ icon: 'partners', title: t('c.notFound') }));
    return;
  }
  const d = ui.d;
  if (d.id !== id) Object.assign(d, { id, period: 'thisMonth', custom: {}, q: '' });
  setTopbar({ title: t('pp.pAccount'), back: '#/partners', actions: html`<button type="button" class="icon-btn" data-edit-p aria-label="${t('partners.edit')}">${icon('edit')}</button>` });
  const partner = () => state.partners.find((p) => p.id === id);

  const draw = (keepFocus) => {
    const p = partner();
    if (!p) { location.hash = '#/partners'; return; }
    const { from, to } = periodDates(d.period, d.custom);
    const W = partnerWithdrawals(p, state.partnerTransactions, from, to);
    const list = W.list.filter((x) => matches(d.q, [x.note || '', formatAmount(x.amount), String(x.amount), fmtDate(x.date)]));
    const review = partnerReview(p, state.partnerTransactions);
    const archived = archivedOf(state.partnerTransactions, 'partnerId', p.id);
    const shownTotal = list.reduce((s, x) => s + Math.round(x.amount * 100), 0) / 100;
    render(root, html`<div class="stack-md">
      <section class="hero pp-hero pp-hero--person">
        <div class="pp-person">${avatar(p, { size: 'lg' })}
          <div class="pp-person__who"><b>${p.name}</b><span>${t('st.' + d.period)}${from && to && d.period === 'custom' ? ` · ${fmtDate(from, { year: false })} — ${fmtDate(to, { year: false })}` : ''}</span></div></div>
        <div class="pp-hero__grid pp-hero__grid--2">
          <div class="pp-hero__main"><span>${t('pp.totalWithdrawals')}</span><b class="num">${formatAmount(W.total)}</b></div>
          <div><span>${t('pp.opsN')}</span><b class="num">${W.count}</b></div>
        </div>
        <div class="pp-actions pp-actions--2">
          <button type="button" class="btn btn--accent" data-wd>${icon('plus')}${t('pp.addWithdrawal')}</button>
          <button type="button" class="btn btn--ghost-hero" data-pdf>${icon('report')}${t('pp.wdPdf')}</button>
        </div>
      </section>
      ${reviewBlock(review, { typeLabel, archived })}
      <section class="section">
        <div class="section__head"><h2 class="section__title">${t('pp.wdHistory')}</h2><span class="section__note">${t('pp.countN', { n: list.length })}</span></div>
        ${periodControls(d.period, d.custom)}
        <label class="search"><span class="search__ico">${icon('search')}</span><input class="input" type="search" data-q value="${d.q}" placeholder="${t('st.search')}" aria-label="${t('st.search')}" /></label>
        ${list.length ? html`<div class="panel panel--flush"><ul class="list">${list.map((x) => html`<li><button type="button" class="item item--tight" data-tx="${x.id}">
            <span class="item__main"><span class="item__title">${fmtDate(x.date, { weekday: true })}</span>${x.note ? html`<span class="item__sub">${x.note}</span>` : ''}</span>
            <span class="item__end"><span class="item__amount amt-sm num t-adv">${formatAmount(x.amount)}</span></span></button></li>`)}
          ${d.q ? html`<li><div class="item item--tight item--total"><span class="item__main"><span class="item__title">${t('rep.total')}</span></span><span class="item__end"><b class="num">${formatAmount(shownTotal)}</b></span></div></li>` : ''}</ul></div>`
          : html`<p class="muted" style="font-size:var(--fs-13)">${t('pp.noWithdrawals')}</p>`}
      </section>
    </div>`);
    if (keepFocus) { const n = root.querySelector('[data-q]'); n?.focus(); n?.setSelectionRange(n.value.length, n.value.length); }
  };
  draw();
  const offs = [
    on(root, 'click', '[data-wd]', () => openWithdrawalForm(partner())),
    on(root, 'click', '[data-tx]', (e, el) => { const x = state.partnerTransactions.find((y) => y.id === el.dataset.tx); if (x) openWithdrawalForm(partner(), x); }),
    on(root, 'click', '[data-review]', (e, el) => { const x = state.partnerTransactions.find((y) => y.id === el.dataset.review); if (x) openReview(x); }),
    on(root, 'click', '[data-period-key]', (e, el) => { d.period = el.dataset.periodKey; draw(); }),
    on(root, 'change', '[data-period-from],[data-period-to]', (e, el) => { if (isISODate(el.value)) { d.custom[el.hasAttribute('data-period-from') ? 'from' : 'to'] = el.value; draw(); } }),
    on(root, 'input', '[data-q]', (e, el) => { d.q = el.value; draw(true); }),
    on(root, 'click', '[data-pdf]', () => openStatementSheet({
      title: `${t('pp.wdStatement')} · ${partner().name}`,
      period: d.period,
      custom: d.period === 'custom' ? periodDates('custom', d.custom) : null,
      build: (from, to, lang) => partnerStatementDoc(partner(), from, to, lang),
      name: (from, to, lang) => fileName('withdrawals', partner().name, from || 'all', to || '', lang),
    })),
  ];
  const eb = document.querySelector('[data-edit-p]');
  const oe = () => openPartnerForm(partner());
  eb?.addEventListener('click', oe);
  return () => { offs.forEach((f) => f()); eb?.removeEventListener('click', oe); };
}

// ---------------- forms ----------------

function openPartnerForm(p = null) {
  const sheet = openSheet({
    title: p ? t('partners.edit') : t('partners.add'),
    body: html`<form class="stack-sm" novalidate>
      <div class="field"><span class="field__label">${t('ph.title')}</span><div class="logo-pick" data-photo-box></div></div>
      <label class="field"><span class="field__label">${t('f.name')}</span><input class="input" name="name" value="${p?.name || ''}" maxlength="60" required /></label>
      <label class="field"><span class="field__label">${t('f.note')} <span class="field__hint">${t('c.optional')}</span></span><input class="input" name="note" value="${p?.note || ''}" maxlength="120" /></label>
      <span class="field__error" hidden></span>
    </form>`,
    foot: html`${p ? html`<button type="button" class="btn btn--danger-ghost" data-del aria-label="${t('c.delete')}">${icon('trash')}</button>` : ''}<button type="button" class="btn btn--ghost" data-close>${t('c.cancel')}</button><button type="button" class="btn btn--primary" data-save>${t('c.save')}</button>`,
  });
  const f = sheet.el.querySelector('form');
  const err = sheet.el.querySelector('.field__error');
  const pick = photoPicker(sheet.el.querySelector('[data-photo-box]'), p?.photo, () => ({ id: p?.id || 'new', name: f.name.value || '?' }));
  f.name.addEventListener('input', () => pick.redraw());
  sheet.el.querySelector('[data-save]').addEventListener('click', async () => {
    const name = f.name.value.trim();
    if (!name) { err.hidden = false; err.textContent = t('err.required'); f.name.focus(); return; }
    // older fields (share, opening balance) are kept as stored, never shown or changed here
    const saved = await savePartner({ ...(p || {}), name, note: f.note.value.trim(), photo: pick.get() });
    sheet.close();
    toast(t('set.saved'));
    if (!p) location.hash = '#/partners/' + encodeURIComponent(saved.id);
  });
  sheet.el.querySelector('[data-del]')?.addEventListener('click', async () => {
    const n = state.partnerTransactions.filter((x) => x.partnerId === p.id).length;
    if (n) {
      // a partner's withdrawals are financial records: they are never removed together with the partner
      await confirmDialog({ title: t('pp.cantDelete'), body: t('pp.cantDeleteP', { n }), confirm: t('c.close') });
      return;
    }
    const ok = await confirmDialog({ title: t('partners.deleteTitle', { name: p.name }), body: t('pp.deleteEmpty'), confirm: t('c.delete'), danger: true });
    if (!ok) return;
    await deletePartner(p.id);
    sheet.close();
    location.hash = '#/partners';
  });
}

function openWithdrawalForm(p, tx = null) {
  const sheet = openSheet({
    title: tx ? t('pp.editWithdrawal') : t('pp.addWithdrawal'),
    body: html`<form class="stack-sm" novalidate>
      <div class="row">${avatar(p, { size: 'sm' })}<b>${p.name}</b></div>
      <div class="field"><span class="field__label">${t('pp.wdAmount')}</span>
        <div class="money"><input class="input" name="amount" inputmode="decimal" value="${tx ? formatAmount(tx.amount) : ''}" placeholder="0" /><span class="money__cur">${globalThis.__currency}</span></div></div>
      <label class="field"><span class="field__label">${t('f.date')}</span><input class="input" type="date" name="date" value="${tx?.date || today()}" max="${today()}" /></label>
      <label class="field"><span class="field__label">${t('f.note')} <span class="field__hint">${t('c.optional')}</span></span><input class="input" name="note" value="${tx?.note || ''}" maxlength="120" /></label>
      <span class="field__error" hidden></span>
    </form>`,
    foot: html`${tx ? html`<button type="button" class="btn btn--danger-ghost" data-del aria-label="${t('c.delete')}">${icon('trash')}</button>` : ''}<button type="button" class="btn btn--ghost" data-close>${t('c.cancel')}</button><button type="button" class="btn btn--primary" data-save>${t('c.save')}</button>`,
  });
  setTimeout(() => sheet.el.querySelector('[name=amount]')?.focus(), 60);
  const f = sheet.el.querySelector('form');
  const err = sheet.el.querySelector('.field__error');
  sheet.el.querySelector('[data-save]').addEventListener('click', async () => {
    const a = parseAmount(f.amount.value);
    if (!a.ok || a.value === 0) { err.hidden = false; err.textContent = t(a.ok ? 'pp.zero' : a.error); f.amount.focus(); return; }
    if (!isISODate(f.date.value) || f.date.value > today()) { err.hidden = false; err.textContent = t('err.date'); return; }
    const next = { ...(tx || {}), partnerId: p.id, type: PARTNER_TYPE, amount: a.value, date: f.date.value, note: f.note.value.trim() };
    const dup = findDuplicate(state.partnerTransactions, next);
    if (dup) {
      const ok = await confirmDialog({ title: t('pp.dupTitle'), body: t('pp.dupBody', { amount: formatAmount(dup.amount), date: fmtDate(dup.date) }), confirm: t('pp.dupSave') });
      if (!ok) return;
      next.notDuplicate = true;
    }
    await savePartnerTx(next);
    sheet.close();
    toast(t('set.saved'));
  });
  sheet.el.querySelector('[data-del]')?.addEventListener('click', async () => {
    const ok = await confirmDialog({ title: t('c.delete') + ' — ' + t('pp.withdrawal'), body: `${fmtDate(tx.date)} · ${formatAmount(tx.amount)}`, confirm: t('c.delete'), danger: true });
    if (!ok) return;
    await deletePartnerTx(tx.id);
    sheet.close();
    toast(t('pp.deleted'));
  });
}

/** Older non-withdrawal operation or identical copy: count as withdrawal, confirm, archive or restore. */
function openReview(tx) {
  const isWd = tx.type === PARTNER_TYPE;
  const sheet = openSheet({
    title: tx.archived ? t('pp.archivedOne') : t('pp.reviewOne'),
    body: html`<div class="stack-sm">
      <div class="panel panel--pad"><div class="row row--between"><span><span class="tag tag--warn">${typeLabel(tx)}</span> ${fmtDate(tx.date, { weekday: true })}</span><b class="num">${formatAmount(tx.amount)}</b></div>
        ${tx.note ? html`<p class="muted" style="font-size:var(--fs-12);margin:6px 0 0">${tx.note}</p>` : ''}</div>
      <p class="field__hint">${tx.archived ? t('pp.archivedHint') : isWd ? t('pp.dupHint') : t('pp.pLegacyHint')}</p>
    </div>`,
    foot: html`${tx.archived
      ? html`<button type="button" class="btn btn--ghost" data-close>${t('c.cancel')}</button><button type="button" class="btn btn--primary" data-act="restore">${t('pp.restore')}</button>`
      : html`<button type="button" class="btn btn--ghost" data-act="archive">${t('pp.archive1')}</button><button type="button" class="btn btn--primary" data-act="${isWd ? 'real' : 'withdrawal'}">${isWd ? t('pp.notDup') : t('pp.toWithdrawal')}</button>`}`,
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
    if (act === 'withdrawal') {
      const ok = await confirmDialog({ title: t('pp.toWithdrawal'), body: t('pp.convertBody'), confirm: t('c.save') });
      if (!ok) return;
      next.previousType = tx.type;
      next.type = PARTNER_TYPE;
      next.amount = Math.abs(tx.amount);
    }
    if (act === 'real') next.notDuplicate = true;
    await savePartnerTx(next);
    sheet.close();
    toast(t('set.saved'));
  });
}
