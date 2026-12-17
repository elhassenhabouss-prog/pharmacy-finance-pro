// Amounts are never cut off. On a narrow phone a long figure such as 10,745,970 may not fit the
// space its card gives it; instead of hiding digits behind "…", its font is reduced just enough
// to show the whole number (amount input fields included). Nothing changes when the figure already fits. Report pages are left
// alone: the A4 engine lays them out itself.

const SEL = '.num, .amount, .item__amount, .hero__amount, .kv__value, .resultbar__amount, input[inputmode=decimal]';
const MIN_PX = 10;

function fitOne(el) {
  if (el.closest('.rp-page, .rp-measure, .rp-viewer')) return;
  if (el.dataset.fit) { el.style.fontSize = ''; el.style.whiteSpace = ''; el.style.overflowWrap = ''; el.style.textOverflow = ''; }
  const w = el.clientWidth;
  if (!w) return; // inline or hidden: its container is measured instead
  const sw = el.scrollWidth;
  if (sw <= w + 1) { delete el.dataset.fit; return; }
  const cs = getComputedStyle(el);
  const pad = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
  const base = parseFloat(cs.fontSize) || 14;
  const room = Math.max(1, w - pad), need = Math.max(1, sw - pad);
  el.style.fontSize = Math.max(MIN_PX, Math.floor(((base * room) / need) * 10) / 10) + 'px';
  el.dataset.fit = '1';
  // still too long at the smallest size: let it wrap to a second line rather than hide digits
  if (el.tagName !== 'INPUT' && el.scrollWidth > el.clientWidth + 1) { el.style.whiteSpace = 'normal'; el.style.overflowWrap = 'anywhere'; el.style.textOverflow = 'clip'; }
}

export function fitAmounts(root = document) {
  for (const el of root.querySelectorAll(SEL)) fitOne(el);
}

/** Keep every amount on screen fitted: after each render, resize and font load. */
export function watchAmounts() {
  let queued = false;
  const run = () => { queued = false; fitAmounts(); };
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(run); } };
  new MutationObserver(queue).observe(document.body, { childList: true, subtree: true, characterData: true });
  window.addEventListener('resize', queue);
  document.addEventListener('input', (e) => { if (e.target?.inputMode === 'decimal') queue(); });
  document.fonts?.ready.then(queue);
  queue();
}
