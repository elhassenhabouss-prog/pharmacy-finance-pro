import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { parseAmount, formatAmount, sum, toCents, formatCompact, pctChange, MAX_AMOUNT } from '../js/core/money.js';
import { addDays, addMonths, isISODate, startOfWeek, eachDay, daysBetween, endOfMonth } from '../js/core/dates.js';
import {
  computeResult, validateDay, auditRecords, groupBy, summarize, previousRecord, suggestedOpening,
  movingAverage, previousWindow, frequentExpenseTitles, normalizeRecord,
} from '../js/core/accounting.js';
import { bankTotals, bankBalance, staffMonth, staffStatement, partnerStatement } from '../js/core/ledgers.js';
import { inspectBackup, buildBackup, canonicalJSON } from '../js/core/backup.js';

// ---------------- money ----------------
test('formula: result = current + expenses − yesterday', () => {
  assert.equal(computeResult(120000, 45000, 98000), 67000);
  assert.equal(computeResult(0, 0, 0), 0);
  assert.equal(computeResult(100, 0, 250), -150);
  // floating point safety
  assert.equal(computeResult(0.1, 0.2, 0), 0.3);
  assert.equal(sum([0.1, 0.2, 0.3]), 0.6);
});

test('large numbers stay exact', () => {
  assert.equal(computeResult(999_999_999_999, 1, 999_999_999_000), 1000);
  assert.equal(formatAmount(1234567890.5), '1,234,567,890.50');
  assert.equal(parseAmount(String(MAX_AMOUNT * 10)).ok, false);
});

test('parseAmount accepts the ways people type money', () => {
  const v = (s) => parseAmount(s).value;
  assert.equal(v('214500'), 214500);
  assert.equal(v('214 500'), 214500);
  assert.equal(v('214 500'), 214500);
  assert.equal(v('٢١٤٥٠٠'), 214500);
  assert.equal(v('214,500'), 214500);
  assert.equal(v('214.500'), 214500);
  assert.equal(v('1.234.567'), 1234567);
  assert.equal(v('1,250.5'), 1250.5);
  assert.equal(v('10,745,970'), 10745970);
  assert.equal(v('1.234,5'), 1234.5);
  assert.equal(v('1250.75'), 1250.75);
  assert.equal(v('2700+700+400'), 3800);
  assert.equal(v('5000-1200'), 3800);
  assert.equal(v('0'), 0);
});

test('parseAmount rejects invalid input with a reason', () => {
  assert.deepEqual(parseAmount(''), { ok: false, error: 'err.required' });
  assert.equal(parseAmount('abc').error, 'err.number');
  assert.equal(parseAmount('12a').error, 'err.number');
  assert.equal(parseAmount('-5').error, 'err.negative');
  assert.equal(parseAmount('100-500').error, 'err.negative');
  assert.equal(parseAmount('1.005').ok, true); // grouping "1.005" = 1005
  assert.equal(parseAmount('1,005').value, 1005);
  assert.equal(parseAmount('12,50').error, 'err.comma'); // never guessed: could be 12,500 missing a digit
  assert.equal(parseAmount('1,2345').error, 'err.number');
  assert.equal(parseAmount('++5').ok, false);
  assert.equal(parseAmount('NaN').ok, false);
  assert.equal(parseAmount('Infinity').ok, false);
  assert.equal(parseAmount('', { allowEmpty: true }).value, null);
});

test('formatting', () => {
  assert.equal(formatAmount(0), '0');
  // the examples asked for, and a round trip through an amount field
  for (const [n, txt] of [[10745970, '10,745,970'], [3210630, '3,210,630'], [7535340, '7,535,340'], [3037520, '3,037,520'], [767569, '767,569'], [999, '999'], [1000, '1,000'], [1250.5, '1,250.50']]) {
    assert.equal(formatAmount(n), txt);
    assert.equal(parseAmount(txt).value, n);
  }
  assert.equal(formatAmount(-1500), '−1,500');
  assert.equal(formatAmount(1500, { sign: true }), '+1,500');
  assert.equal(formatAmount(null), '—');
  assert.equal(formatAmount(NaN), '—');
  assert.equal(formatCompact(1_250_000), '1.3 M');
  assert.equal(formatCompact(350_000), '350 k');
  assert.equal(pctChange(110, 100), 10);
  assert.equal(pctChange(5, 0), null);
  assert.equal(toCents(19.99), 1999);
});

// ---------------- dates ----------------
test('dates', () => {
  assert.equal(addDays('2026-02-28', 1), '2026-03-01');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(addDays('2026-01-01', -1), '2025-12-31');
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(isISODate('2026-02-30'), false);
  assert.equal(isISODate('2026-12-11'), true);
  assert.equal(startOfWeek('2026-12-11'), '2026-12-07'); // Friday -> Monday
  assert.equal(eachDay('2026-12-30', '2027-01-02').length, 4);
  assert.equal(daysBetween('2026-03-28', '2026-03-30'), 2); // across DST in some zones
  assert.equal(endOfMonth('2026-02-10'), '2026-02-28');
});

// ---------------- day validation ----------------
const R = (date, y, c, ex = []) => normalizeRecord({ id: date, date, yesterdayBalance: y, currentBalance: c, expenses: ex.map((a, i) => ({ id: date + i, title: 't' + i, amount: a })) });

test('validateDay computes, blocks errors and warns', () => {
  const records = [R('2026-12-09', 1000, 2000, [500]), R('2026-12-10', 2000, 3000)];
  const ok = validateDay({ date: '2026-12-11', yesterdayBalance: '3000', currentBalance: '4 000', expenses: [{ title: 'Lunch', amount: '200+300' }, { title: '', amount: '' }] }, { records, today: '2026-12-11' });
  assert.equal(ok.ok, true);
  assert.equal(ok.value.totalExpenses, 500);
  assert.equal(ok.value.cashSalesResult, 1500);
  assert.equal(ok.value.expenses.length, 1);
  assert.equal(ok.warnings.length, 0);

  const dup = validateDay({ date: '2026-12-10', yesterdayBalance: '0', currentBalance: '0', expenses: [] }, { records });
  assert.equal(dup.errors.date, 'err.duplicateDay');

  const editSame = validateDay({ date: '2026-12-10', yesterdayBalance: '2000', currentBalance: '3100', expenses: [] }, { records, editingId: '2026-12-10' });
  assert.equal(editSame.ok, true);

  const future = validateDay({ date: '2026-12-12', yesterdayBalance: '0', currentBalance: '0' }, { records, today: '2026-12-11' });
  assert.equal(future.errors.date, 'err.futureDate');

  const bad = validateDay({ date: '2026-12-11', yesterdayBalance: '', currentBalance: '-1', expenses: [{ title: 'x', amount: '0' }] }, { records });
  assert.equal(bad.ok, false);
  assert.equal(bad.errors.yesterdayBalance, 'err.required');
  assert.equal(bad.errors.currentBalance, 'err.negative');
  assert.equal(bad.errors['expense.0.amount'], 'err.zeroExpense');

  const neg = validateDay({ date: '2026-12-11', yesterdayBalance: '2999', currentBalance: '1000', expenses: [] }, { records });
  const keys = neg.warnings.map((w) => w.key);
  assert.ok(keys.includes('warn.negativeResult'));
  assert.ok(keys.includes('warn.chainMismatch'));

  const gap = validateDay({ date: '2026-12-14', yesterdayBalance: '3000', currentBalance: '4000' }, { records });
  assert.ok(gap.warnings.some((w) => w.key === 'warn.gap' && w.params.days === 3));
});

test('chain helpers and audit', () => {
  const records = [R('2026-12-09', 1000, 2000), R('2026-12-10', 2000, 3000), R('2026-12-12', 2900, 3500)];
  assert.equal(previousRecord(records, '2026-12-12').date, '2026-12-10');
  assert.deepEqual(suggestedOpening(records, '2026-12-13'), { amount: 3500, from: '2026-12-12' });
  assert.equal(suggestedOpening(records, '2026-12-01'), null);
  const issues = auditRecords(records);
  assert.equal(issues.length, 1);
  assert.equal(issues[0].type, 'chain');
  const tampered = [{ ...records[0], cashSalesResult: 1 }];
  assert.equal(auditRecords(tampered)[0].type, 'formula');
});

test('aggregation and statistics', () => {
  const records = [R('2026-11-30', 0, 100), R('2026-12-01', 100, 400, [50]), R('2026-12-02', 400, 600)];
  const months = groupBy(records, 'month');
  assert.equal(months.length, 2);
  assert.equal(months[1].sales, 550);
  assert.equal(months[1].expenses, 50);
  assert.equal(months[1].avg, 275);
  const s = summarize(records);
  assert.equal(s.sales, 650);
  assert.equal(s.best.date, '2026-12-01');
  assert.equal(s.worst.date, '2026-11-30');
  assert.equal(s.median, 200);
  assert.equal(summarize([]).days, 0);
  assert.deepEqual(previousWindow('2026-12-01', '2026-12-31'), { from: '2026-10-31', to: '2026-11-30' });
  assert.equal(movingAverage(records, 2)[2], 275);
  assert.equal(groupBy(records, 'week').length, 1); // 2026-11-30 is a Monday
});

test('frequent expense titles', () => {
  const recs = [R('2026-12-01', 0, 0, [1, 2]), R('2026-12-02', 0, 0, [1])];
  assert.deepEqual(frequentExpenseTitles(recs), ['t0', 't1']);
});

// ---------------- ledgers ----------------
test('bank apps are tracked separately', () => {
  const apps = [{ id: 'a', nameAr: 'A' }, { id: 'b', nameAr: 'B', openingBalance: 1000 }];
  const entries = [
    { id: 1, date: '2026-12-01', appId: 'a', amount: 300 },
    { id: 2, date: '2026-12-02', appId: 'b', amount: 200 },
    { id: 3, date: '2026-12-03', appId: 'b', amount: 50, type: 'out' },
    { id: 4, date: '2026-11-03', appId: 'a', amount: 999 },
  ];
  const t = bankTotals(entries, apps, '2026-12-01', '2026-12-31');
  assert.equal(t.in, 500);
  assert.equal(t.out, 50);
  assert.equal(t.net, 450);
  assert.equal(t.rows.find((r) => r.app.id === 'b').net, 150);
  assert.equal(bankBalance(apps[1], entries), 1150);
  assert.equal(bankBalance(apps[0], entries), null);
});

test('staff statement: salary, advances, bonuses, deductions, carry-over', () => {
  const emp = { id: 'e', monthlySalary: 60000, startMonth: '2026-11' };
  const txs = [
    { employeeId: 'e', type: 'advance', amount: 20000, date: '2026-11-05', month: '2026-11' },
    { employeeId: 'e', type: 'payment', amount: 30000, date: '2026-11-30', month: '2026-11' },
    { employeeId: 'e', type: 'bonus', amount: 5000, date: '2026-12-02', month: '2026-12' },
    { employeeId: 'e', type: 'deduction', amount: 1000, date: '2026-12-02', month: '2026-12' },
    { employeeId: 'x', type: 'payment', amount: 777, date: '2026-12-02', month: '2026-12' },
  ];
  const nov = staffMonth(emp, txs, '2026-11');
  assert.equal(nov.due, 60000);
  assert.equal(nov.paid, 50000);
  assert.equal(nov.remaining, 10000);
  const st = staffStatement(emp, txs, '2026-12');
  assert.equal(st.rows.length, 2);
  assert.equal(st.rows[0].month, '2026-12');
  assert.equal(st.rows[0].remaining, 64000);
  assert.equal(st.balance, 74000);
});

test('partner statement with opening balance', () => {
  const p = { id: 'p' };
  const txs = [
    { partnerId: 'p', type: 'contribution', amount: 100000, date: '2026-10-01' },
    { partnerId: 'p', type: 'withdrawal', amount: 30000, date: '2026-11-10' },
    { partnerId: 'p', type: 'profit', amount: 5000, date: '2026-12-01' },
    { partnerId: 'p', type: 'adjust', amount: -500, date: '2026-12-02' },
  ];
  const s = partnerStatement(p, txs, '2026-11-01', '2026-12-31');
  assert.equal(s.opening, 100000);
  assert.equal(s.credit, 5000);
  assert.equal(s.debit, 30500);
  assert.equal(s.closing, 74500);
  assert.equal(s.balance, 74500);
  assert.equal(s.rows[0].balance, 74500);
});

// ---------------- backup ----------------
test('backup roundtrip keeps data and verifies checksum', async () => {
  const data = {
    dailyRecords: [R('2026-12-01', 0, 100, [10])],
    bankApps: [{ id: 'a', nameAr: 'A', nameFr: 'A', color: '#123456' }],
    bankAppEntries: [{ id: 'x', date: '2026-12-01', appId: 'a', amount: 5, type: 'in' }],
    employees: [], staffTransactions: [], partners: [], partnerTransactions: [],
    settings: { pharmacyName: 'Test' },
  };
  const b = await buildBackup(data);
  const res = await inspectBackup(JSON.stringify(b));
  assert.equal(res.ok, true);
  assert.equal(res.checksum, 'valid');
  assert.equal(res.data.dailyRecords[0].cashSalesResult, 110);
  b.data.dailyRecords[0].currentBalance = 999;
  const tampered = await inspectBackup(b);
  assert.equal(tampered.checksum, 'invalid');
});

test('backup rejects garbage', async () => {
  assert.equal((await inspectBackup('{not json')).errors[0].key, 'backup.notJson');
  assert.equal((await inspectBackup('[]')).errors[0].key, 'backup.notObject');
  assert.equal((await inspectBackup({ foo: 1 })).errors[0].key, 'backup.noData');
  assert.equal((await inspectBackup({ schemaVersion: 99, data: { dailyRecords: [] } })).errors[0].key, 'backup.newer');
  const dup = await inspectBackup({ data: { dailyRecords: [
    { date: '2026-12-01', currentBalance: 1, yesterdayBalance: 0, expenses: [] },
    { date: '2026-12-01', currentBalance: 2, yesterdayBalance: 0, expenses: [] },
  ] } });
  assert.equal(dup.ok, false);
  assert.equal(dup.errors[0].key, 'backup.duplicateDate');
  const badAmt = await inspectBackup({ data: { dailyRecords: [{ date: '2026-12-01', currentBalance: 'x', yesterdayBalance: 0 }] } });
  assert.equal(badAmt.ok, false);
});

test('canonical JSON is key-order independent', () => {
  assert.equal(canonicalJSON({ b: 1, a: [{ d: 2, c: 3 }] }), canonicalJSON({ a: [{ c: 3, d: 2 }], b: 1 }));
});

// Optional: a real backup from the previous version, kept OUTSIDE the repo (path via BACKUP_FILE).
const REAL = process.env.BACKUP_FILE ? new URL('file:///' + process.env.BACKUP_FILE.replace(/\\/g, '/')) : new URL('../../.no-backup.json', import.meta.url);
test('migrates the real v2 backup from the previous app', { skip: !existsSync(REAL) }, async () => {
  const raw = readFileSync(REAL, 'utf8');
  const original = JSON.parse(raw);
  const res = await inspectBackup(raw);
  assert.equal(res.ok, true, JSON.stringify(res.errors.slice(0, 3)));
  assert.equal(res.checksum, 'valid');
  assert.equal(res.sourceVersion, 2);
  assert.equal(res.counts.dailyRecords, original.counts.dailyRecords);
  assert.equal(res.counts.bankAppEntries, original.counts.bankAppEntries);
  assert.equal(res.counts.staffTransactions, original.counts.employeePayments);
  assert.equal(res.counts.employees, original.counts.employees);
  assert.equal(res.counts.partners, original.counts.partners);
  // every result is identical to what the old app stored
  const byId = new Map(original.data.dailyRecords.map((r) => [r.id, r]));
  for (const r of res.data.dailyRecords) assert.equal(r.cashSalesResult, byId.get(r.id).cashSalesResult);
  const total = (xs) => xs.reduce((a, r) => a + r.cashSalesResult, 0);
  assert.equal(total(res.data.dailyRecords), total(original.data.dailyRecords));
  assert.equal(res.data.settings.pharmacyName, original.data.settings.pharmacyName);
  // re-export -> re-import is lossless
  const again = await inspectBackup(await buildBackup(res.data));
  assert.equal(again.ok, true);
  assert.equal(again.checksum, 'valid');
  assert.deepEqual(again.data.dailyRecords, res.data.dailyRecords);
});
