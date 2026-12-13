// Sheets (native <dialog>), confirmation dialogs and toasts.

import { html, esc, render, raw } from './dom.js';
import { icon } from './icons.js';
import { t } from '../i18n.js';

const openSheets = [];

/**
 * openSheet({ title, body, foot, wide, onMount, onClose, dismissible })
 * body / foot: html`` templates. Returns { el, body, close, setBody }.
 */
export function openSheet({ title, body = '', foot = '', wide = false, onMount, onClose, dismissible = true, label } = {}) {
  const dlg = document.createElement('dialog');
  dlg.className = 'sheet' + (wide ? ' sheet--wide' : '');
  const titleId = 'sh-' + Math.random().toString(36).slice(2, 8);
  dlg.setAttribute('aria-labelledby', titleId);
  render(dlg, html`
    <div class="sheet__grip" aria-hidden="true"></div>
    <div class="sheet__head">
      <h2 class="sheet__title" id="${titleId}">${title}</h2>
      ${dismissible ? html`<button type="button" class="icon-btn" data-close aria-label="${t('c.close')}">${icon('x')}</button>` : ''}
    </div>
    <div class="sheet__body"></div>
    <div class="sheet__foot" ${foot ? '' : raw('hidden')}></div>
  `);
  if (label) dlg.setAttribute('aria-label', label);
  const bodyEl = dlg.querySelector('.sheet__body');
  const footEl = dlg.querySelector('.sheet__foot');
  render(bodyEl, body);
  if (foot) render(footEl, foot);
  document.body.appendChild(dlg);

  let closed = false;
  const api = {
    el: dlg,
    body: bodyEl,
    foot: footEl,
    setBody(tpl) { render(bodyEl, tpl); },
    setFoot(tpl) { render(footEl, tpl); footEl.hidden = !tpl; },
    close(result) {
      if (closed) return;
      closed = true;
      const finish = () => {
        dlg.close();
        dlg.remove();
        const i = openSheets.indexOf(api);
        if (i > -1) openSheets.splice(i, 1);
        onClose?.(result);
      };
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return finish();
      dlg.classList.add('closing');
      setTimeout(finish, 170);
    },
  };
  dlg.addEventListener('cancel', (e) => {
    e.preventDefault();
    if (dismissible) api.close();
  });
  dlg.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) return api.close();
    // click on backdrop: the dialog element itself receives the event outside its box
    if (dismissible && e.target === dlg) {
      const r = dlg.getBoundingClientRect();
      const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      if (!inside) api.close();
    }
  });
  dlg.showModal();
  openSheets.push(api);
  onMount?.(api);
  // focus first meaningful field
  requestAnimationFrame(() => {
    const f = dlg.querySelector('[autofocus], .sheet__body input:not([type=hidden]):not([readonly]), .sheet__body select, .sheet__body textarea');
    if (f && !matchMedia('(pointer: coarse)').matches) f.focus();
  });
  return api;
}

export function closeAllSheets() {
  [...openSheets].forEach((s) => s.close());
}

/**
 * confirmDialog({ title, body, confirm, danger, requireText }) -> Promise<boolean>
 */
export function confirmDialog({ title, body = '', confirm = t('c.confirm'), danger = false, requireText = null, extra = '' }) {
  return new Promise((resolve) => {
    let ok = false;
    const sheet = openSheet({
      title,
      body: html`
        <div class="stack-sm">
          ${body ? html`<p class="ink-2" style="font-size:var(--fs-14)">${body}</p>` : ''}
          ${extra}
          ${requireText ? html`<label class="field"><span class="field__label">${t('set.wipeConfirm')}</span><input class="input" data-require autocomplete="off" /></label>` : ''}
        </div>`,
      foot: html`
        <button type="button" class="btn btn--ghost" data-close>${t('c.cancel')}</button>
        <button type="button" class="btn ${danger ? 'btn--danger' : 'btn--primary'}" data-ok ${requireText ? raw('disabled') : ''}>${confirm}</button>`,
      onClose: () => resolve(ok),
    });
    const okBtn = sheet.el.querySelector('[data-ok]');
    okBtn.addEventListener('click', () => { ok = true; sheet.close(); });
    if (requireText) {
      const input = sheet.el.querySelector('[data-require]');
      input.addEventListener('input', () => { okBtn.disabled = input.value.trim() !== requireText; });
    }
    if (!requireText) setTimeout(() => okBtn.focus(), 30);
  });
}

// ---------------- toasts ----------------
let toastRoot;
export function toast(message, { type = 'ok', action = null, timeout = 3600 } = {}) {
  if (!toastRoot) {
    toastRoot = document.createElement('div');
    toastRoot.className = 'toasts';
    toastRoot.setAttribute('role', 'status');
    toastRoot.setAttribute('aria-live', 'polite');
    document.body.appendChild(toastRoot);
  }
  const el = document.createElement('div');
  el.className = 'toast' + (type === 'error' ? ' toast--error' : '');
  el.innerHTML = `${icon(type === 'error' ? 'alert' : 'check').value}<span class="grow">${esc(message)}</span>${action ? `<button type="button" class="btn">${esc(action.label)}</button>` : ''}`;
  toastRoot.appendChild(el);
  const remove = () => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 170);
  };
  if (action) {
    el.querySelector('button').addEventListener('click', () => { action.fn(); remove(); });
  }
  setTimeout(remove, action ? Math.max(timeout, 6000) : timeout);
  return { close: remove };
}
