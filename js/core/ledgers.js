// Side ledgers: bank applications, staff accounts, partners. Pure logic.
// None of these feed the daily cash-box equation.

import { toCents, fromCents } from './money.js';
import { inRange, monthKey, addMonths } from './dates.js';

// ---------------- Bank applications ----------------
// The collection rules live in collections.js (single source of truth); these are thin wrappers
// kept for callers and tests written before v3.3.

import { BANK_KINDS, bankEntryType, bankEntryKind, duplicateBankIds, periodFigures, dayFigures } from './collections.js';

export { BANK_KINDS, bankEntryType, bankEntryKind, duplicateBankIds };
export const BANK_ENTRY_TYPES = ['in', 'out'];

/** Total collections = cash sales + app collections over [from, to]. Not a profit figure. */
export function grandTotal(records, entries, from = null, to = null) {
  const p = periodFigures(records, entries, from, to);
  return { cash: p.cash, bank: p.bank, total: p.total, cashShare: p.cashShare, bankShare: p.bankShare, detail: p };
}

/** Total collections of one recorded day. */
export function dayGrand(record, entries) {
  const d = dayFigures(record, entries);
  return { cash: d.cash, bank: d.bank, total: d.total };
}

/** Per-app totals over [from, to]. */
export function bankTotals(entries, apps, from = null, to = null) {
  const by = new Map(apps.map((a) => [a.id, { app: a, inC: 0, outC: 0, count: 0, last: null }]));
  let inC = 0;
  let outC = 0;
  let count = 0;
  for (const e of entries) {
    if (!inRange(e.date, from, to)) continue;
    let row = by.get(e.appId);
    if (!row) {
      row = { app: { id: e.appId, nameAr: e.appId, nameFr: e.appId, color: '#888888', missing: true }, inC: 0, outC: 0, count: 0, last: null };
      by.set(e.appId, row);
    }
    const c = toCents(e.amount);
    if (bankEntryType(e) === 'out') { row.outC += c; outC += c; } else { row.inC += c; inC += c; }
    row.count++;
    count++;
    if (!row.last || e.date > row.last.date) row.last = e;
  }
  const rows = [...by.values()].map((r) => ({
    app: r.app,
    in: fromCents(r.inC),
    out: fromCents(r.outC),
    net: fromCents(r.inC - r.outC),
    count: r.count,
    last: r.last,
    share: inC ? r.inC / inC : 0,
  }));
  return { rows, in: fromCents(inC), out: fromCents(outC), net: fromCents(inC - outC), count };
}

/** Running balance for an app when an opening balance is defined; otherwise null. */
export function bankBalance(app, entries, upTo = null) {
  if (app.openingBalance === null || app.openingBalance === undefined || app.openingBalance === '') return null;
  let c = toCents(app.openingBalance);
  for (const e of entries) {
    if (e.appId !== app.id) continue;
    if (upTo && e.date > upTo) continue;
    c += bankEntryType(e) === 'out' ? -toCents(e.amount) : toCents(e.amount);
  }
  return fromCents(c);
}

/** Matrix of month -> appId -> net, for stacked charts. */
export function bankByMonth(entries, apps, from = null, to = null) {
  const map = new Map();
  for (const e of entries) {
    if (!inRange(e.date, from, to)) continue;
    const k = monthKey(e.date);
    if (!map.has(k)) map.set(k, Object.fromEntries(apps.map((a) => [a.id, 0])));
    const row = map.get(k);
    row[e.appId] = (row[e.appId] || 0) + (bankEntryType(e) === 'out' ? -toCents(e.amount) : toCents(e.amount));
  }
  return [...map.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([key, row]) => ({ key, values: Object.fromEntries(Object.entries(row).map(([k, v]) => [k, fromCents(v)])) }));
}

// ---------------- Staff accounts ----------------

// credit to the employee (what the pharmacy owes):  salary (implicit), bonus
// debit (what was handed out or removed):          payment, advance, deduction, settlement
export const STAFF_TX_TYPES = ['payment', 'advance', 'bonus', 'deduction', 'settlement'];

export function staffMonth(employee, txs, month) {
  const salaryC = toCents(employee.monthlySalary || 0);
  let bonusC = 0, deductionC = 0, paymentC = 0, advanceC = 0, settlementC = 0;
  const list = [];
  for (const t of txs) {
    if (t.employeeId !== employee.id || (t.month || monthKey(t.date)) !== month) continue;
    const c = toCents(t.amount);
    switch (t.type) {
      case 'bonus': bonusC += c; break;
      case 'deduction': deductionC += c; break;
      case 'advance': advanceC += c; break;
      case 'settlement': settlementC += c; break;
      default: paymentC += c;
    }
    list.push(t);
  }
  const dueC = salaryC + bonusC - deductionC;
  const paidC = paymentC + advanceC + settlementC;
  return {
    month,
    salary: fromCents(salaryC),
    bonus: fromCents(bonusC),
    deduction: fromCents(deductionC),
    payment: fromCents(paymentC),
    advance: fromCents(advanceC),
    settlement: fromCents(settlementC),
    due: fromCents(dueC),
    paid: fromCents(paidC),
    remaining: fromCents(dueC - paidC),
    txs: list.sort((a, b) => (a.date < b.date ? 1 : -1)),
  };
}

/** Months the employee is active, from start to `untilMonth` inclusive. */
export function staffMonths(employee, txs, untilMonth) {
  const own = txs.filter((t) => t.employeeId === employee.id);
  let start = employee.startMonth || (employee.createdAt ? employee.createdAt.slice(0, 7) : untilMonth);
  for (const t of own) {
    const m = t.month || monthKey(t.date);
    if (m < start) start = m;
  }
  const end = employee.endMonth && employee.endMonth < untilMonth ? employee.endMonth : untilMonth;
  const months = [];
  let cur = start + '-01';
  let guard = 0;
  while (cur.slice(0, 7) <= end && guard++ < 600) {
    months.push(cur.slice(0, 7));
    cur = addMonths(cur, 1);
  }
  return months;
}

/** Full statement with running carry-over balance (positive = pharmacy owes the employee). */
export function staffStatement(employee, txs, untilMonth) {
  const months = staffMonths(employee, txs, untilMonth);
  let carryC = 0;
  const rows = months.map((m) => {
    const s = staffMonth(employee, txs, m);
    carryC += toCents(s.remaining);
    return { ...s, balance: fromCents(carryC) };
  });
  return { rows: rows.reverse(), balance: fromCents(carryC) };
}

// ---------------- Partners ----------------

// contribution & profit increase the partner's account; withdrawal decreases it;
// adjust is a signed correction.
export const PARTNER_TX_TYPES = ['contribution', 'profit', 'withdrawal', 'adjust'];

export function partnerSigned(t) {
  const c = toCents(t.amount);
  if (t.type === 'withdrawal') return -Math.abs(c);
  if (t.type === 'adjust') return c;
  return Math.abs(c);
}

export function partnerStatement(partner, txs, from = null, to = null) {
  const own = txs
    .filter((t) => t.partnerId === partner.id)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.createdAt || '') < (b.createdAt || '') ? -1 : 1));
  const baseC = toCents(partner.openingBalance || 0);
  let runC = baseC;
  let openingC = baseC;
  let creditC = 0;
  let debitC = 0;
  const rows = [];
  for (const t of own) {
    const s = partnerSigned(t);
    runC += s;
    if (from && t.date < from) { openingC = runC; continue; }
    if (to && t.date > to) continue;
    if (s >= 0) creditC += s; else debitC += -s;
    rows.push({ ...t, signed: fromCents(s), balance: fromCents(runC) });
  }
  const totalBalance = own.reduce((acc, t) => acc + partnerSigned(t), baseC);
  return {
    opening: fromCents(openingC),
    credit: fromCents(creditC),
    debit: fromCents(debitC),
    closing: fromCents(openingC + creditC - debitC),
    balance: fromCents(totalBalance),
    rows: rows.reverse(),
  };
}

// ---------------- Account statements (period ledgers) ----------------

const STAFF_CREDIT = new Set(['bonus']);          // increases what is owed to the employee
const STAFF_DUE_CUT = new Set(['deduction']);     // reduces what is owed (penalty, absence)
// payment, advance, settlement: cash handed to the employee — each counted exactly once.
// An advance is a payment made early: it lowers the remaining salary by itself and must not
// also be recorded as a deduction.

/**
 * Chronological statement for an employee over months [fromMonth, toMonth].
 * Salary accrues once per active month. Balance > 0: the pharmacy owes the employee.
 */
export function staffLedger(employee, txs, fromMonth, toMonth, untilMonth = toMonth) {
  const months = staffMonths(employee, txs, untilMonth > toMonth ? untilMonth : toMonth);
  const salaryC = toCents(employee.monthlySalary || 0);
  const own = txs.filter((t) => t.employeeId === employee.id);
  const monthOf = (t) => t.month || monthKey(t.date);
  const signed = (t) => {
    const c = toCents(t.amount);
    if (STAFF_CREDIT.has(t.type)) return c;
    return -c; // deduction, payment, advance, settlement
  };
  let openingC = 0;
  for (const m of months) if (fromMonth && m < fromMonth) openingC += salaryC;
  for (const t of own) if (fromMonth && monthOf(t) < fromMonth) openingC += signed(t);

  const tot = { salary: 0, bonus: 0, deduction: 0, payment: 0, advance: 0, settlement: 0 };
  const rows = [];
  for (const m of months) {
    if ((fromMonth && m < fromMonth) || (toMonth && m > toMonth)) continue;
    rows.push({ kind: 'salary', type: 'salary', month: m, date: m + '-01', amount: fromCents(salaryC), c: salaryC, sort: m + '-00' });
    tot.salary += salaryC;
  }
  for (const t of own) {
    const m = monthOf(t);
    if ((fromMonth && m < fromMonth) || (toMonth && m > toMonth)) continue;
    const c = toCents(t.amount);
    const type = STAFF_TX_TYPES.includes(t.type) ? t.type : 'payment';
    tot[type] += c;
    rows.push({ kind: 'tx', type, month: m, date: t.date, amount: fromCents(c), c: signed({ ...t, type }), note: t.note || '', tx: t, sort: m + '-' + t.date + (t.createdAt || '') });
  }
  rows.sort((a, b) => (a.sort < b.sort ? -1 : a.sort > b.sort ? 1 : 0));
  let runC = openingC;
  for (const r of rows) {
    runC += r.c;
    r.credit = r.c > 0 ? fromCents(r.c) : 0;
    r.debit = r.c < 0 ? fromCents(-r.c) : 0;
    r.balance = fromCents(runC);
    delete r.c; delete r.sort;
  }
  const dueC = tot.salary + tot.bonus - tot.deduction;
  const receivedC = tot.payment + tot.advance + tot.settlement;
  return {
    opening: fromCents(openingC),
    salary: fromCents(tot.salary),
    bonus: fromCents(tot.bonus),
    deduction: fromCents(tot.deduction),
    payment: fromCents(tot.payment),
    advance: fromCents(tot.advance),
    settlement: fromCents(tot.settlement),
    due: fromCents(dueC),
    received: fromCents(receivedC),
    closing: fromCents(openingC + dueC - receivedC),
    months: rows.filter((r) => r.kind === 'salary').length,
    rows,
  };
}

/**
 * Partner statement over [from, to] with optional partner.openingBalance (balance before the
 * first recorded operation). Balance > 0: in the partner's favour; < 0: owed by the partner.
 */
export function partnerLedger(partner, txs, from = null, to = null) {
  const own = txs
    .filter((t) => t.partnerId === partner.id)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.createdAt || '') < (b.createdAt || '') ? -1 : 1));
  const baseC = toCents(partner.openingBalance || 0);
  let runC = baseC;
  let openingC = baseC;
  const tot = { contribution: 0, profit: 0, withdrawal: 0, adjustPlus: 0, adjustMinus: 0 };
  const rows = [];
  for (const t of own) {
    const s = partnerSigned(t);
    runC += s;
    if (from && t.date < from) { openingC = runC; continue; }
    if (to && t.date > to) continue;
    if (t.type === 'adjust') { if (s >= 0) tot.adjustPlus += s; else tot.adjustMinus += -s; }
    else tot[t.type] += Math.abs(s);
    rows.push({ ...t, signed: fromCents(s), credit: s > 0 ? fromCents(s) : 0, debit: s < 0 ? fromCents(-s) : 0, balance: fromCents(runC) });
  }
  const closingC = openingC + tot.contribution + tot.profit + tot.adjustPlus - tot.withdrawal - tot.adjustMinus;
  return {
    opening: fromCents(openingC),
    contribution: fromCents(tot.contribution),
    profit: fromCents(tot.profit),
    withdrawal: fromCents(tot.withdrawal),
    adjust: fromCents(tot.adjustPlus - tot.adjustMinus),
    credit: fromCents(tot.contribution + tot.profit + tot.adjustPlus),
    debit: fromCents(tot.withdrawal + tot.adjustMinus),
    closing: fromCents(closingC),
    balance: fromCents(own.reduce((acc, t) => acc + partnerSigned(t), baseC)),
    rows,
  };
}

/** Sign meaning of an account balance: 'for' (in the holder's favour), 'against', or 'zero'. */
export function balanceSide(v) {
  return v > 0 ? 'for' : v < 0 ? 'against' : 'zero';
}
