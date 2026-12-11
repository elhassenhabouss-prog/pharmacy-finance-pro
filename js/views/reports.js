// Reports: daily / weekly / monthly / annual / custom, in Arabic or French.
// Laid out on real A4 pages by js/report/engine.js, then previewed, printed, saved as PDF or shared.

import { state } from '../data/store.js';
import { t, getLang } from '../i18n.js';
import { html, render, on, raw } from '../ui/dom.js';
import { isISODate, startOfWeek, addDays, startOfMonth, endOfMonth, startOfYear, endOfYear } from '../core/dates.js';
import { setTopbar } from '../app.js';
import { segmented, today } from './shared.js';
import { financialReport, fileName } from '../report/docs.js';
import { previewDoc, exportPages, exportButtons } from '../report/viewer.js';

const TYPES = ['daily', 'weekly', 'monthly', 'annual', 'custom'];
const ui = { type: 'monthly', date: null, from: null, to: null, lang: null, banks: true, expenses: true };

function rangeFor() {
  const d = ui.date || today();
  switch (ui.type) {
    case 'daily': return { from: d, to: d };
    case 'weekly': { const s = startOfWeek(d); return { from: s, to: addDays(s, 6) }; }
    case 'monthly': return { from: startOfMonth(d), to: endOfMonth(d) };
    case 'annual': return { from: startOfYear(d), to: endOfYear(d) };
    default: return { from: ui.from || startOfMonth(today()), to: ui.to || today() };
  }
}

export function mount({ root, query }) {
  if (TYPES.includes(query.type)) ui.type = query.type;
  if (isISODate(query.date)) ui.date = query.date;
  if (isISODate(query.from)) ui.from = query.from;
  if (isISODate(query.to)) ui.to = query.to;
  if (!ui.lang) ui.lang = getLang();
  if (!ui.date) ui.date = state.dailyRecords[0]?.date || today();

  setTopbar({ title: t('rep.title'), back: '#/more' });

  let pages = null;
  let dispose = null;
  let seq = 0;
  const docFor = () => {
    const { from, to } = rangeFor();
    return financialReport({ type: ui.type, from, to, lang: ui.lang, banks: ui.banks, expenses: ui.expenses });
  };
  const nameFor = () => {
    const { from, to } = rangeFor();
    const key = ui.type === 'monthly' ? from.slice(0, 7) : ui.type === 'annual' ? from.slice(0, 4) : from === to ? from : `${from}_${to}`;
    return fileName('report', ui.type, key, ui.lang);
  };

  const draw = async () => {
    const { from, to } = rangeFor();
    const dateInput = (() => {
      if (ui.type === 'custom') return html`<div class="form-grid form-grid--2">
        <label class="field"><span class="field__label">${t('period.from')}</span><input class="input" type="date" dir="ltr" data-k="from" value="${from}" /></label>
        <label class="field"><span class="field__label">${t('period.to')}</span><input class="input" type="date" dir="ltr" data-k="to" value="${to}" /></label></div>`;
      if (ui.type === 'monthly') return html`<label class="field"><span class="field__label">${t('f.month')}</span><input class="input" type="month" dir="ltr" data-k="month" value="${ui.date.slice(0, 7)}" /></label>`;
      if (ui.type === 'annual') {
        const years = [...new Set([today().slice(0, 4), ...state.dailyRecords.map((r) => r.date.slice(0, 4))])].sort().reverse();
        return html`<label class="field"><span class="field__label">${t('rep.yearOf')}</span><select class="select" data-k="year">${years.map((y) => html`<option ${y === ui.date.slice(0, 4) ? raw('selected') : ''}>${y}</option>`)}</select></label>`;
      }
      return html`<label class="field"><span class="field__label">${ui.type === 'weekly' ? t('rep.weekOf') : t('f.date')}</span><input class="input" type="date" dir="ltr" data-k="date" value="${ui.date}" max="${today()}" /></label>`;
    })();

    render(root, html`<div class="stack report-screen">
      <div class="stack-sm">
        ${segmented(TYPES.map((k) => [k, t('rep.s.' + k)]), ui.type, 'data-type')}
        ${dateInput}
        <div class="row wrap" style="gap:var(--s-4)">
          <div class="field" style="min-width:160px"><span class="field__label">${t('rep.lang')}</span>
            ${segmented([['ar', 'العربية'], ['fr', 'Français']], ui.lang, 'data-lang')}</div>
          <fieldset class="field" style="border:0;padding:0;margin:0"><legend class="field__label">${t('rep.sections')}</legend>
            <div class="row wrap" style="gap:var(--s-4)">
              <label class="check"><input type="checkbox" data-opt="expenses" ${ui.expenses ? raw('checked') : ''} /><span>${t('rep.includeExpenses')}</span></label>
              <label class="check"><input type="checkbox" data-opt="banks" ${ui.banks ? raw('checked') : ''} /><span>${t('rep.includeBanks')}</span></label>
            </div></fieldset>
        </div>
        ${exportButtons()}
        <p class="muted" style="font-size:var(--fs-12)">${t('rep.hint2')}</p>
      </div>
      <div class="report-preview" data-preview aria-label="${t('rep.preview')}"></div>
    </div>`);
    const my = ++seq;
    dispose?.();
    pages = null;
    const res = await previewDoc(root.querySelector('[data-preview]'), docFor());
    if (my !== seq) { res.dispose(); return; }
    pages = res.pages;
    dispose = res.dispose;
  };

  draw();
  if (query.auto) setTimeout(() => root.querySelector('[data-preview]')?.scrollIntoView({ behavior: 'smooth' }), 150);

  const offs = [
    on(root, 'click', '[data-type]', (e, el) => { ui.type = el.dataset.type; draw(); }),
    on(root, 'click', '[data-lang]', (e, el) => { ui.lang = el.dataset.lang; draw(); }),
    on(root, 'change', '[data-opt]', (e, el) => { ui[el.dataset.opt] = el.checked; draw(); }),
    on(root, 'change', '[data-k]', (e, el) => {
      const k = el.dataset.k;
      const v = el.value;
      if (k === 'month' && /^\d{4}-\d{2}$/.test(v)) ui.date = v + '-01';
      else if (k === 'year') ui.date = v + '-01-01';
      else if (k === 'date' && isISODate(v)) ui.date = v;
      else if ((k === 'from' || k === 'to') && isISODate(v)) ui[k] = v;
      draw();
    }),
    on(root, 'click', '[data-export]', async (e, el) => {
      if (!pages) return;
      exportPages(pages, { mode: el.dataset.export, filename: nameFor(), title: t('rep.' + ui.type), btn: el });
    }),
  ];
  return () => { offs.forEach((f) => f()); dispose?.(); seq++; };
}
