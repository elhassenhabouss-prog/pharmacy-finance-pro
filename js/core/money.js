// Money helpers. All arithmetic happens on integer cents to avoid floating point drift.
// Stored values stay in currency units (e.g. 214500 or 1250.5) for backup compatibility.

export const MAX_AMOUNT = 1e12; // one trillion units: far above any pharmacy figure

export function toCents(value) {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return NaN;
  return Math.round(n * 100);
}

export function fromCents(cents) {
  return Math.round(cents) / 100;
}

/** Sum a list of amounts exactly. */
export function sum(values) {
  let c = 0;
  for (const v of values) c += toCents(v || 0);
  return fromCents(c);
}

/**
 * Parse user text into a number. Accepts Arabic-Indic and Persian digits, spaces,
 * thin spaces, thousands separators, a decimal comma or point, and simple
 * "+"/"-" expressions such as "2700+700-200".
 * Returns { ok, value, error } where error is a translation key.
 */
export function parseAmount(input, { allowNegative = false, allowEmpty = false } = {}) {
  if (typeof input === 'number') {
    return validateNumber(input, allowNegative);
  }
  let s = String(input ?? '').trim();
  if (s === '') return allowEmpty ? { ok: true, value: null } : { ok: false, error: 'err.required' };
  s = normalizeDigits(s)
    .replace(/[\s   _']/g, '')
    .replace(/[−–—]/g, '-')
    .replace(/[٫]/g, '.')
    .replace(/[٬]/g, ',');

  // Split into signed terms (supports a leading sign).
  const terms = s.match(/[+-]?[^+-]+/g);
  if (!terms || terms.join('') !== s) return { ok: false, error: 'err.number' };
  let cents = 0;
  for (const term of terms) {
    const sign = term[0] === '-' ? -1 : 1;
    const body = term.replace(/^[+-]/, '');
    const n = parseSingle(body);
    if (n === COMMA_DECIMAL) return { ok: false, error: 'err.comma' };
    if (n === null) return { ok: false, error: 'err.number' };
    cents += sign * Math.round(n * 100);
  }
  return validateNumber(fromCents(cents), allowNegative);
}

// The comma separates thousands ("10,745,970"). A comma that cannot be a thousands separator,
// such as "12,50" (often a "12,500" with a digit deleted), is refused instead of being guessed.
const COMMA_DECIMAL = Symbol('comma');

function parseSingle(body) {
  if (!body) return null;
  // "1,234,567.5" or "1.234.567,5" or "1,234,567"
  let b = body;
  const lastComma = b.lastIndexOf(',');
  const lastDot = b.lastIndexOf('.');
  if (lastComma > -1 && lastDot > -1) {
    if (lastComma > lastDot) b = b.replace(/\./g, '').replace(',', '.');
    else b = b.replace(/,/g, '');
  } else if (lastComma > -1) {
    if (/^\d{1,3}(,\d{3})+$/.test(b)) b = b.replace(/,/g, '');
    else if (/^\d+,\d{1,2}$/.test(b)) return COMMA_DECIMAL;
    else return null;
  } else if (lastDot > -1) {
    const parts = b.split('.');
    if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3 && parts[0].length > 0)) {
      // "1.234.567" or "214.500" -> grouping
      b = parts.join('');
    }
  }
  if (!/^\d+(\.\d+)?$/.test(b)) return null;
  const n = Number(b);
  return Number.isFinite(n) ? n : null;
}

function validateNumber(n, allowNegative) {
  if (!Number.isFinite(n)) return { ok: false, error: 'err.number' };
  if (!allowNegative && n < 0) return { ok: false, error: 'err.negative' };
  if (Math.abs(n) > MAX_AMOUNT) return { ok: false, error: 'err.tooLarge' };
  if (Math.abs(toCents(n) - n * 100) > 1e-6 * Math.max(1, Math.abs(n))) {
    return { ok: false, error: 'err.decimals' };
  }
  return { ok: true, value: fromCents(toCents(n)) };
}

export function normalizeDigits(s) {
  return String(s)
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

/**
 * The one formatter for every amount on screen, in inputs and in reports:
 * thousands separated by a comma, decimals (if any) after a point — 10,745,970 · 1,250.50.
 * Display only: stored values and calculations are never formatted.
 */
export function formatAmount(value, { decimals = 'auto', sign = false } = {}) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—';
  const cents = toCents(value);
  const neg = cents < 0;
  const abs = Math.abs(cents);
  const intPart = Math.floor(abs / 100);
  const frac = abs % 100;
  const grouped = String(intPart).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  let out = grouped;
  if (decimals === 2 || (decimals === 'auto' && frac !== 0)) {
    out += '.' + String(frac).padStart(2, '0');
  }
  if (neg) out = '−' + out;
  else if (sign && cents > 0) out = '+' + out;
  return out;
}

/** Compact form for chart axes: 1.2 M · 350 k */
export function formatCompact(value) {
  const n = Number(value) || 0;
  const a = Math.abs(n);
  const s = n < 0 ? '−' : '';
  if (a >= 1e9) return s + trim(a / 1e9) + ' Md';
  if (a >= 1e6) return s + trim(a / 1e6) + ' M';
  if (a >= 1e3) return s + trim(a / 1e3) + ' k';
  return s + String(Math.round(a));
}
function trim(x) {
  return (x >= 100 ? Math.round(x) : Math.round(x * 10) / 10).toString();
}

/** Percentage change, null when the base is zero or missing. */
export function pctChange(current, previous) {
  if (previous === null || previous === undefined || !Number.isFinite(previous) || previous === 0) return null;
  return ((current - previous) / Math.abs(previous)) * 100;
}
