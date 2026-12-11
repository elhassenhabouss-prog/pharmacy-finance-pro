// v3.1: total collections, bank movement classification, employee and partner statements.
// All figures are synthetic (no real pharmacy data).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeResult } from '../js/core/accounting.js';
import {
  bankEligible, grandTotal, dayGrand, duplicateBankIds, bankEntryKind,
  staffLedger, staffStatement, partnerLedger, partnerStatement, balanceSide,
} from '../js/core/ledgers.js';
import { inspectBackup, buildBackup } from '../js/core/backup.js';

const rec = (date, current, expenses, yesterday) => ({
  id: 'r' + date, date, currentBalance: current, totalExpenses: expenses, yesterdayBalance: yesterday,
  cashSalesResult: computeResult(current, expenses, yesterday), expenses: [],
});
let n = 0;
const ent = (date, appId, amount, extra = {}) => ({ id: 'e' + ++n, date, appId, amount, createdAt: `2026-01-01T00:00:${String(n).padStart(2, '0')}Z`, ...extra });

test('the specification example: cash 175 820 + bank 840 000 = 1 015 820', () => {
  const r = rec('2026-03-10', 238350, 209900, 272430);
  assert.equal(r.cashSalesResult, 175820); // cash equation unchanged
  const entries = [ent('2026-03-10', 'bankily', 600000), ent('2026-03-10', 'sedad', 240000)];
  const g = dayGrand(r, entries);
  assert.deepEqual(g, { cash: 175820, bank: 840000, total: 1015820 });
  const p = grandTotal([r], entries, '2026-03-10', '2026-03-10');
  assert.equal(p.total, 1015820);
  assert.equal(p.cash, 175820);
  assert.equal(p.bank, 840000);
  assert.ok(Math.abs(p.cashShare + p.bankShare - 1) < 1e-9);
});

test('bank entries never change the cash equation', () => {
  const r = rec('2026-03-10', 238350, 209900, 272430);
  const before = r.cashSalesResult;
  dayGrand(r, [ent('2026-03-10', 'x', 999999)]);
  assert.equal(r.cashSalesResult, before);
});

test('transfers, cash deposits, withdrawals and duplicates are excluded; refunds are subtracted', () => {
  const d = '2026-04-02';
  const entries = [
    ent(d, 'bankily', 100000),                                   // sale
    ent(d, 'bankily', 100000),                                   // identical -> probable duplicate
    ent(d, 'masrvi', 50000, { kind: 'transfer' }),               // internal transfer
    ent(d, 'sedad', 30000, { kind: 'cashDeposit' }),             // cash already counted
    ent(d, 'bim', 20000, { type: 'out' }),                       // withdrawal (default for out)
    ent(d, 'bci', 5000, { type: 'out', kind: 'refund' }),        // refund
  ];
  const b = bankEligible(entries, d, d);
  assert.equal(b.sales, 100000);
  assert.equal(b.refunds, 5000);
  assert.equal(b.eligible, 95000);
  assert.equal(b.duplicateCount, 1);
  assert.equal(b.duplicates, 100000);
  assert.equal(b.transfers, 50000);
  assert.equal(b.cashDeposits, 30000);
  assert.equal(b.withdrawals, 20000);
  assert.equal(b.excluded, 200000);
  assert.equal(b.byApp.get('bankily'), 100000);
  assert.equal(b.byApp.get('bci'), -5000);
});

test('a confirmed identical entry is not treated as a duplicate', () => {
  const d = '2026-04-03';
  const entries = [ent(d, 'bankily', 7000), ent(d, 'bankily', 7000, { notDuplicate: true })];
  assert.equal(duplicateBankIds(entries).size, 0);
  assert.equal(bankEligible(entries).eligible, 14000);
});

test('entries from older versions default to sale / withdrawal', () => {
  assert.equal(bankEntryKind({ amount: 1 }), 'sale');
  assert.equal(bankEntryKind({ type: 'out', amount: 1 }), 'withdrawal');
  assert.equal(bankEntryKind({ type: 'in', kind: 'refund' }), 'sale'); // refund only valid on out
});

test('grand total over a period with decimals stays cents-exact and is not reduced by expenses again', () => {
  const recs = [rec('2026-05-01', 1000.1, 200.2, 900.05), rec('2026-05-02', 1500, 0.3, 1000.1)];
  const entries = [ent('2026-05-01', 'a', 0.1), ent('2026-05-02', 'a', 0.2), ent('2026-06-01', 'a', 99)];
  const g = grandTotal(recs, entries, '2026-05-01', '2026-05-31');
  assert.equal(g.cash, 300.25 + 500.2);
  assert.equal(g.bank, 0.3);
  assert.equal(g.total, 800.75);
});

// ---------------- employees ----------------
const emp = { id: 'w1', name: 'Test', monthlySalary: 130000, startMonth: '2025-11' };
const stx = (type, amount, month, date, extra = {}) => ({ id: 't' + ++n, employeeId: 'w1', type, amount, month, date, createdAt: date + 'T10:00:00Z', ...extra });

test('an advance settled with the salary is counted once', () => {
  const txs = [stx('advance', 20000, '2026-01', '2026-01-10'), stx('payment', 110000, '2026-01', '2026-01-31')];
  const L = staffLedger(emp, txs, '2026-01', '2026-01');
  assert.equal(L.due, 130000);
  assert.equal(L.received, 130000);
  assert.equal(L.advance, 20000);
  assert.equal(L.payment, 110000);
  assert.equal(L.closing, L.opening + 0);
});

test('employee statement across months and years carries the opening balance', () => {
  const txs = [
    stx('payment', 100000, '2025-11', '2025-11-30'),            // 30 000 left
    stx('payment', 130000, '2025-12', '2025-12-31'),            // 0 left
    stx('bonus', 10000, '2026-01', '2026-01-15'),
    stx('deduction', 5000, '2026-01', '2026-01-20'),
    stx('advance', 40000, '2026-01', '2026-01-05'),
    stx('settlement', 95000, '2026-01', '2026-02-02'),          // 130 000 + 10 000 − 5 000 − 40 000 = 95 000
  ];
  const all = staffLedger(emp, txs, null, '2026-02');
  assert.equal(all.opening, 0);
  assert.equal(all.months, 4);
  assert.equal(all.closing, 30000 + 130000); // 2025-11 leftover + unpaid February
  const jan = staffLedger(emp, txs, '2026-01', '2026-01');
  assert.equal(jan.opening, 30000);
  assert.equal(jan.due, 135000);
  assert.equal(jan.received, 135000);
  assert.equal(jan.closing, 30000);
  // running balance ends on the closing balance, rows are chronological, salary first
  assert.equal(jan.rows[0].type, 'salary');
  assert.equal(jan.rows.at(-1).balance, jan.closing);
  // agrees with the month-by-month statement
  assert.equal(staffStatement(emp, txs, '2026-02').balance, all.closing);
});

// ---------------- partners ----------------
test('partner statement: opening balance, deposits, withdrawals, adjustments and side', () => {
  const p = { id: 'p1', name: 'P', openingBalance: 50000 };
  const ptx = (type, amount, date) => ({ id: 'q' + ++n, partnerId: 'p1', type, amount, date, createdAt: date + 'T00:00:00Z' });
  const txs = [
    ptx('contribution', 200000, '2025-12-15'),
    ptx('withdrawal', 30000, '2026-01-10'),
    ptx('profit', 45000, '2026-01-31'),
    ptx('adjust', -5000, '2026-02-01'),
    ptx('withdrawal', 400000, '2026-03-01'),
  ];
  const jan = partnerLedger(p, txs, '2026-01-01', '2026-01-31');
  assert.equal(jan.opening, 250000);
  assert.equal(jan.withdrawal, 30000);
  assert.equal(jan.profit, 45000);
  assert.equal(jan.closing, 265000);
  assert.equal(jan.rows.at(-1).balance, 265000);
  const all = partnerLedger(p, txs);
  assert.equal(all.closing, -140000);
  assert.equal(all.adjust, -5000);
  assert.equal(balanceSide(all.closing), 'against');
  assert.equal(balanceSide(jan.closing), 'for');
  assert.equal(partnerStatement(p, txs).balance, -140000);
});

test('new optional fields survive a backup round trip and old backups still load', async () => {
  const data = {
    dailyRecords: [rec('2026-03-10', 238350, 209900, 272430)],
    bankApps: [{ id: 'bankily', nameAr: 'بنكيلي', nameFr: 'Bankily', color: '#E8730C' }],
    bankAppEntries: [ent('2026-03-10', 'bankily', 5000, { type: 'out', kind: 'refund' }), ent('2026-03-10', 'bankily', 9, { notDuplicate: true }), { id: 'old', date: '2026-03-10', appId: 'bankily', amount: 1 }],
    employees: [], staffTransactions: [], partners: [{ id: 'p1', name: 'P', openingBalance: 1234.5 }], partnerTransactions: [], settings: {},
  };
  const res = await inspectBackup(await buildBackup(data));
  assert.equal(res.ok, true);
  const byId = Object.fromEntries(res.data.bankAppEntries.map((e) => [e.id, e]));
  assert.equal(byId[data.bankAppEntries[0].id].kind, 'refund');
  assert.equal(byId[data.bankAppEntries[1].id].notDuplicate, true);
  assert.equal(byId.old.kind, 'sale');
  assert.equal(res.data.partners[0].openingBalance, 1234.5);
});
