// Application shell, router and lifecycle.

import { state, load, subscribe, saveSettings } from './data/store.js';
import { requestPersistence } from './data/db.js';
import { setLang, t, getLang } from './i18n.js';
import { html, render, esc, raw } from './ui/dom.js';
import { icon, LOGO_SVG } from './ui/icons.js';
import { closeAllSheets, toast } from './ui/overlay.js';
import { formatAmount, parseAmount } from './core/money.js';
import { watchAmounts } from './ui/fit.js';

import * as home from './views/home.js';
import * as entry from './views/entry.js';
import * as ledger from './views/ledger.js';
import * as banks from './views/banks.js';
import * as staff from './views/staff.js';
import * as partners from './views/partners.js';
import * as analytics from './views/analytics.js';
import * as reports from './views/reports.js';
import * as settings from './views/settings.js';
import * as more from './views/more.js';

const ROUTES = {
  home, entry, ledger, banks, staff, partners, analytics, reports, settings, more,
};

const NAV = [
  { group: 'nav.daily', items: [['home', 'home'], ['ledger', 'ledger'], ['entry', 'plus']] },
  { group: 'nav.accounts', items: [['banks', 'payApp'], ['staff', 'users'], ['partners', 'partners']] },
  { group: 'nav.insight', items: [['analytics', 'chart'], ['reports', 'report']] },
];
const TABS = [['home', 'home'], ['ledger', 'ledger'], ['entry', 'plus'], ['banks', 'payApp'], ['more', 'more']];
const MORE_CHILDREN = new Set(['more', 'staff', 'partners', 'analytics', 'reports', 'settings']);

let current = null; // { name, view, teardown }
let pendingGuard = null; // async () => boolean, set by views with unsaved changes

export function setLeaveGuard(fn) { pendingGuard = fn; }

export function parseHash() {
  const h = location.hash.replace(/^#\/?/, '');
  const [path, qs] = h.split('?');
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  const query = Object.fromEntries(new URLSearchParams(qs || ''));
  return { name: parts[0] || 'home', params: parts.slice(1), query };
}

export function go(path, { replace = false } = {}) {
  const url = '#/' + path.replace(/^#?\/?/, '');
  if (replace) history.replaceState(null, '', url);
  else history.pushState(null, '', url);
  route();
}

// ---------------- theme ----------------
const mq = matchMedia('(prefers-color-scheme: dark)');
export function applyTheme() {
  const pref = state.settings.theme || 'auto';
  const resolved = pref === 'auto' ? (mq.matches ? 'dark' : 'light') : pref;
  document.documentElement.dataset.theme = resolved;
  try {
    localStorage.setItem('cp-theme', pref);
    localStorage.setItem('cp-lang', state.settings.lang || 'ar');
  } catch {}
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', resolved === 'dark' ? '#0A1311' : '#F5F3ED');
}
mq.addEventListener?.('change', applyTheme);

// ---------------- shell ----------------
function pharmacyName() {
  const s = state.settings;
  return (getLang() === 'fr' ? s.pharmacyNameFr || s.pharmacyName : s.pharmacyName || s.pharmacyNameFr) || t('app.name');
}

function brandmark() {
  const src = state.settings.pharmacyLogo;
  return html`<a class="brandmark" href="#/home" aria-label="${t('nav.home')}">
    <span class="brandmark__logo">${src ? html`<img src="${src}" alt="" />` : raw(LOGO_SVG)}</span>
    <span class="brandmark__name">${pharmacyName()}${pharmacyName() !== t('app.name') ? html`<small>${t('app.name')}</small>` : ''}</span>
  </a>`;
}

function renderShell() {
  const root = document.getElementById('app');
  render(root, html`
    <a class="skip" href="#view">${t('c.skip')}</a>
    <div class="shell">
      <aside class="sidebar" aria-label="${t('c.menu')}">
        ${brandmark()}
        <a class="btn btn--primary side-cta" href="#/entry">${icon('plus')}${t('home.record')}</a>
        ${NAV.map((g) => html`
          <nav class="side-group" aria-label="${t(g.group)}">
            <div class="side-group__label">${t(g.group)}</div>
            ${g.items.filter(([n]) => n !== 'entry').map(([n, ic]) => html`<a class="side-link" href="#/${n}" data-nav="${n}">${icon(ic)}<span>${t('nav.' + n)}</span></a>`)}
          </nav>`)}
        <nav class="side-group">
          <a class="side-link" href="#/settings" data-nav="settings">${icon('settings')}<span>${t('nav.settings')}</span></a>
        </nav>
        <div class="sidebar__foot" id="side-foot"></div>
      </aside>
      <div class="main">
        <header class="topbar" id="topbar"><div class="topbar__inner" id="topbar-inner"></div></header>
        <div id="banner"></div>
        <main id="view" tabindex="-1"></main>
      </div>
    </div>
    <nav class="tabbar" aria-label="${t('c.menu')}">
      ${TABS.map(([n, ic]) => html`<a class="tab ${n === 'entry' ? 'tab--primary' : ''}" href="#/${n}" data-nav="${n}"><span class="tab__ico">${icon(ic)}</span><span>${t('nav.' + n)}</span></a>`)}
    </nav>
  `);
  updateFoot();
  window.addEventListener('scroll', onScroll, { passive: true });
}

function updateFoot() {
  const foot = document.getElementById('side-foot');
  if (!foot) return;
  foot.textContent = navigator.onLine ? `v3.4 · ${t('set.installed')}` : t('c.offline');
}

function onScroll() {
  document.getElementById('topbar')?.classList.toggle('scrolled', window.scrollY > 4);
}

function markNav(name) {
  document.querySelectorAll('[data-nav]').forEach((a) => {
    const n = a.dataset.nav;
    const activeTab = a.classList.contains('tab') ? (n === name || (n === 'more' && MORE_CHILDREN.has(name))) : n === name;
    if (activeTab) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
}

/** Views call this to fill the top bar. */
export function setTopbar({ title = '', sub = '', back = null, actions = '', brand = false } = {}) {
  const el = document.getElementById('topbar-inner');
  if (!el) return;
  render(el, html`
    ${back ? html`<a class="icon-btn" href="${back}" aria-label="${t('c.back')}" data-back>${icon('back', 'icon flip-rtl')}</a>` : ''}
    ${brand ? html`<div class="topbar__brand grow">${brandmark()}</div><div class="topbar__title" style="display:none"></div>` : html`<h1 class="topbar__title">${title}${sub ? html`<span class="topbar__sub">${sub}</span>` : ''}</h1>`}
    ${actions}
  `);
  if (brand) {
    // On desktop the sidebar already shows the brand: show a page title instead
    const tt = el.querySelector('.topbar__title');
    tt.textContent = title;
    if (matchMedia('(min-width:1024px)').matches) { tt.style.display = ''; }
  }
  document.title = (title ? title + ' · ' : '') + t('app.name');
}

// ---------------- routing ----------------
async function route(opts = {}) {
  const { name, params, query } = parseHash();
  const view = ROUTES[name];
  if (pendingGuard && current && current.name === 'entry' && name !== 'entry') {
    const ok = await pendingGuard();
    if (!ok) {
      history.pushState(null, '', current.hash);
      return;
    }
  }
  if (!opts.keepSheets) { pendingGuard = null; closeAllSheets(); }
  current?.teardown?.();
  const main = document.getElementById('view');
  if (!view) {
    render(main, html`<div class="page"><div class="empty"><div class="empty__mark">${icon('info')}</div><h2>${t('c.notFound')}</h2><a class="btn btn--primary" href="#/home">${t('c.goHome')}</a></div></div>`);
    setTopbar({ title: t('c.notFound') });
    markNav('');
    current = null;
    return;
  }
  const page = document.createElement('div');
  page.className = 'page';
  main.replaceChildren(page);
  markNav(name);
  const prevName = current?.name;
  current = { name, view, hash: location.hash, params, query, page };
  try {
    const res = view.mount({ root: page, params, query, go });
    current.teardown = typeof res === 'function' ? res : res?.teardown;
    current.live = res?.live !== false;
  } catch (err) {
    console.error(err);
    renderError(page, err);
  }
  if (prevName !== name) {
    window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
  }
}

function renderError(page, err) {
  render(page, html`<div class="empty"><div class="empty__mark">${icon('alert')}</div><h2>${t('c.errorTitle')}</h2><p class="muted">${String(err?.message || err)}</p><button class="btn btn--primary" type="button" data-retry>${t('c.retry')}</button></div>`);
  page.querySelector('[data-retry]')?.addEventListener('click', () => route());
}

function rerender() {
  if (!current || current.live === false) return;
  const y = window.scrollY;
  route({ keepSheets: true }).then(() => window.scrollTo(0, y));
}

// ---------------- boot ----------------
// Every amount field (inputmode=decimal) shows its value with the same comma grouping as the
// rest of the app once the user leaves it: "12500" → "12,500". Display only; forms parse it back.
function formatAmountFields() {
  document.addEventListener('focusout', (e) => {
    const el = e.target;
    if (!(el instanceof HTMLInputElement) || el.inputMode !== 'decimal' || el.readOnly || el.disabled) return;
    const p = parseAmount(el.value, { allowEmpty: true, allowNegative: true });
    if (!p.ok || p.value === null) return;
    const next = formatAmount(p.value);
    if (next === el.value) return;
    el.value = next;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function boot() {
  formatAmountFields();
  watchAmounts();
  await load();
  setLang(state.settings.lang || 'ar');
  globalThis.__currency = state.settings.currency || 'MRU';
  applyTheme();
  renderShell();
  subscribe((what) => {
    if (what === 'settings') {
      setLang(state.settings.lang || 'ar');
      globalThis.__currency = state.settings.currency || 'MRU';
      applyTheme();
      renderShell();
      route();
      return;
    }
    if (what === 'import') {
      renderShell();
    }
    rerender();
  });
  window.addEventListener('popstate', () => route());
  window.addEventListener('hashchange', () => { if (current?.hash !== location.hash) route(); });
  window.addEventListener('online', () => { updateFoot(); renderBanner(); });
  window.addEventListener('offline', () => { updateFoot(); renderBanner(); });
  if (!location.hash) history.replaceState(null, '', '#/home');
  await route();
  renderBanner();
  document.documentElement.classList.remove('booting');
  requestPersistence().then((p) => { globalThis.__persisted = p; });
  registerSW();
}

function renderBanner() {
  const b = document.getElementById('banner');
  if (!b) return;
  if (!state.persistent) {
    render(b, html`<div class="banner" role="alert">${icon('alert')}<span>${t('set.memoryOnly')}</span></div>`);
  } else if (!navigator.onLine) {
    render(b, html`<div class="banner" style="background:var(--accent-soft);color:var(--ink-2)">${icon('offline')}<span>${t('c.offline')}</span></div>`);
  } else b.innerHTML = '';
}

function registerSW() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  // Offer a downloaded update. Only the app files change: data in IndexedDB is never touched.
  // one offer at a time: the same waiting worker can be reported both at launch and by an update check
  let offered = null;
  let note = null;
  const offer = (w) => {
    if (!w || !navigator.serviceWorker.controller || w === offered) return;
    offered = w;
    note?.close();
    note = toast(t('c.updateReady'), { action: { label: t('c.reload'), fn: () => { w.postMessage('skipWaiting'); } }, timeout: 30000 });
  };
  navigator.serviceWorker.register('./sw.js').then((reg) => {
    // an update downloaded earlier but not applied yet (the message was missed): offer it again
    if (reg.waiting) offer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => { if (w.state === 'installed') offer(w); });
    });
    // installed apps can stay open for days: look for a new version when they come back to the front
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && navigator.onLine) reg.update().catch(() => {}); });
  }).catch((e) => console.warn('SW', e));
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloaded) return;
    reloaded = true;
    location.reload();
  });
}

window.addEventListener('error', (e) => {
  // Browsers report the benign "ResizeObserver loop" notice as an error event without an Error object.
  if (!e.error && /ResizeObserver/.test(e.message || '')) return;
  console.error('Unhandled', e.error || e.message);
});
window.addEventListener('unhandledrejection', (e) => {
  console.error(e.reason);
  toast(t('err.generic'), { type: 'error' });
});

boot();

export { pharmacyName, esc };
