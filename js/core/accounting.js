// Core cash-box accounting. Pure functions, no DOM, no storage.
//
//   نتيجة مبيعات اليوم = الموجود الآن + المصاريف − الموجود بالأمس
//   cashSalesResult    = currentBalance + totalExpenses − yesterdayBalance
//
// Bank applications are never part of this equation.

import { toCents, fromCents, parseAmount, sum } from './money.js';
import { isISODate, addDays, daysBetween, monthKey, weekKey, yearKey, inRange } from './dates.js';

export function computeResult(currentBalance, totalExpenses, yesterdayBalance) {
  return fromCents(toCents(currentBalance) + toCents(totalExpenses) - toCents(yesterdayBalance));
}

export function totalOf(expenses = []) {
  return sum(expenses.map((e) => e.amount));
}

/**
 * Validate raw form input for a day. Returns { ok, errors, warnings, value }.
 * `errors` blocks saving; `warnings` are shown on the review screen.
 * context: { records (all saved), editingId, today, averageResult }
 */
export function validateDay(input, context = {}) {
  const errors = {};
  const warnings = [];
  const { records = [], editingId = null, today = null } = context;

  if (!isISODate(input.date)) errors.date = 'err.date';
  else if (today && input.date > today) errors.date = 'err.futureDate';

  const cur = parseAmount(input.currentBalance);
  if (!cur.ok) errors.currentBalance = cur.error;
  const prev = parseAmount(input.yesterdayBalance);
  if (!prev.ok) errors.yesterdayBalance = prev.error;

  const expenses = [];
  (input.expenses || []).forEach((e, i) => {
    const title = String(e.title ?? '').trim();
    const rawAmount = e.amount;
    const empty = title === '' && (rawAmount === '' || rawAmount === null || rawAmount === undefined);
    if (empty) return; // blank rows are ignored silently
    const a = parseAmount(rawAmount);
    if (!a.ok) errors[`expense.${i}.amount`] = a.error;
    else if (a.value === 0) errors[`expense.${i}.amount`] = 'err.zeroExpense';
    if (title.length > 80) errors[`expense.${i}.title`] = 'err.tooLong';
    expenses.push({ id: e.id, title: title || null, amount: a.ok ? a.value : 0 });
  });

  if (!errors.date && isISODate(input.date)) {
    const dup = records.find((r) => r.date === input.date && r.id !== editingId);
    if (dup) errors.date = 'err.duplicateDay';
  }

  const ok = Object.keys(errors).length === 0;
  let value = null;
  if (ok) {
    const totalExpenses = totalOf(expenses);
    const result = computeResult(cur.value, totalExpenses, prev.value);
    value = {
      date: input.date,
      currentBalance: cur.value,
      yesterdayBalance: prev.value,
      expenses,
      totalExpenses,
      cashSalesResult: result,
      notes: String(input.notes ?? '').trim().slice(0, 1000),
    };

    if (result < 0) warnings.push({ key: 'warn.negativeResult' });
    if (result === 0) warnings.push({ key: 'warn.zeroResult' });

    const others = records.filter((r) => r.id !== editingId);
    const before = previousRecord(others, input.date);
    if (before && toCents(before.currentBalance) !== toCents(prev.value)) {
      warnings.push({ key: 'warn.chainMismatch', params: { date: before.date, amount: before.currentBalance } });
    }
    if (before) {
      const gap = daysBetween(before.date, input.date) - 1;
      if (gap > 0) warnings.push({ key: 'warn.gap', params: { days: gap, date: before.date } });
    }
    const avg = context.averageResult;
    if (Number.isFinite(avg) && avg > 0 && result > 0 && (result > avg * 3 || result < avg / 4)) {
      warnings.push({ key: 'warn.unusual', params: { avg } });
    }
  }
  return { ok, errors, warnings, value };
}

/** Records sorted ascending by date (copy). */
export function sortAsc(records) {
  return [...records].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}
export function sortDesc(records) {
  return [...records].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

/** Last record strictly before `date`. */
export function previousRecord(records, date) {
  let best = null;
  for (const r of records) if (r.date < date && (!best || r.date > best.date)) best = r;
  return best;
}
export function nextRecord(records, date) {
  let best = null;
  for (const r of records) if (r.date > date && (!best || r.date < best.date)) best = r;
  return best;
}

/** Suggested "yesterday" balance for a new entry on `date`. */
export function suggestedOpening(records, date) {
  const p = previousRecord(records, date);
  return p ? { amount: p.currentBalance, from: p.date } : null;
}

/**
 * Integrity check across the chain of days: each day's yesterdayBalance should equal
 * the previous recorded day's currentBalance, and stored totals must match the formula.
 */
export function auditRecords(records) {
  const issues = [];
  const asc = sortAsc(records);
  const seen = new Set();
  asc.forEach((r, i) => {
    if (seen.has(r.date)) issues.push({ type: 'duplicate', date: r.date, id: r.id });
    seen.add(r.date);
    const t = totalOf(r.expenses);
    if (toCents(t) !== toCents(r.totalExpenses)) issues.push({ type: 'expenseTotal', date: r.date, id: r.id });
    const res = computeResult(r.currentBalance, r.totalExpenses, r.yesterdayBalance);
    if (toCents(res) !== toCents(r.cashSalesResult)) issues.push({ type: 'formula', date: r.date, id: r.id });
    if (i > 0) {
      const p = asc[i - 1];
      if (toCents(p.currentBalance) !== toCents(r.yesterdayBalance)) {
        issues.push({ type: 'chain', date: r.date, id: r.id, expected: p.currentBalance, found: r.yesterdayBalance, prevDate: p.date });
      }
    }
  });
  return issues;
}

/** Recompute derived fields from raw ones (used on migration and on save). */
export function normalizeRecord(r) {
  const expenses = (r.expenses || []).map((e) => ({ id: e.id, title: e.title ?? null, amount: fromCents(toCents(e.amount || 0)) }));
  const totalExpenses = totalOf(expenses);
  return {
    ...r,
    expenses,
    totalExpenses,
    currentBalance: fromCents(toCents(r.currentBalance)),
    yesterdayBalance: fromCents(toCents(r.yesterdayBalance)),
    cashSalesResult: computeResult(r.currentBalance, totalExpenses, r.yesterdayBalance),
  };
}

// ---------- aggregation ----------

const KEYERS = { day: (d) => d, week: weekKey, month: monthKey, year: yearKey };

/**
 * Group records by period. Returns ascending array of
 * { key, from, to, days, sales, expenses, avg, best, worst }.
 */
export function groupBy(records, period = 'month') {
  const keyer = KEYERS[period];
  const map = new Map();
  for (const r of records) {
    const k = keyer(r.date);
    let g = map.get(k);
    if (!g) {
      g = { key: k, from: r.date, to: r.date, days: 0, salesC: 0, expensesC: 0, best: null, worst: null, records: [] };
      map.set(k, g);
    }
    g.days++;
    g.salesC += toCents(r.cashSalesResult);
    g.expensesC += toCents(r.totalExpenses);
    if (r.date < g.from) g.from = r.date;
    if (r.date > g.to) g.to = r.date;
    if (!g.best || r.cashSalesResult > g.best.cashSalesResult) g.best = r;
    if (!g.worst || r.cashSalesResult < g.worst.cashSalesResult) g.worst = r;
    g.records.push(r);
  }
  return [...map.values()]
    .sort((a, b) => (a.key < b.key ? -1 : 1))
    .map((g) => ({
      key: g.key,
      from: g.from,
      to: g.to,
      days: g.days,
      sales: fromCents(g.salesC),
      expenses: fromCents(g.expensesC),
      avg: g.days ? Math.round(g.salesC / g.days / 100) : 0,
      best: g.best,
      worst: g.worst,
      records: sortDesc(g.records),
    }));
}

/** Summary statistics for a list of records. */
export function summarize(records) {
  if (!records.length) {
    return { days: 0, sales: 0, expenses: 0, avg: 0, median: 0, best: null, worst: null, first: null, last: null };
  }
  let s = 0;
  let e = 0;
  let best = null;
  let worst = null;
  for (const r of records) {
    s += toCents(r.cashSalesResult);
    e += toCents(r.totalExpenses);
    if (!best || r.cashSalesResult > best.cashSalesResult) best = r;
    if (!worst || r.cashSalesResult < worst.cashSalesResult) worst = r;
  }
  const sorted = records.map((r) => toCents(r.cashSalesResult)).sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
  const asc = sortAsc(records);
  return {
    days: records.length,
    sales: fromCents(s),
    expenses: fromCents(e),
    avg: Math.round(s / records.length / 100),
    median: Math.round(median / 100),
    best,
    worst,
    first: asc[0],
    last: asc[asc.length - 1],
  };
}

export function filterRange(records, from, to) {
  return records.filter((r) => inRange(r.date, from, to));
}

/** The comparable previous window of the same length. */
export function previousWindow(from, to) {
  const len = daysBetween(from, to) + 1;
  return { from: addDays(from, -len), to: addDays(from, -1) };
}

/** Expense titles ranked by frequency, for quick-entry chips. */
export function frequentExpenseTitles(records, limit = 8) {
  const counts = new Map();
  for (const r of records.slice(-60)) {
    for (const e of r.expenses || []) {
      const t = (e.title || '').trim();
      if (!t) continue;
      counts.set(t, (counts.get(t) || 0) + 1);
    }
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([t]) => t);
}

/** Totals of expenses by title over records. */
export function expensesByTitle(records) {
  const map = new Map();
  for (const r of records) {
    for (const e of r.expenses || []) {
      const t = (e.title || '').trim() || '—';
      map.set(t, (map.get(t) || 0) + toCents(e.amount));
    }
  }
  return [...map.entries()].map(([title, c]) => ({ title, amount: fromCents(c) })).sort((a, b) => b.amount - a.amount);
}

/** Moving average of cashSalesResult over `window` records (ascending input). */
export function movingAverage(asc, window = 7) {
  const out = [];
  let acc = 0;
  for (let i = 0; i < asc.length; i++) {
    acc += toCents(asc[i].cashSalesResult);
    if (i >= window) acc -= toCents(asc[i - window].cashSalesResult);
    const n = Math.min(i + 1, window);
    out.push(i + 1 >= Math.min(window, asc.length) ? fromCents(Math.round(acc / n)) : null);
  }
  return out;
}

/** Average result per weekday (0=Sunday). */
export function weekdayProfile(records, weekdayFn) {
  const s = Array(7).fill(0);
  const n = Array(7).fill(0);
  for (const r of records) {
    const w = weekdayFn(r.date);
    s[w] += toCents(r.cashSalesResult);
    n[w]++;
  }
  return s.map((c, i) => ({ weekday: i, avg: n[i] ? fromCents(Math.round(c / n[i])) : null, count: n[i] }));
}

/** Simple least-squares slope per day, to describe a trend. */
export function trendSlope(asc) {
  const n = asc.length;
  if (n < 3) return null;
  let sx = 0, sy = 0, sxy = 0, sxx = 0;
  asc.forEach((r, i) => {
    const y = r.cashSalesResult;
    sx += i; sy += y; sxy += i * y; sxx += i * i;
  });
  const den = n * sxx - sx * sx;
  if (!den) return null;
  return (n * sxy - sx * sy) / den;
}
