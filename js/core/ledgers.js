// Side ledgers: bank applications, staff accounts, partners. Pure logic.
// None of these feed the daily cash-box equation.

import { toCents, fromCents } from './money.js';
import { inRange, monthKey, addMonths } from './dates.js';

// ---------------- Bank applications ----------------

export const BANK_ENTRY_TYPES = ['in', 'out'];

export function bankEntryType(e) {
  return e.type === 'out' ? 'out' : 'in';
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
  let runC = 0;
  let openingC = 0;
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
  const totalBalance = own.reduce((acc, t) => acc + partnerSigned(t), 0);
  return {
    opening: fromCents(openingC),
    credit: fromCents(creditC),
    debit: fromCents(debitC),
    closing: fromCents(openingC + creditC - debitC),
    balance: fromCents(totalBalance),
    rows: rows.reverse(),
  };
}
