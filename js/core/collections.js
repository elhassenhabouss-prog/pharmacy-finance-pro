// Single source of truth for the pharmacy's three indicators (v3.3). Pure logic, no DOM.
//
//   cash sales    = cash now + expenses − previous cash          (record.cashSalesResult)
//   app sales     = sum of the collections recorded for each payment app on that day
//   total         = cash sales + app sales                        (the main indicator, not a profit)
//
// Payment apps never enter the cash-box equation; they are added after it.
// Every screen, chart and report must read its figures from this module.
//
// Data model, unchanged on disk: a bank-app entry { id, date, appId, amount, note, type?, kind?,
// notDuplicate? }. Since v3.3 an entry is simply "the collection of app X on day D". Entries written
// by v3.1 with another meaning (type 'out', kind transfer / cashDeposit / withdrawal / refund) and
// exact duplicates are NOT converted: they are kept aside "for review" and left out of the totals
// until the user decides, so no amount is ever counted twice or by guesswork.

import { toCents, fromCents, pctChange } from './money.js';
import { inRange } from './dates.js';

// ---------------- entry classification ----------------

export const BANK_KINDS = { in: ['sale', 'transfer', 'cashDeposit'], out: ['withdrawal', 'refund'] };

export function bankEntryType(e) {
  return e.type === 'out' ? 'out' : 'in';
}

export function bankEntryKind(e) {
  const type = bankEntryType(e);
  return BANK_KINDS[type].includes(e.kind) ? e.kind : type === 'in' ? 'sale' : 'withdrawal';
}

/** Ids of exact duplicates: same app, date, meaning and amount as an earlier entry (unless confirmed). */
export function duplicateBankIds(entries) {
  const seen = new Set();
  const dup = new Set();
  const sorted = [...entries].sort((a, b) => ((a.createdAt || '') < (b.createdAt || '') ? -1 : (a.createdAt || '') > (b.createdAt || '') ? 1 : a.id < b.id ? -1 : 1));
  for (const e of sorted) {
    const k = [e.appId, e.date, bankEntryType(e), bankEntryKind(e), toCents(e.amount)].join('|');
    if (seen.has(k) && !e.notDuplicate) dup.add(e.id);
    seen.add(k);
  }
  return dup;
}

/** Why an entry is kept out of the totals, or null when it is a plain collection. */
export function reviewReason(e, dupIds) {
  if (dupIds?.has(e.id)) return 'duplicate';
  const kind = bankEntryKind(e);
  return kind === 'sale' ? null : kind;
}

// ---------------- index (cached per entries array) ----------------

const cache = new WeakMap();

/**
 * byDate: Map(date -> { c: cents, apps: Map(appId -> { c, entries: [] }) }) — collections only.
 * review: [{ entry, reason }] — kept aside, never summed.
 */
export function collectionIndex(entries) {
  const hit = cache.get(entries);
  if (hit) return hit;
  const dupIds = duplicateBankIds(entries);
  const byDate = new Map();
  const review = [];
  for (const e of entries) {
    const reason = reviewReason(e, dupIds);
    if (reason) { review.push({ entry: e, reason }); continue; }
    let d = byDate.get(e.date);
    if (!d) { d = { c: 0, apps: new Map() }; byDate.set(e.date, d); }
    const c = toCents(e.amount);
    d.c += c;
    let a = d.apps.get(e.appId);
    if (!a) { a = { c: 0, entries: [] }; d.apps.set(e.appId, a); }
    a.c += c;
    a.entries.push(e);
  }
  review.sort((x, y) => (x.entry.date < y.entry.date ? 1 : -1));
  const idx = { dupIds, byDate, review };
  cache.set(entries, idx);
  return idx;
}

/** Collections of one day. `recorded` is false when nothing was entered (≠ a recorded 0). */
export function bankForDate(entries, date) {
  const d = collectionIndex(entries).byDate.get(date);
  if (!d) return { amount: 0, recorded: false, apps: [] };
  return {
    amount: fromCents(d.c),
    recorded: true,
    apps: [...d.apps].map(([appId, a]) => ({ appId, amount: fromCents(a.c), entries: a.entries })),
  };
}

/** Collections over [from, to] (null bounds = open). */
export function bankInRange(entries, from = null, to = null) {
  const idx = collectionIndex(entries);
  let c = 0;
  let count = 0;
  const byApp = new Map();
  const byDate = new Map();
  for (const [date, d] of idx.byDate) {
    if (!inRange(date, from, to)) continue;
    c += d.c;
    byDate.set(date, fromCents(d.c));
    for (const [appId, a] of d.apps) {
      const row = byApp.get(appId) || { c: 0, count: 0, last: null };
      row.c += a.c;
      row.count += a.entries.length;
      count += a.entries.length;
      if (!row.last || date > row.last) row.last = date;
      byApp.set(appId, row);
    }
  }
  const review = idx.review.filter((r) => inRange(r.entry.date, from, to));
  return {
    total: fromCents(c),
    count,
    days: byDate.size,
    byDate,
    byApp: new Map([...byApp].map(([k, v]) => [k, { amount: fromCents(v.c), count: v.count, last: v.last }])),
    review,
  };
}

/** Latest date each app has a collection (all time). */
export function lastCollectionDates(entries) {
  const out = new Map();
  for (const [date, d] of collectionIndex(entries).byDate) {
    for (const appId of d.apps.keys()) if (!out.has(appId) || date > out.get(appId)) out.set(appId, date);
  }
  return out;
}

// ---------------- days ----------------

/** Everything shown for one recorded day. */
export function dayFigures(record, entries) {
  const b = bankForDate(entries, record.date);
  return {
    id: record.id,
    date: record.date,
    record,
    current: record.currentBalance,
    previous: record.yesterdayBalance,
    expenses: record.totalExpenses,
    cash: record.cashSalesResult,
    bank: b.amount,
    bankRecorded: b.recorded,
    apps: b.apps,
    total: fromCents(toCents(record.cashSalesResult) + toCents(b.amount)),
  };
}

/** Recorded days (a cash record exists) in [from, to], oldest first. */
export function daySeries(records, entries, from = null, to = null) {
  return records
    .filter((r) => inRange(r.date, from, to))
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .map((r) => dayFigures(r, entries));
}

/** Dates with app collections but no cash record yet: incomplete days, never shown as complete. */
export function incompleteDates(records, entries, from = null, to = null) {
  const have = new Set(records.map((r) => r.date));
  return [...collectionIndex(entries).byDate.keys()].filter((d) => !have.has(d) && inRange(d, from, to)).sort();
}

/** The recorded day just before `date`, or null. */
export function previousDay(records, entries, date) {
  let best = null;
  for (const r of records) if (r.date < date && (!best || r.date > best.date)) best = r;
  return best ? dayFigures(best, entries) : null;
}

// ---------------- metrics ----------------

export const METRICS = ['total', 'cash', 'bank'];

/** Value of a day for a metric; null when the day has no data for it (bank not recorded). */
export function metricValue(day, metric) {
  if (metric === 'bank') return day.bankRecorded ? day.bank : null;
  if (metric === 'cash') return day.cash;
  return day.total;
}

/** Stats over a list of values, ignoring nulls (unrecorded ≠ zero). */
export function stats(values) {
  const v = values.filter((x) => x !== null && x !== undefined && Number.isFinite(x));
  if (!v.length) return { n: 0, sum: 0, avg: null, median: null, min: null, max: null };
  const c = v.reduce((a, x) => a + toCents(x), 0);
  const s = [...v].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return {
    n: v.length,
    sum: fromCents(c),
    avg: Math.round(c / v.length) / 100,
    median: s.length % 2 ? s[mid] : Math.round(((s[mid - 1] + s[mid]) / 2) * 100) / 100,
    min: s[0],
    max: s[s.length - 1],
  };
}

/** % change, or null when there is nothing honest to compare with. */
export function change(current, previous) {
  if (current === null || current === undefined || previous === null || previous === undefined) return null;
  return pctChange(current, previous);
}

// ---------------- periods ----------------

/**
 * All figures for a period. cash = recorded days' cash sales; bank = every collection dated in the
 * period (also on incomplete days); total = cash + bank.
 */
export function periodFigures(records, entries, from = null, to = null) {
  const days = daySeries(records, entries, from, to);
  const bank = bankInRange(entries, from, to);
  let cashC = 0;
  let expC = 0;
  for (const d of days) { cashC += toCents(d.cash); expC += toCents(d.expenses); }
  const bankC = toCents(bank.total);
  const pos = Math.max(0, cashC) + Math.max(0, bankC);
  let best = null;
  let worst = null;
  for (const d of days) {
    if (!best || d.total > best.total) best = d;
    if (!worst || d.total < worst.total) worst = d;
  }
  return {
    from,
    to,
    days,
    daysRecorded: days.length,
    cash: fromCents(cashC),
    bank: bank.total,
    total: fromCents(cashC + bankC),
    expenses: fromCents(expC),
    cashShare: pos ? Math.max(0, cashC) / pos : 0,
    bankShare: pos ? Math.max(0, bankC) / pos : 0,
    avgTotal: stats(days.map((d) => d.total)).avg,
    best,
    worst,
    byApp: bank.byApp,
    bankByDate: bank.byDate,
    bankDays: bank.days,
    review: bank.review,
    incomplete: incompleteDates(records, entries, from, to),
  };
}

/** Share of each app in the period's app sales, sorted by amount (apps without data last). */
export function appRanking(apps, byApp) {
  const total = [...byApp.values()].reduce((a, r) => a + toCents(r.amount), 0);
  return apps
    .map((app) => {
      const r = byApp.get(app.id);
      return { app, amount: r?.amount || 0, count: r?.count || 0, last: r?.last || null, share: total > 0 && r ? Math.max(0, toCents(r.amount)) / total : 0, recorded: !!r };
    })
    .sort((a, b) => b.amount - a.amount || (a.recorded === b.recorded ? 0 : a.recorded ? -1 : 1));
}
