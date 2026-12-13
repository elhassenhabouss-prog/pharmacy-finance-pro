// v3.4 — staff salaries and partner withdrawals, kept simple.
//
// Staff: two kinds of operations only.
//   payment  (دفعة راتب) — tied to the month it pays.
//   advance  (سلفة)      — a payment made early. As before v3.4, it lowers the remaining salary of
//                          its month exactly once (remaining = salary − payments − advances).
// Each month stands alone: an unpaid month stays unpaid in the archive, and nothing is carried
// into the next month, so no amount is ever counted twice.
//
// Older operation types (bonus, deduction, settlement) are kept exactly as stored and keep the
// effect they always had, but they are listed for review; the user can turn them into a payment
// or an advance, or archive them (archived = kept in the data and backups, left out of totals).
//
// Partners: withdrawals only. Older operations of other types are never added to a total and are
// listed for review (count as a withdrawal, or archive).

import { toCents, fromCents } from './money.js';
import { monthKey, addMonths } from './dates.js';

export const STAFF_TYPES = ['payment', 'advance'];
export const STAFF_LEGACY = ['bonus', 'deduction', 'settlement'];
export const PARTNER_TYPE = 'withdrawal';

const MONTH = /^\d{4}-\d{2}$/;
export const txMonth = (t) => (MONTH.test(t?.month || '') ? t.month : monthKey(t.date));
const live = (t) => t && !t.archived;

// ---------------- salary history ----------------

/** Month the employee started (start date, start month, or creation month). */
export function startMonthOf(emp) {
  if (emp?.startDate && /^\d{4}-\d{2}-\d{2}$/.test(emp.startDate)) return emp.startDate.slice(0, 7);
  if (MONTH.test(emp?.startMonth || '')) return emp.startMonth;
  return (emp?.createdAt || new Date().toISOString()).slice(0, 7);
}

/** Salary that applied in `month`. Changing the salary never rewrites earlier months. */
export function salaryFor(emp, month) {
  const h = Array.isArray(emp?.salaryHistory) ? emp.salaryHistory : [];
  let best = null;
  for (const e of h) if (e && MONTH.test(e.from) && e.from <= month && (!best || e.from >= best.from)) best = e;
  if (best) return Number(best.amount) || 0;
  if (h.length) {
    // before the first recorded change: the earliest known salary
    const first = [...h].filter((e) => e && MONTH.test(e.from)).sort((a, b) => (a.from < b.from ? -1 : 1))[0];
    if (first) return Number(first.amount) || 0;
  }
  return Number(emp?.monthlySalary) || 0;
}

/**
 * New salary history after a salary change effective from `fromMonth`.
 * Months before `fromMonth` keep the salary they had.
 */
export function withSalaryChange(emp, amount, fromMonth) {
  const base = Array.isArray(emp.salaryHistory) && emp.salaryHistory.length
    ? emp.salaryHistory.filter((e) => e && MONTH.test(e.from))
    : [{ from: '0000-01', amount: Number(emp.monthlySalary) || 0 }];
  const kept = base.filter((e) => e.from < fromMonth);
  return [...kept, { from: fromMonth, amount: Number(amount) || 0 }].sort((a, b) => (a.from < b.from ? -1 : 1));
}

export function activeIn(emp, month) {
  if (month < startMonthOf(emp)) return false;
  if (emp.endMonth && MONTH.test(emp.endMonth) && month > emp.endMonth) return false;
  // stopped without an end month (older data): salary stops after the month it was stopped
  if (emp.active === false && !emp.endMonth && month > (emp.updatedAt || '9999-12').slice(0, 7)) return false;
  return true;
}

// ---------------- staff figures ----------------

const ownTx = (emp, txs) => txs.filter((t) => live(t) && t.employeeId === emp.id);

/** One month of one employee. */
export function staffMonth(emp, txs, month) {
  const own = ownTx(emp, txs).filter((t) => txMonth(t) === month);
  const active = activeIn(emp, month);
  const salaryC = active ? toCents(salaryFor(emp, month)) : 0;
  let paidC = 0, advanceC = 0, bonusC = 0, deductionC = 0;
  for (const t of own) {
    const c = toCents(t.amount);
    if (t.type === 'advance') advanceC += c;
    else if (t.type === 'bonus') bonusC += c;
    else if (t.type === 'deduction') deductionC += c;
    else paidC += c; // payment, settlement (cash handed over, as before)
  }
  const dueC = salaryC + bonusC - deductionC;
  const restC = dueC - paidC - advanceC;
  const givenC = paidC + advanceC;
  const status = dueC > 0 && restC <= 0 ? 'full' : givenC > 0 ? 'partial' : dueC > 0 ? 'none' : givenC > 0 ? 'full' : 'none';
  return {
    month,
    active,
    salary: fromCents(salaryC),
    paid: fromCents(paidC),
    advance: fromCents(advanceC),
    adjust: fromCents(bonusC - deductionC), // older bonus/deduction still in effect (shown for review)
    due: fromCents(dueC),
    remaining: fromCents(Math.max(0, restC)),
    excess: fromCents(Math.max(0, -restC)),
    ratio: dueC > 0 ? Math.min(1, givenC / dueC) : givenC > 0 ? 1 : 0,
    status,
    txs: own,
  };
}

/** Months to show for an employee: from the start (or the first operation) to `untilMonth`. */
export function staffMonths(emp, txs, untilMonth) {
  let start = startMonthOf(emp);
  for (const t of ownTx(emp, txs)) { const m = txMonth(t); if (m < start) start = m; }
  let end = untilMonth;
  for (const t of ownTx(emp, txs)) { const m = txMonth(t); if (m > end) end = m; }
  if (emp.endMonth && MONTH.test(emp.endMonth) && emp.endMonth < end) {
    const lastTx = ownTx(emp, txs).reduce((m, t) => (txMonth(t) > m ? txMonth(t) : m), emp.endMonth);
    end = lastTx;
  }
  const out = [];
  let cur = start + '-01';
  for (let g = 0; cur.slice(0, 7) <= end && g < 600; g++) { out.push(cur.slice(0, 7)); cur = addMonths(cur, 1); }
  return out;
}

/** Monthly archive, newest first, and what is still unpaid from months before `currentMonth`. */
export function staffArchive(emp, txs, currentMonth) {
  const rows = staffMonths(emp, txs, currentMonth).map((m) => staffMonth(emp, txs, m)).reverse();
  const earlierC = rows.filter((r) => r.month < currentMonth).reduce((s, r) => s + toCents(r.remaining), 0);
  return { rows, unpaidBefore: fromCents(earlierC) };
}

/** Sum of months [fromMonth, toMonth] (null = from the start / to `untilMonth`). */
export function staffPeriod(emp, txs, fromMonth, toMonth, untilMonth) {
  const months = staffMonths(emp, txs, toMonth || untilMonth).filter((m) => (!fromMonth || m >= fromMonth) && (!toMonth || m <= toMonth));
  const rows = months.map((m) => staffMonth(emp, txs, m));
  const add = (k) => fromCents(rows.reduce((s, r) => s + toCents(r[k]), 0));
  const list = rows.flatMap((r) => r.txs).sort(byDate);
  return {
    months: rows,
    salary: add('salary'), paid: add('paid'), advance: add('advance'), remaining: add('remaining'),
    excess: add('excess'), adjust: add('adjust'),
    payments: list.filter((t) => t.type !== 'advance'),
    advances: list.filter((t) => t.type === 'advance'),
    txs: list,
  };
}

/** Whole team for one month (employees active that month, or with an operation in it). */
export function staffTeamMonth(employees, txs, month) {
  const rows = employees
    .map((e) => ({ emp: e, m: staffMonth(e, txs, month) }))
    .filter(({ m }) => m.active || m.txs.length);
  const add = (k) => fromCents(rows.reduce((s, r) => s + toCents(r.m[k]), 0));
  const due = rows.reduce((s, r) => s + toCents(r.m.due), 0);
  const given = rows.reduce((s, r) => s + toCents(r.m.paid) + toCents(r.m.advance), 0);
  return { rows, salary: add('salary'), paid: add('paid'), advance: add('advance'), remaining: add('remaining'), ratio: due > 0 ? Math.min(1, given / due) : 0, count: rows.length };
}

const byDate = (a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (a.createdAt || '') < (b.createdAt || '') ? 1 : -1);

// ---------------- duplicates and review ----------------

const sameOp = (a, b) => a.type === b.type && a.date === b.date && toCents(a.amount) === toCents(b.amount)
  && (a.employeeId ?? a.partnerId) === (b.employeeId ?? b.partnerId) && (a.type !== 'payment' || txMonth(a) === txMonth(b));

/** An existing live operation identical to `candidate` (same person, type, date, amount, month). */
export function findDuplicate(txs, candidate) {
  return txs.find((t) => live(t) && t.id !== candidate.id && sameOp(t, candidate)) || null;
}

/** Ids of the later copies of identical operations, unless confirmed as real (notDuplicate). */
export function duplicateIds(txs) {
  const seen = new Map();
  const ids = new Set();
  const sorted = txs.filter(live).sort((a, b) => ((a.createdAt || '') < (b.createdAt || '') ? -1 : 1));
  for (const t of sorted) {
    const key = [t.employeeId ?? t.partnerId, t.type, t.date, toCents(t.amount), t.type === 'payment' ? txMonth(t) : ''].join('|');
    if (seen.has(key) && !t.notDuplicate) ids.add(t.id);
    else if (!seen.has(key)) seen.set(key, t.id);
  }
  return ids;
}

/** Staff operations to review: older types and identical copies. They still count as they did. */
export function staffReview(emp, txs) {
  const dup = duplicateIds(txs.filter((t) => t.employeeId === emp.id));
  const out = [];
  for (const t of txs) {
    if (t.employeeId !== emp.id || !live(t)) continue;
    if (STAFF_LEGACY.includes(t.type)) out.push({ tx: t, reason: t.type });
    else if (dup.has(t.id)) out.push({ tx: t, reason: 'duplicate' });
  }
  return out.sort((a, b) => byDate(a.tx, b.tx));
}

/** Partner operations to review: anything that is not a withdrawal (never counted), and copies. */
export function partnerReview(partner, txs) {
  const own = txs.filter((t) => t.partnerId === partner.id);
  const dup = duplicateIds(own.filter((t) => t.type === PARTNER_TYPE));
  const out = [];
  for (const t of own) {
    if (!live(t)) continue;
    if (t.type !== PARTNER_TYPE) out.push({ tx: t, reason: t.type || 'other' });
    else if (dup.has(t.id)) out.push({ tx: t, reason: 'duplicate' });
  }
  return out.sort((a, b) => byDate(a.tx, b.tx));
}

export const archivedOf = (txs, key, id) => txs.filter((t) => t[key] === id && t.archived).sort(byDate);

// ---------------- partners ----------------

const inRange = (d, from, to) => (!from || d >= from) && (!to || d <= to);

/** Withdrawals of one partner in [from, to], newest first, and their total. */
export function partnerWithdrawals(partner, txs, from = null, to = null) {
  const list = txs.filter((t) => live(t) && t.partnerId === partner.id && t.type === PARTNER_TYPE && inRange(t.date, from, to)).sort(byDate);
  return { list, total: fromCents(list.reduce((s, t) => s + toCents(t.amount), 0)), count: list.length };
}

/** All partners in [from, to]: per-partner totals and the grand total. */
export function partnersTotals(partners, txs, from = null, to = null) {
  const rows = partners.map((p) => ({ partner: p, ...partnerWithdrawals(p, txs, from, to) }));
  return { rows, total: fromCents(rows.reduce((s, r) => s + toCents(r.total), 0)), count: rows.reduce((s, r) => s + r.count, 0) };
}
