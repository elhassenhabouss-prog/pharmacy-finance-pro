// Shared pieces for the staff and partner screens (v3.4): avatar, photo picker, month switcher,
// period filter, review list for older operations.

import { t, fmtMonth, fmtDate } from '../i18n.js';
import { html, raw, initials } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { compressLogo, LOGO_TYPES } from '../ui/image.js';
import { formatAmount } from '../core/money.js';
import { addMonths, startOfMonth, endOfMonth, startOfYear, endOfYear, isISODate } from '../core/dates.js';
import { today } from './shared.js';

const TONES = ['#1F6FA8', '#1E7A4C', '#8A5A2B', '#5B5BB5', '#A3417A', '#2F7F86', '#6B7A2E', '#B0412D'];
const tone = (id = '') => TONES[[...String(id)].reduce((s, c) => s + c.charCodeAt(0), 0) % TONES.length];

/** Photo, or the initials on a colour derived from the id. */
export function avatar(p, { size = '' } = {}) {
  const cls = 'avatar' + (size ? ' avatar--' + size : '');
  if (p?.photo) return html`<span class="${cls} avatar--photo" aria-hidden="true"><img src="${p.photo}" alt="" decoding="async" /></span>`;
  return html`<span class="${cls}" style="background:${tone(p?.id)}" aria-hidden="true">${initials(p?.name || '?')}</span>`;
}

/**
 * Photo picker inside a form sheet. Returns { get(): photo|null } — applied only on save.
 * `who()` returns the current person (for the preview's initials).
 */
export function photoPicker(box, initial, who) {
  let photo = initial || null;
  let note = '';
  let bad = false;
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = `${LOGO_TYPES.join(',')},.png,.jpg,.jpeg,.webp`;
  input.hidden = true;
  box.after(input);
  const draw = () => {
    const p = { ...who(), photo };
    box.innerHTML = html`
      <span class="logo-pick__tile">${avatar(p, { size: 'xl' })}</span>
      <span class="logo-pick__side">
        <span class="logo-pick__actions">
          <button type="button" class="btn btn--ghost btn--sm" data-ph-pick>${icon('upload')}${photo ? t('ph.change') : t('ph.add')}</button>
          ${photo ? html`<button type="button" class="btn btn--quiet btn--sm" data-ph-rm>${icon('trash')}${t('logo.remove')}</button>` : ''}
        </span>
        <span class="field__hint ${bad ? 'field__hint--err' : ''}" role="status">${note || t('ph.hint')}</span>
      </span>`.value;
  };
  draw();
  box.addEventListener('click', (e) => {
    if (e.target.closest('[data-ph-pick]')) input.click();
    if (e.target.closest('[data-ph-rm]')) { photo = null; note = t('ph.removed'); bad = false; draw(); }
  });
  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    note = t('logo.working'); bad = false; draw();
    try {
      const r = await compressLogo(file, { max: 256 });
      photo = r.dataURL;
      note = t('ph.ready', { kb: Math.max(1, Math.round(r.bytes / 1024)) });
    } catch (ex) {
      note = t('logo.err.' + (ex.code || 'decode'));
      bad = true;
    }
    draw();
  });
  return { get: () => photo, redraw: draw };
}

/** ‹ month › switcher. */
export function monthSwitch(month, { max = null, light = false } = {}) {
  const next = addMonths(month + '-01', 1).slice(0, 7);
  const atMax = max && next > max;
  return html`<div class="mswitch ${light ? 'mswitch--light' : ''}" role="group" aria-label="${t('pp.month')}">
    <button type="button" class="mswitch__btn" data-month-step="-1" aria-label="${t('pp.prevMonth')}">${icon('chevron', 'mswitch__prev')}</button>
    <span class="mswitch__label">${fmtMonth(month)}</span>
    <button type="button" class="mswitch__btn" data-month-step="1" aria-label="${t('pp.nextMonth')}" ${atMax ? raw('disabled') : ''}>${icon('chevron', 'mswitch__next')}</button>
  </div>`;
}
export const stepMonth = (month, step) => addMonths(month + '-01', Number(step)).slice(0, 7);

export const PERIODS = ['thisMonth', 'lastMonth', 'thisYear', 'all', 'custom'];

/** Date range of a period filter. */
export function periodDates(key, custom = {}) {
  const d = today();
  switch (key) {
    case 'thisMonth': return { from: startOfMonth(d), to: endOfMonth(d) };
    case 'lastMonth': { const p = addMonths(startOfMonth(d), -1); return { from: p, to: endOfMonth(p) }; }
    case 'thisYear': return { from: startOfYear(d), to: endOfYear(d) };
    case 'custom': {
      let from = isISODate(custom.from) ? custom.from : startOfMonth(d);
      let to = isISODate(custom.to) ? custom.to : d;
      if (from > to) [from, to] = [to, from];
      return { from, to };
    }
    default: return { from: null, to: null };
  }
}

export function periodControls(key, custom = {}) {
  const { from, to } = periodDates('custom', custom);
  return html`<div class="seg seg--wrap" role="group" aria-label="${t('st.period')}">${PERIODS.map((k) => html`<button type="button" data-period-key="${k}" aria-pressed="${String(k === key)}">${t('st.' + k)}</button>`)}</div>
    ${key === 'custom' ? html`<div class="form-grid form-grid--2">
      <label class="field"><span class="field__label">${t('period.from')}</span><input class="input" type="date" dir="ltr" data-period-from value="${from}" /></label>
      <label class="field"><span class="field__label">${t('period.to')}</span><input class="input" type="date" dir="ltr" data-period-to value="${to}" /></label></div>` : ''}`;
}

/** Items kept from older versions: reason, date, amount; tapping opens the review sheet. */
export function reviewBlock(items, { typeLabel, archived = [] }) {
  if (!items.length && !archived.length) return '';
  return html`<section class="section">
    ${items.length ? html`<div class="notice notice--warn">${icon('alert')}<div class="stack-sm" style="gap:4px"><b>${t('pp.reviewTitle', { n: items.length })}</b><span>${t('pp.reviewBody')}</span></div></div>
    <div class="panel panel--flush"><ul class="list">${items.map(({ tx, reason }) => html`<li><button type="button" class="item item--tight" data-review="${tx.id}">
      <span class="item__main"><span class="item__title"><span class="tag tag--warn">${t('pp.reason.' + (reason === 'duplicate' ? 'duplicate' : 'old'))}</span> ${typeLabel(tx)}</span>
        <span class="item__sub">${fmtDate(tx.date, { weekday: true })}${tx.note ? ' · ' + tx.note : ''}</span></span>
      <span class="item__end"><span class="item__amount amt-sm num">${formatAmount(tx.amount)}</span></span></button></li>`)}</ul></div>` : ''}
    ${archived.length ? html`<details class="archived"><summary>${t('pp.archived', { n: archived.length })}</summary>
      <div class="panel panel--flush"><ul class="list">${archived.map((tx) => html`<li><button type="button" class="item item--tight" data-review="${tx.id}">
        <span class="item__main"><span class="item__title">${typeLabel(tx)}</span><span class="item__sub">${fmtDate(tx.date)}${tx.note ? ' · ' + tx.note : ''}</span></span>
        <span class="item__end"><span class="item__amount amt-sm num muted">${formatAmount(tx.amount)}</span></span></button></li>`)}</ul></div></details>` : ''}
  </section>`;
}

/** Text search over an operation: label, note, amount and date. */
export function matches(q, parts) {
  if (!q) return true;
  return parts.join(' ').toLowerCase().includes(q.trim().toLowerCase());
}
