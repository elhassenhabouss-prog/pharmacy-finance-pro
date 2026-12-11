// Report engine: lays a report out on real A4 pages (793×1122 px), then shows, prints or
// exports those same pages. Pagination is done here, not by the browser, so every output
// gets identical pages, a running header, "page X of Y" and tables that split only between
// rows with the header repeated.
//
// A document is { lang, header, blocks, labels }:
//   header : { name, contact, logo (html), kicker, period, meta }
//   blocks : { html }                                  atomic block, moved whole to the next page
//            { table: { title, cols, rows, total } }   splits between rows; title + head repeat
//              cols  : [{ label, num, cls }]
//              rows  : [{ cells: [html…], cls }]
//   labels : { page: 'صفحة {n} من {total}', cont: '(تابع)', generated, app }

import { jpegPagesToPdf } from './pdf.js';

const PAGE_W = 793;
const PAGE_H = 1122;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function el(htmlStr) {
  const t = document.createElement('template');
  t.innerHTML = htmlStr.trim();
  return t.content.firstElementChild;
}

function pageShell(doc, index) {
  const h = doc.header;
  const dir = doc.lang === 'ar' ? 'rtl' : 'ltr';
  const head = index === 0
    ? `<header class="rp-head">
        <div class="rp-brand"><span class="rp-logo">${h.logo || ''}</span>
          <div style="min-width:0"><div class="rp-name">${esc(h.name)}</div>${h.contactHtml ? `<div class="rp-contact">${h.contactHtml}</div>` : ''}</div></div>
        <div class="rp-title"><span class="rp-kicker">${esc(h.kicker)}</span><div class="rp-period">${h.periodHtml || esc(h.period)}</div>${h.meta ? `<div class="rp-meta">${esc(h.meta)}</div>` : ''}</div>
      </header>`
    : `<div class="rp-run"><b>${esc(h.name)}</b><span>${esc(h.kicker)} · ${h.periodHtml || esc(h.period)}</span></div>`;
  return el(`<section class="rp-page" dir="${dir}" lang="${doc.lang}">${head}<div class="rp-body"></div>
    <footer class="rp-foot"><span>${esc(doc.labels.generated)}</span><span><b>${esc(doc.labels.app)}</b></span><span class="rp-pno"></span></footer></section>`);
}

function tableShell(tb, cont, contLabel) {
  const head = tb.cols.map((c) => `<th class="${c.num ? 'n' : ''} ${c.cls || ''}">${esc(c.label)}</th>`).join('');
  const title = tb.title ? `<h2 class="rp-h2">${esc(tb.title)}${tb.note && !cont ? ` <small>${esc(tb.note)}</small>` : ''}${cont ? ` <span class="rp-cont">${esc(contLabel)}</span>` : ''}</h2>` : '';
  return el(`<div class="rp-sec">${title}<table class="rp-t"><thead><tr>${head}</tr></thead><tbody></tbody></table></div>`);
}

function rowEl(tb, row) {
  const tr = document.createElement('tr');
  if (row.cls) tr.className = row.cls;
  tr.innerHTML = row.cells.map((c, i) => {
    const col = tb.cols[i] || {};
    const cls = [col.num ? 'n' : '', col.cls || '', row.cellCls?.[i] || ''].filter(Boolean).join(' ');
    return `<td${cls ? ` class="${cls}"` : ''}${row.span && i === 0 ? ` colspan="${row.span}"` : ''}>${c}</td>`;
  }).join('');
  return tr;
}

const overflows = (body) => body.scrollHeight > body.clientHeight + 1;

/** Lay the document out; returns an array of page elements (detached). */
export async function paginate(doc) {
  if (document.fonts?.ready) await document.fonts.ready;
  const host = document.createElement('div');
  host.className = 'rp-measure';
  document.body.appendChild(host);
  const pages = [];
  let body;
  const newPage = () => {
    const p = pageShell(doc, pages.length);
    host.appendChild(p);
    pages.push(p);
    body = p.querySelector('.rp-body');
    return body;
  };
  newPage();

  try {
    for (const block of doc.blocks) {
      if (!block) continue;
      if (block.table) {
        const tb = block.table;
        let wrap = tableShell(tb, false, doc.labels.cont);
        body.appendChild(wrap);
        if (overflows(body) && body.children.length > 1) { wrap.remove(); newPage(); body.appendChild(wrap); }
        let tbody = wrap.querySelector('tbody');
        const all = [...tb.rows, ...(tb.total ? [{ ...tb.total, cls: 'tot ' + (tb.total.cls || '') }] : [])];
        for (const row of all) {
          const tr = rowEl(tb, row);
          tbody.appendChild(tr);
          if (!overflows(body)) continue;
          tr.remove();
          if (!tbody.children.length) {
            // not even one row fits under the title: move the whole table start to a new page
            wrap.remove();
            newPage();
            body.appendChild(wrap);
          } else {
            newPage();
            wrap = tableShell(tb, true, doc.labels.cont);
            body.appendChild(wrap);
            tbody = wrap.querySelector('tbody');
          }
          tbody.appendChild(tr);
        }
      } else {
        const node = el(block.html);
        if (!node) continue;
        body.appendChild(node);
        if (overflows(body) && body.children.length > 1) {
          node.remove();
          newPage();
          body.appendChild(node);
        }
      }
    }
    const total = pages.length;
    pages.forEach((p, i) => {
      p.querySelector('.rp-pno').textContent = doc.labels.page.replace('{n}', i + 1).replace('{total}', total);
    });
  } finally {
    host.remove();
  }
  return pages;
}

/** Render pages into a container, scaled to its width. Returns a cleanup function. */
export function showPages(container, pages) {
  container.innerHTML = '';
  const viewer = document.createElement('div');
  viewer.className = 'rp-viewer';
  for (const p of pages) {
    const sheet = document.createElement('div');
    sheet.className = 'rp-sheet';
    sheet.appendChild(p.cloneNode(true));
    viewer.appendChild(sheet);
  }
  container.appendChild(viewer);
  const fit = () => {
    const w = container.clientWidth || PAGE_W;
    viewer.style.setProperty('--rp-z', String(Math.min(1, (w - 2) / PAGE_W)));
  };
  fit();
  const ro = new ResizeObserver(() => requestAnimationFrame(fit));
  ro.observe(container);
  return () => ro.disconnect();
}

/** Print the pages through the browser (vector output, "Save as PDF" in the dialog). */
export function printPages(pages) {
  let host = document.getElementById('print-root');
  if (!host) {
    host = document.createElement('div');
    host.id = 'print-root';
    document.body.appendChild(host);
  }
  host.innerHTML = '';
  for (const p of pages) host.appendChild(p.cloneNode(true));
  document.documentElement.classList.add('printing');
  const done = () => {
    document.documentElement.classList.remove('printing');
    host.innerHTML = '';
    window.removeEventListener('afterprint', done);
  };
  window.addEventListener('afterprint', done);
  const imgs = [...host.querySelectorAll('img')];
  return Promise.all(imgs.map((im) => (im.complete ? null : new Promise((r) => { im.onload = im.onerror = r; }))))
    .then(() => new Promise((r) => setTimeout(() => { window.print(); r(); }, 60)));
}

// ---------------- PDF file (for download and sharing) ----------------

let cssCache = null;
let fontCache = null;

async function reportCss() {
  if (!cssCache) cssCache = await fetch(new URL('../../css/report.css', import.meta.url)).then((r) => r.text());
  return cssCache;
}

const toDataURL = (blob) => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(blob); });

/** @font-face rules with the typeface inlined (Arabic + Latin, 400/600/700); '' if unavailable. */
async function embeddedFonts() {
  if (fontCache !== null) return fontCache;
  try {
    const link = [...document.querySelectorAll('link[rel="stylesheet"]')].find((l) => l.href.includes('fonts.googleapis.com'));
    if (!link) return (fontCache = '');
    const css = await fetch(link.href, { mode: 'cors', credentials: 'omit' }).then((r) => (r.ok ? r.text() : ''));
    const blocks = [...css.matchAll(/\/\*\s*([\w-]+)\s*\*\/\s*(@font-face\s*{[^}]*})/g)]
      .filter((m) => (m[1] === 'arabic' || m[1] === 'latin') && /font-weight:\s*(400|600|700)/.test(m[2]))
      .map((m) => m[2]);
    const out = await Promise.all(blocks.map(async (b) => {
      const url = b.match(/url\(([^)]+)\)/)?.[1]?.replace(/['"]/g, '');
      if (!url) return '';
      const blob = await fetch(url, { mode: 'cors', credentials: 'omit' }).then((r) => (r.ok ? r.blob() : null));
      return blob ? b.replace(/url\([^)]+\)/, `url(${await toDataURL(blob)})`) : '';
    }));
    fontCache = out.join('\n');
  } catch {
    fontCache = '';
  }
  return fontCache;
}

async function rasterise(page, css, scale) {
  const xhtml = new XMLSerializer().serializeToString(page);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${PAGE_W}" height="${PAGE_H}"><foreignObject x="0" y="0" width="${PAGE_W}" height="${PAGE_H}"><div xmlns="http://www.w3.org/1999/xhtml"><style>${css}</style>${xhtml}</div></foreignObject></svg>`;
  const img = new Image();
  img.decoding = 'sync';
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(PAGE_W * scale);
  canvas.height = Math.round(PAGE_H * scale);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.9));
  return { bytes: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height };
}

/** Build a PDF file from the pages (one high-resolution image per A4 page). */
export async function pagesToPdfBlob(pages, { scale = 2, onProgress } = {}) {
  const css = (await embeddedFonts()) + '\n' + (await reportCss());
  const images = [];
  for (let i = 0; i < pages.length; i++) {
    images.push(await rasterise(pages[i], css, scale));
    onProgress?.(i + 1, pages.length);
  }
  return new Blob([jpegPagesToPdf(images)], { type: 'application/pdf' });
}

/** Share a PDF through the system share sheet when supported, otherwise download it. */
export async function sharePdf(blob, filename, title) {
  const file = new File([blob], filename, { type: 'application/pdf' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title });
      return 'shared';
    } catch (e) {
      if (e?.name === 'AbortError') return 'cancelled';
    }
  }
  downloadBlob(blob, filename);
  return 'downloaded';
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
