// Tiny rendering helpers: escaped template literals + delegation.

import { formatAmount } from '../core/money.js';
import { currency } from '../i18n.js';

const RAW = Symbol('raw');

export function raw(s) {
  return { [RAW]: true, value: String(s ?? '') };
}

export function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function serialize(v) {
  if (v === null || v === undefined || v === false) return '';
  if (Array.isArray(v)) return v.map(serialize).join('');
  if (typeof v === 'object' && v[RAW]) return v.value;
  return esc(v);
}

/** html`<p>${userText}</p>` – interpolations are escaped unless wrapped with raw() or nested html``. */
export function html(strings, ...values) {
  let out = '';
  strings.forEach((s, i) => {
    out += s;
    if (i < values.length) out += serialize(values[i]);
  });
  return raw(out);
}

export function render(el, tpl) {
  el.innerHTML = typeof tpl === 'string' ? tpl : tpl.value;
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/** Delegated listener: on(root, 'click', '[data-act]', (e, el) => …) */
export function on(root, type, selector, fn, opts) {
  const handler = (e) => {
    const el = e.target.closest(selector);
    if (el && root.contains(el)) fn(e, el);
  };
  root.addEventListener(type, handler, opts);
  return () => root.removeEventListener(type, handler, opts);
}

/** Amount markup with currency, colour by sign when asked. */
export function money(value, { cur = true, sign = false, tone = false, cls = '' } = {}) {
  const n = Number(value);
  const toneCls = tone && Number.isFinite(n) ? (n < 0 ? ' neg' : n > 0 ? ' pos' : '') : '';
  return html`<span class="amount num${raw(toneCls)}${raw(cls ? ' ' + cls : '')}">${formatAmount(value, { sign })}${cur ? html`<span class="cur">${currency()}</span>` : ''}</span>`;
}

export function debounce(fn, ms = 150) {
  let t;
  return (...a) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
}

export function download(filename, content, type = 'application/json') {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function readFileText(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsText(file, 'utf-8');
  });
}

export function readFileDataURL(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(file);
  });
}

/** Initials for an avatar */
export function initials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '·';
  return (parts[0][0] + (parts[1]?.[0] || '')).toUpperCase();
}
