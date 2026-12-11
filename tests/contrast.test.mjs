// WCAG 2.x contrast checks for the semantic colour tokens, read straight from css/tokens.css
// so the test fails if someone changes a token to an unreadable value.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../css/tokens.css', import.meta.url), 'utf8');

function block(selector) {
  const i = css.indexOf(selector + ' {');
  assert.ok(i >= 0, `missing ${selector}`);
  return css.slice(i, css.indexOf('\n}', i));
}
function vars(text) {
  const out = {};
  for (const m of text.matchAll(/--([\w-]+):\s*([^;]+);/g)) out[m[1]] = m[2].trim();
  return out;
}
const root = { ...vars(block(':root')), ...vars(block("[data-theme='light']")) };
const dark = { ...root, ...vars(block("[data-theme='dark']")) };

function resolve(map, value) {
  let v = value;
  for (let i = 0; i < 10 && v.startsWith('var('); i++) v = map[v.slice(6, -1)];
  return v;
}
function rgba(v) {
  if (v.startsWith('#')) {
    const h = v.slice(1);
    return [0, 2, 4].map((k) => parseInt(h.slice(k, k + 2), 16)).concat(1);
  }
  const m = v.match(/rgba?\(([^)]+)\)/);
  const p = m[1].split(',').map((x) => parseFloat(x));
  return [p[0], p[1], p[2], p[3] ?? 1];
}
const over = (fg, bg) => fg.slice(0, 3).map((c, i) => c * fg[3] + bg[i] * (1 - fg[3]));
function lum([r, g, b]) {
  const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function ratio(map, fgName, bgName) {
  const bg = rgba(resolve(map, map[bgName] ?? bgName));
  const fg = over(rgba(resolve(map, map[fgName] ?? fgName)), bg);
  const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
}

// [foreground, background, minimum ratio]
const PAIRS = [
  ['ink', 'bg', 4.5], ['ink', 'surface', 4.5], ['ink-2', 'surface', 4.5], ['ink-3', 'surface', 4.5], ['ink-3', 'bg', 4.5],
  ['on-brand', 'brand', 4.5], ['on-accent', 'accent', 4.5], ['brand', 'surface', 3],
  ['pos', 'surface', 4.5], ['neg', 'surface', 4.5], ['warn', 'surface', 4.5], ['info', 'surface', 4.5],
  ['pos', 'pos-soft', 4.5], ['neg', 'neg-soft', 4.5], ['warn', 'warn-soft', 4.5],
  ['focus', 'surface', 3],
];

for (const [name, map] of [['light', root], ['dark', dark]]) {
  test(`${name} theme: text and UI colours meet WCAG contrast`, () => {
    const fails = PAIRS
      .map(([fg, bg, min]) => [fg, bg, min, ratio(map, fg, bg)])
      .filter(([, , min, r]) => r < min)
      .map(([fg, bg, min, r]) => `${fg} on ${bg}: ${r.toFixed(2)} < ${min}`);
    assert.deepEqual(fails, []);
  });
}

test('hero text (ivory on green) is readable in both themes', () => {
  for (const map of [root, dark]) {
    const bg = map['hero-bg'];
    assert.ok(ratio(map, '#F5F3ED', bg) >= 7, 'primary hero text');
    assert.ok(ratio(map, 'rgba(245, 243, 237, 0.72)', bg) >= 4.5, 'secondary hero text');
  }
});
