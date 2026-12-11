// Partners ledger: contributions, profit shares, withdrawals, adjustments, statements.

import { state, savePartner, deletePartner, savePartnerTx, deletePartnerTx } from '../data/store.js';
import { t, fmtDate } from '../i18n.js';
import { html, render, on, money, raw, initials, download } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { openSheet, confirmDialog, toast } from '../ui/overlay.js';
import { formatAmount, parseAmount, sum } from '../core/money.js';
import { partnerStatement, partnerLedger, balanceSide, PARTNER_TX_TYPES } from '../core/ledgers.js';
import { openStatementSheet, statementRange, STATEMENT_PERIODS } from '../report/viewer.js';
import { partnerStatementDoc, fileName } from '../report/docs.js';
import { isISODate } from '../core/dates.js';
import { setTopbar } from '../app.js';
import { emptyState, today, segmented, periodRange, toCSV } from './shared.js';

const ui = { q: '', q2: '', period: 'all', custom: {}, type: 'all' };

export function mount(ctx) {
  return ctx.params[0] ? mountDetail(ctx) : mountList(ctx);
}

function mountList({ root }) {
  setTopbar({ title: t('partners.title'), back: '#/more', actions: html`<button type="button" class="icon-btn" data-add aria-label="${t('partners.add')}">${icon('plus')}</button>` });
  const draw = () => {
    const rows = state.partners
      .filter((p) => !ui.q || p.name.toLowerCase().includes(ui.q.toLowerCase()))
      .map((p) => ({ p, st: partnerStatement(p, state.partnerTransactions) }))
      .sort((a, b) => a.p.name.localeCompare(b.p.name));
    const total = sum(state.partners.map((p) => partnerStatement(p, state.partnerTransactions).balance));
    render(root, html`<div class="stack">
      <div class="kv kv--2">
        <div class="kv__cell"><span class="kv__label">${t('partners.total')}</span><span class="kv__value">${money(total, { cur: false })}</span></div>
        <div class="kv__cell"><span class="kv__label">${t('nav.partners')}</span><span class="kv__value num">${state.partners.length}</span></div>
      </div>
      ${state.partners.length ? html`
        <label class="field"><span class="sr-only">${t('c.search')}</span><input class="input" type="search" data-q value="${ui.q}" placeholder="${t('c.search')}" /></label>
        <div class="panel panel--flush"><ul class="list">${rows.length ? rows.map(({ p, st }) => html`<li><a class="item item--wrap" href="#/partners/${encodeURIComponent(p.id)}">
          <span class="item__lead">${initials(p.name)}</span>
          <span class="item__main"><span class="item__title">${p.name}</span><span class="item__sub">${st.rows.length ? `${st.rows.length} · ${fmtDate(st.rows[0].date, { year: false })}` : t('partners.noTx')}${p.share !== null && p.share !== undefined ? ` · ${p.share}%` : ''}</span></span>
          <span class="item__end"><span class="item__amount" style="font-size:var(--fs-14)">${money(st.balance, { cur: false, cls: st.balance < 0 ? 'neg' : '' })}</span><span class="item__sub">${st.balance > 0 ? t('st.balanceFor') : st.balance < 0 ? t('st.balanceAgainst') : ''}</span></span>
          ${icon('chevron', 'chev')}</a></li>`) : html`<li><p class="muted" style="padding:16px">${t('c.noResults')}</p></li>`}</ul></div>`
      : emptyState({ icon: 'partners', title: t('partners.empty'), action: html`<button type="button" class="btn btn--primary" data-add>${icon('plus')}${t('partners.add')}</button>` })}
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
    on(root, 'click', '[data-add]', () => openPartnerForm()),
  ];
  const ab = document.querySelector('.topbar [data-add]');
  const oa = () => openPartnerForm();
  ab?.addEventListener('click', oa);
  return () => { offs.forEach((f) => f()); ab?.removeEventListener('click', oa); };
}

function mountDetail({ root, params }) {
  const partner = state.partners.find((p) => p.id === params[0]);
  if (!partner) {
    setTopbar({ title: t('partners.title'), back: '#/partners' });
    render(root, emptyState({ icon: 'partners', title: t('c.notFound') }));
    return;
  }
  setTopbar({
    title: partner.name, sub: t('partners.title'), back: '#/partners',
    actions: html`<button type="button" class="icon-btn" data-csv aria-label="CSV">${icon('download')}</button><button type="button" class="icon-btn" data-edit-p aria-label="${t('partners.edit')}">${icon('edit')}</button>`,
  });
  const compute = () => {
    const { from, to } = statementRange(ui.period, ui.custom);
    return partnerLedger(partner, state.partnerTransactions, from, to);
  };
  const draw = () => {
    const L = compute();
    const side = balanceSide(L.balance);
    const q = ui.q2.trim().toLowerCase();
    const rows = [...L.rows].reverse().filter((r) => {
      if (ui.type !== 'all' && r.type !== ui.type) return false;
      if (!q) return true;
      return [t('partners.type.' + r.type), r.note || '', formatAmount(r.amount), String(r.amount), fmtDate(r.date)].join(' ').toLowerCase().includes(q);
    });
    render(root, html`<div class="stack">
      <div class="panel panel--pad acct-head">
        <div class="acct-head__top">
          <div class="stack-sm" style="gap:4px;min-width:0">
            <span class="acct-head__name">${partner.name}</span>
            <span class="acct-head__meta">${partner.share !== null && partner.share !== undefined ? html`<span>${t('f.share')}: <b class="num">${partner.share}%</b></span>` : ''}
              <span>${t('st.openingField')}: <b class="num">${formatAmount(partner.openingBalance || 0)}</b></span>${partner.note ? html`<span>${partner.note}</span>` : ''}</span>
          </div>
          <span class="item__lead" aria-hidden="true">${initials(partner.name)}</span>
        </div>
        <div class="stack-sm" style="gap:4px">
          <span class="muted" style="font-size:var(--fs-13)">${t('st.current')}</span>
          <span class="acct-head__balance ${L.balance < 0 ? 'neg' : ''}">${money(Math.abs(L.balance))}</span>
          <span class="acct-side ${side === 'against' ? 'acct-side--against' : side === 'zero' ? 'acct-side--zero' : ''}">${t(side === 'for' ? 'st.pFor' : side === 'against' ? 'st.pAgainst' : 'st.pZero')}</span>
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
        <div class="kv__cell"><span class="kv__label">${t('st.deposits')}</span><span class="kv__value pos">${money(L.contribution, { cur: false })}</span></div>
        <div class="kv__cell"><span class="kv__label">${t('st.profits')}</span><span class="kv__value">${money(L.profit, { cur: false })}</span></div>
        <div class="kv__cell"><span class="kv__label">${t('st.withdrawals')}</span><span class="kv__value neg">${money(L.withdrawal, { cur: false })}</span></div>
        <div class="kv__cell"><span class="kv__label">${t('st.adjustments')}</span><span class="kv__value">${money(L.adjust, { cur: false, sign: true })}</span></div>
        <div class="kv__cell"><span class="kv__label">${t('st.closing')}</span><span class="kv__value ${L.closing < 0 ? 'neg' : ''}">${money(L.closing, { cur: false })}</span></div>
      </div>

      <div class="row wrap" style="gap:var(--s-2)">
        <button type="button" class="btn btn--primary btn--lg grow" data-add-tx>${icon('plus')}${t('partners.addTx')}</button>
        <button type="button" class="btn btn--ghost btn--lg grow" data-statement>${icon('report')}${t('st.btn')}</button>
      </div>

      <section class="section">
        <div class="section__head"><h2 class="section__title">${t('st.tx')}</h2><span class="section__note num">${rows.length}</span></div>
        <label class="field"><span class="sr-only">${t('st.search')}</span><input class="input" type="search" data-q2 value="${ui.q2}" placeholder="${t('st.search')}" /></label>
        <div class="seg seg--wrap" role="group">${[['all', t('staff.allTypes')], ...PARTNER_TX_TYPES.map((k) => [k, t('partners.type.' + k)])].map(([k, l]) => html`<button type="button" data-type="${k}" aria-pressed="${String(k === ui.type)}">${l}</button>`)}</div>
        ${rows.length ? html`<div class="panel panel--flush"><ul class="list">${rows.map((r) => html`<li><button type="button" class="item stmt-row" data-tx="${r.id}">
          <span class="item__main"><span class="item__title"><span class="tag ${r.signed >= 0 ? 'tag--pos' : 'tag--neg'}">${t('partners.type.' + r.type)}</span>${fmtDate(r.date, { weekday: true })}</span>${r.note ? html`<span class="item__sub">${r.note}</span>` : ''}</span>
          <span class="item__end"><span class="item__amount" style="font-size:var(--fs-14)">${money(r.signed, { cur: false, sign: true, tone: true })}</span><span class="item__sub num">${formatAmount(r.balance)}</span></span>
        </button></li>`)}</ul></div>` : html`<div class="panel">${emptyState({ icon: 'partners', title: t('st.noTx') })}</div>`}
      </section>
    </div>`);
  };
  draw();
  const refocus = () => {
    const n = root.querySelector('[data-q2]');
    if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); }
  };
  const offs = [
    on(root, 'click', '[data-sp]', (e, el) => { ui.period = el.dataset.sp; draw(); }),
    on(root, 'change', '[data-ck]', (e, el) => { if (isISODate(el.value)) { ui.custom[el.dataset.ck] = el.value; draw(); } }),
    on(root, 'click', '[data-type]', (e, el) => { ui.type = el.dataset.type; draw(); }),
    on(root, 'input', '[data-q2]', (e, el) => { ui.q2 = el.value; draw(); refocus(); }),
    on(root, 'click', '[data-add-tx]', () => openTxForm(partner)),
    on(root, 'click', '[data-tx]', (e, el) => openTxForm(partner, state.partnerTransactions.find((x) => x.id === el.dataset.tx))),
    on(root, 'click', '[data-statement]', () => openStatementSheet({
      title: `${t('st.btn')} · ${partner.name}`,
      period: ui.period,
      build: (from, to, lang) => partnerStatementDoc(partner, from, to, lang),
      name: (from, to, lang) => fileName('statement', partner.name, from || 'all', to || '', lang),
    })),
  ];
  const eb = document.querySelector('[data-edit-p]');
  const oe = () => openPartnerForm(partner);
  eb?.addEventListener('click', oe);
  const cb = document.querySelector('[data-csv]');
  const oc = () => {
    const st = partnerStatement(partner, state.partnerTransactions);
    const rows = [...st.rows].reverse().map((r) => [r.date, t('partners.type.' + r.type), r.signed, r.balance, r.note || '']);
    download(`partner-${partner.name}-${today()}.csv`, toCSV([[t('f.date'), t('f.type'), t('f.amount'), t('partners.balance'), t('f.note')], ...rows]), 'text/csv;charset=utf-8');
  };
  cb?.addEventListener('click', oc);
  return () => { offs.forEach((f) => f()); eb?.removeEventListener('click', oe); cb?.removeEventListener('click', oc); };
}

function openPartnerForm(p = null) {
  const sheet = openSheet({
    title: p ? t('partners.edit') : t('partners.add'),
    body: html`<form class="stack-sm" novalidate>
      <label class="field"><span class="field__label">${t('f.name')}</span><input class="input" name="name" value="${p?.name || ''}" maxlength="60" required /></label>
      <label class="field"><span class="field__label">${t('f.share')} <span class="field__hint">${t('c.optional')}</span></span><input class="input" name="share" inputmode="decimal" dir="ltr" value="${p?.share ?? ''}" maxlength="6" /></label>
      <div class="field"><span class="field__label">${t('st.openingField')} <span class="field__hint">${t('c.optional')}</span></span>
        <div class="money money--sm"><input class="input" name="opening" inputmode="decimal" value="${p?.openingBalance ? formatAmount(p.openingBalance) : ''}" placeholder="0" /><span class="money__cur">${globalThis.__currency}</span></div>
        <span class="field__hint">${t('st.openingHint')}</span></div>
      <label class="field"><span class="field__label">${t('f.note')} <span class="field__hint">${t('c.optional')}</span></span><input class="input" name="note" value="${p?.note || ''}" maxlength="120" /></label>
      <span class="field__error" hidden></span>
    </form>`,
    foot: html`${p ? html`<button type="button" class="btn btn--danger-ghost" data-del aria-label="${t('c.delete')}">${icon('trash')}</button>` : ''}<button type="button" class="btn btn--ghost" data-close>${t('c.cancel')}</button><button type="button" class="btn btn--primary" data-save>${t('c.save')}</button>`,
  });
  const f = sheet.el.querySelector('form');
  const err = sheet.el.querySelector('.field__error');
  sheet.el.querySelector('[data-save]').addEventListener('click', async () => {
    const name = f.name.value.trim();
    if (!name) { err.hidden = false; err.textContent = t('err.required'); f.name.focus(); return; }
    let share = null;
    if (f.share.value.trim()) {
      const s = parseAmount(f.share.value);
      if (!s.ok || s.value > 100) { err.hidden = false; err.textContent = t('err.number'); return; }
      share = s.value;
    }
    let openingBalance = 0;
    if (f.opening.value.trim()) {
      const o = parseAmount(f.opening.value, { allowNegative: true });
      if (!o.ok) { err.hidden = false; err.textContent = t(o.error); f.opening.focus(); return; }
      openingBalance = o.value;
    }
    const saved = await savePartner({ ...(p || {}), name, share, openingBalance, note: f.note.value.trim() });
    sheet.close();
    toast(t('set.saved'));
    if (!p) location.hash = '#/partners/' + encodeURIComponent(saved.id);
  });
  sheet.el.querySelector('[data-del]')?.addEventListener('click', async () => {
    const n = state.partnerTransactions.filter((x) => x.partnerId === p.id).length;
    const ok = await confirmDialog({ title: t('partners.deleteTitle', { name: p.name }), body: t('partners.deleteBody', { n }), confirm: t('c.delete'), danger: true });
    if (!ok) return;
    await deletePartner(p.id);
    sheet.close();
    location.hash = '#/partners';
  });
}

function openTxForm(partner, tx = null) {
  const sheet = openSheet({
    title: tx ? t('c.edit') : t('partners.addTx'),
    body: html`<form class="stack-sm" novalidate>
      <label class="field"><span class="field__label">${t('f.type')}</span>
        <select class="select" name="type">${PARTNER_TX_TYPES.map((k) => html`<option value="${k}" ${(tx?.type || 'contribution') === k ? raw('selected') : ''}>${t('partners.type.' + k)}</option>`)}</select></label>
      <div class="field"><span class="field__label">${t('f.amount')}</span>
        <div class="money"><input class="input" name="amount" inputmode="decimal" value="${tx ? formatAmount(tx.amount) : ''}" placeholder="0" /><span class="money__cur">${globalThis.__currency}</span></div>
        <span class="field__hint" data-hint></span></div>
      <label class="field"><span class="field__label">${t('f.date')}</span><input class="input" type="date" name="date" value="${tx?.date || today()}" max="${today()}" /></label>
      <label class="field"><span class="field__label">${t('f.note')} <span class="field__hint">${t('c.optional')}</span></span><input class="input" name="note" value="${tx?.note || ''}" maxlength="120" /></label>
      <span class="field__error" hidden></span>
    </form>`,
    foot: html`${tx ? html`<button type="button" class="btn btn--danger-ghost" data-del aria-label="${t('c.delete')}">${icon('trash')}</button>` : ''}<button type="button" class="btn btn--ghost" data-close>${t('c.cancel')}</button><button type="button" class="btn btn--primary" data-save>${t('c.save')}</button>`,
  });
  const f = sheet.el.querySelector('form');
  const err = sheet.el.querySelector('.field__error');
  const hint = sheet.el.querySelector('[data-hint]');
  const upd = () => { hint.textContent = f.type.value === 'adjust' ? t('partners.adjustHint') : ''; };
  upd();
  f.type.addEventListener('change', upd);
  sheet.el.querySelector('[data-save]').addEventListener('click', async () => {
    const adjust = f.type.value === 'adjust';
    const p = parseAmount(f.amount.value, { allowNegative: adjust });
    if (!p.ok || p.value === 0) { err.hidden = false; err.textContent = t(p.ok ? 'err.zeroExpense' : p.error); f.amount.focus(); return; }
    if (!isISODate(f.date.value) || f.date.value > today()) { err.hidden = false; err.textContent = t('err.date'); return; }
    await savePartnerTx({ ...(tx || {}), partnerId: partner.id, type: f.type.value, amount: adjust ? p.value : Math.abs(p.value), date: f.date.value, note: f.note.value.trim() });
    sheet.close();
    toast(t('set.saved'));
  });
  sheet.el.querySelector('[data-del]')?.addEventListener('click', async () => {
    const ok = await confirmDialog({ title: t('c.delete') + ' — ' + t('partners.type.' + tx.type), body: `${fmtDate(tx.date)} · ${formatAmount(tx.amount)}`, confirm: t('c.delete'), danger: true });
    if (!ok) return;
    await deletePartnerTx(tx.id);
    sheet.close();
  });
}
