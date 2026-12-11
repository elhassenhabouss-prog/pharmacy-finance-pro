// Calendar helpers working on local "YYYY-MM-DD" strings (no timezone surprises).

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isISODate(s) {
  if (typeof s !== 'string') return false;
  const m = ISO_RE.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

export function toISO(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function todayISO(now = new Date()) {
  return toISO(now);
}

/** Parse to a UTC-midnight Date so arithmetic is DST-proof. */
export function parseISO(s) {
  const m = ISO_RE.exec(s);
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
}

function fromUTC(d) {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

export function addDays(iso, n) {
  const d = parseISO(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return fromUTC(d);
}

export function addMonths(iso, n) {
  const d = parseISO(iso);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  const last = daysInMonth(d.getUTCFullYear(), d.getUTCMonth() + 1);
  d.setUTCDate(Math.min(day, last));
  return fromUTC(d);
}

export function daysInMonth(year, month1) {
  return new Date(Date.UTC(year, month1, 0)).getUTCDate();
}

export function daysBetween(a, b) {
  return Math.round((parseISO(b) - parseISO(a)) / 86400000);
}

/** 0 = Sunday … 6 = Saturday */
export function weekday(iso) {
  return parseISO(iso).getUTCDay();
}

export const monthKey = (iso) => iso.slice(0, 7);
export const yearKey = (iso) => iso.slice(0, 4);

/** Monday-based week start. */
export function startOfWeek(iso) {
  const wd = weekday(iso);
  const diff = (wd + 6) % 7;
  return addDays(iso, -diff);
}
export const weekKey = (iso) => startOfWeek(iso);

export function startOfMonth(iso) {
  return iso.slice(0, 8) + '01';
}
export function endOfMonth(iso) {
  const y = +iso.slice(0, 4);
  const m = +iso.slice(5, 7);
  return `${iso.slice(0, 8)}${String(daysInMonth(y, m)).padStart(2, '0')}`;
}
export function startOfYear(iso) {
  return iso.slice(0, 4) + '-01-01';
}
export function endOfYear(iso) {
  return iso.slice(0, 4) + '-12-31';
}

export function inRange(iso, from, to) {
  return (!from || iso >= from) && (!to || iso <= to);
}

/** Every ISO date from a to b inclusive. */
export function eachDay(from, to) {
  const out = [];
  if (!from || !to || from > to) return out;
  let cur = from;
  let guard = 0;
  while (cur <= to && guard++ < 40000) {
    out.push(cur);
    cur = addDays(cur, 1);
  }
  return out;
}
