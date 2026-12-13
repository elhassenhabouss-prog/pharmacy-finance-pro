// Shared UI around the report engine: live A4 preview, PDF download, share and print,
// plus the statement sheet (period + language chooser) used by employee and partner accounts.

import { t, getLang } from '../i18n.js';
import { html, render } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { openSheet, toast } from '../ui/overlay.js';
import { paginate, showPages, printPages, pagesToPdfBlob, sharePdf, downloadBlob } from './engine.js';
import { isISODate, startOfMonth, endOfMonth, addMonths, startOfYear, endOfYear } from '../core/dates.js';
import { today } from '../views/shared.js';

/** Paginate a document and show it in `container`. Returns { pages, dispose }. */
export async function previewDoc(container, doc) {
  const pages = await paginate(doc);
  const dispose = showPages(container, pages);
  return { pages, dispose };
}

/**
 * Export pages. mode: 'pdf' (download) | 'share' | 'print'.
 * `btn` (optional) shows progress while the PDF is built.
 */
export async function exportPages(pages, { mode, filename, title, btn }) {
  if (mode === 'print') return printPages(pages);
  const label = btn?.innerHTML;
  if (btn) { btn.disabled = true; btn.setAttribute('aria-busy', 'true'); }
  try {
    const blob = await pagesToPdfBlob(pages, {
      onProgress: (n, total) => { if (btn) btn.textContent = t('rep.building', { n, total }); },
    });
    if (mode === 'share') {
      const r = await sharePdf(blob, filename, title);
      if (r === 'shared') toast(t('rep.shared'));
      else if (r === 'downloaded') toast(t('rep.pdfDone'));
    } else {
      downloadBlob(blob, filename);
      toast(t('rep.pdfDone'));
    }
  } catch (e) {
    console.error(e);
    toast(t('rep.pdfFail'), { type: 'error' });
  } finally {
    if (btn) { btn.disabled = false; btn.removeAttribute('aria-busy'); btn.innerHTML = label; }
  }
}

export function exportButtons() {
  return html`<div class="report-actions">
    <button type="button" class="btn btn--primary" data-export="pdf">${icon('download')}${t('rep.pdf')}</button>
    <button type="button" class="btn btn--ghost" data-export="share">${icon('share')}${t('rep.share')}</button>
    <button type="button" class="btn btn--ghost" data-export="print">${icon('printer')}${t('rep.printOnly')}</button>
  </div>`;
}

export const STATEMENT_PERIODS = ['thisMonth', 'lastMonth', 'thisYear', 'all', 'custom'];

export function statementRange(key, custom = {}) {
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

/**
 * Statement sheet: choose the period and language, preview, then PDF / share / print.
 * build(from, to, lang) -> doc ; name(from, to, lang) -> filename
 */
export function openStatementSheet({ title, build, name, period = 'thisMonth', custom = null }) {
  const st = { period, lang: getLang(), from: custom?.from || startOfMonth(today()), to: custom?.to || today(), pages: null, dispose: null, seq: 0 };
  const controls = () => html`
    <div class="stack-sm">
      <div class="field"><span class="field__label">${t('st.period')}</span>
        <div class="seg seg--wrap" role="group">${STATEMENT_PERIODS.map((k) => html`<button type="button" data-sp="${k}" aria-pressed="${String(k === st.period)}">${t('st.' + k)}</button>`)}</div></div>
      ${st.period === 'custom' ? html`<div class="form-grid form-grid--2">
        <label class="field"><span class="field__label">${t('period.from')}</span><input class="input" type="date" dir="ltr" data-sk="from" value="${st.from}" /></label>
        <label class="field"><span class="field__label">${t('period.to')}</span><input class="input" type="date" dir="ltr" data-sk="to" value="${st.to}" /></label></div>` : ''}
      <div class="field"><span class="field__label">${t('rep.lang')}</span>
        <div class="seg" role="group">${[['ar', 'العربية'], ['fr', 'Français']].map(([k, l]) => html`<button type="button" data-sl="${k}" aria-pressed="${String(k === st.lang)}" lang="${k}">${l}</button>`)}</div></div>
    </div>
    <div class="report-preview" data-preview aria-label="${t('st.preview')}"></div>`;
  const sheet = openSheet({
    title,
    wide: true,
    body: html`<div class="stack" data-ctl></div>`,
    foot: exportButtons(),
    onClose: () => st.dispose?.(),
  });
  sheet.el.classList.add('sheet--report');
  const host = sheet.el.querySelector('[data-ctl]');
  const draw = async () => {
    const { from, to } = statementRange(st.period, st);
    const y = sheet.body.scrollTop;
    render(host, controls());
    const seq = ++st.seq;
    st.dispose?.();
    const res = await previewDoc(host.querySelector('[data-preview]'), build(from, to, st.lang));
    if (seq !== st.seq) { res.dispose(); return; }
    st.pages = res.pages;
    st.dispose = res.dispose;
    sheet.body.scrollTop = y;
  };
  draw();
  sheet.el.addEventListener('click', (e) => {
    const sp = e.target.closest('[data-sp]');
    if (sp) { st.period = sp.dataset.sp; draw(); return; }
    const sl = e.target.closest('[data-sl]');
    if (sl) { st.lang = sl.dataset.sl; draw(); return; }
    const ex = e.target.closest('[data-export]');
    if (ex && st.pages) {
      const { from, to } = statementRange(st.period, st);
      exportPages(st.pages, { mode: ex.dataset.export, filename: name(from, to, st.lang), title, btn: ex });
    }
  });
  sheet.el.addEventListener('change', (e) => {
    const sk = e.target.closest('[data-sk]');
    if (sk && isISODate(sk.value)) { st[sk.dataset.sk] = sk.value; draw(); }
  });
  return sheet;
}

