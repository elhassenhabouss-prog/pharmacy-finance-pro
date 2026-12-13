// v3.4: staff salaries/payments/advances and partner withdrawals. Synthetic data only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  staffMonth, staffArchive, staffPeriod, staffTeamMonth, salaryFor, withSalaryChange, findDuplicate, duplicateIds,
  staffReview, partnerWithdrawals, partnersTotals, partnerReview, staffMonths,
} from '../js/core/people.js';
import { inspectBackup, buildBackup } from '../js/core/backup.js';

const emp = (id, salary, extra = {}) => ({ id, name: 'Employé ' + id, role: 'Test', monthlySalary: salary, startMonth: '2026-10', createdAt: '2026-10-01T00:00:00Z', ...extra });
let n = 0;
const tx = (employeeId, type, amount, date, month, extra = {}) => ({ id: 's' + ++n, employeeId, type, amount, date, month, note: '', createdAt: `2026-01-01T00:00:${String(n % 60).padStart(2, '0')}Z`, ...extra });

test('remaining = salary − payments − advances, each counted once', () => {
  const E = emp('e1', 30000);
  const T = [tx('e1', 'payment', 10000, '2026-11-05', '2026-11'), tx('e1', 'advance', 5000, '2026-11-12', '2026-11'), tx('e1', 'payment', 5000, '2026-11-20', '2026-11')];
  const m = staffMonth(E, T, '2026-11');
  assert.deepEqual([m.salary, m.paid, m.advance, m.remaining, m.status], [30000, 15000, 5000, 10000, 'partial']);
  assert.equal(Math.round(m.ratio * 100), 67);
  const full = staffMonth(E, [...T, tx('e1', 'payment', 10000, '2026-11-28', '2026-11')], '2026-11');
  assert.deepEqual([full.remaining, full.status], [0, 'full']);
  assert.equal(staffMonth(E, T, '2026-12').status, 'none');
});

test('an unpaid month stays unpaid; nothing is carried or counted twice', () => {
  const E = emp('e2', 20000);
  const T = [tx('e2', 'payment', 12000, '2026-10-30', '2026-10')];
  const a = staffArchive(E, T, '2026-12');
  assert.deepEqual(a.rows.map((r) => r.month), ['2026-12', '2026-11', '2026-10']);
  assert.deepEqual(a.rows.map((r) => r.remaining), [20000, 20000, 8000]);
  assert.equal(a.unpaidBefore, 28000); // Oct 8 000 + Nov 20 000; December is the current month
  assert.equal(staffMonth(E, T, '2026-12').remaining, 20000); // December does not include October's rest
});

test('changing the salary never rewrites earlier months', () => {
  const E = emp('e3', 20000);
  const E2 = { ...E, monthlySalary: 25000, salaryHistory: withSalaryChange(E, 25000, '2026-12') };
  assert.equal(salaryFor(E2, '2026-10'), 20000);
  assert.equal(salaryFor(E2, '2026-11'), 20000);
  assert.equal(salaryFor(E2, '2026-12'), 25000);
  assert.equal(salaryFor(E2, '2027-03'), 25000);
  const E3 = { ...E2, salaryHistory: withSalaryChange(E2, 27000, '2027-02') };
  assert.deepEqual(['2026-11', '2026-12', '2027-01', '2027-02'].map((m) => salaryFor(E3, m)), [20000, 25000, 25000, 27000]);
  assert.equal(salaryFor(emp('x', 18000), '2020-01'), 18000); // no history: current salary
});

test('older bonus / deduction / settlement keep their effect and are listed for review', () => {
  const E = emp('e4', 30000);
  const T = [tx('e4', 'bonus', 2000, '2026-11-03', '2026-11'), tx('e4', 'deduction', 1000, '2026-11-04', '2026-11'), tx('e4', 'settlement', 6000, '2026-11-30', '2026-11')];
  const m = staffMonth(E, T, '2026-11');
  assert.deepEqual([m.due, m.paid, m.remaining, m.adjust], [31000, 6000, 25000, 1000]);
  assert.deepEqual(staffReview(E, T).map((r) => r.reason).sort(), ['bonus', 'deduction', 'settlement']);
  // archiving keeps the record but takes it out of totals
  const archived = T.map((t) => (t.type === 'bonus' ? { ...t, archived: true } : t));
  assert.equal(staffMonth(E, archived, '2026-11').due, 29000);
  assert.equal(archived.length, 3);
});

test('identical payments are flagged, never deleted, and new copies are detected', () => {
  const T = [tx('e5', 'payment', 7000, '2026-11-10', '2026-11'), tx('e5', 'payment', 7000, '2026-11-10', '2026-11')];
  assert.equal(duplicateIds(T).size, 1);
  assert.equal(staffMonth(emp('e5', 20000), T, '2026-11').paid, 14000); // unchanged until the user decides
  assert.ok(findDuplicate(T, { employeeId: 'e5', type: 'payment', amount: 7000, date: '2026-11-10', month: '2026-11' }));
  assert.equal(findDuplicate(T, { employeeId: 'e5', type: 'payment', amount: 7000, date: '2026-11-10', month: '2026-10' }), null);
  assert.equal(duplicateIds(T.map((t, i) => (i ? { ...t, notDuplicate: true } : t))).size, 0);
});

test('team month totals and period statement', () => {
  const A = emp('a', 30000), B = emp('b', 20000), C = emp('c', 15000, { startMonth: '2027-01' });
  const T = [tx('a', 'payment', 30000, '2026-11-28', '2026-11'), tx('b', 'advance', 4000, '2026-11-10', '2026-11')];
  const team = staffTeamMonth([A, B, C], T, '2026-11');
  assert.deepEqual([team.count, team.salary, team.paid, team.advance, team.remaining], [2, 50000, 30000, 4000, 16000]);
  const p = staffPeriod(B, T, '2026-10', '2026-11');
  assert.deepEqual([p.salary, p.paid, p.advance, p.remaining, p.advances.length], [40000, 0, 4000, 36000, 1]);
  assert.deepEqual(staffMonths(emp('d', 1000, { startMonth: '2026-11', active: false, endMonth: '2026-11' }), [], '2027-02'), ['2026-11']);
});

const ptx = (partnerId, type, amount, date, extra = {}) => ({ id: 'p' + ++n, partnerId, type, amount, date, note: '', createdAt: `2026-01-01T00:01:${String(n % 60).padStart(2, '0')}Z`, ...extra });

test('partners: withdrawals only, other older operations are reviewed and never counted', () => {
  const P = [{ id: 'p1', name: 'Associé 1', openingBalance: 50000 }, { id: 'p2', name: 'Associé 2' }];
  const T = [ptx('p1', 'withdrawal', 10000, '2026-11-02'), ptx('p1', 'withdrawal', 2500, '2026-12-01'), ptx('p1', 'contribution', 90000, '2026-11-03'), ptx('p2', 'withdrawal', 4000, '2026-11-20'), ptx('p2', 'withdrawal', 1000, '2026-11-25', { archived: true })];
  assert.equal(partnerWithdrawals(P[0], T, '2026-11-01', '2026-11-30').total, 10000);
  const all = partnersTotals(P, T, '2026-11-01', '2026-11-30');
  assert.deepEqual([all.total, all.count, all.rows[1].total], [14000, 2, 4000]);
  assert.deepEqual(partnerReview(P[0], T).map((r) => r.reason), ['contribution']);
  assert.equal(partnersTotals(P, T).total, 16500);
});

test('backups keep photos, salary history, start date and archived flags; old backups still load', async () => {
  const photo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const data = {
    settings: {}, dailyRecords: [], bankAppEntries: [], bankApps: [],
    employees: [{ ...emp('e9', 22000), photo, startDate: '2026-10-15', salaryHistory: [{ from: '0000-01', amount: 20000 }, { from: '2026-12', amount: 22000 }] }],
    staffTransactions: [tx('e9', 'payment', 5000, '2026-11-02', '2026-11', { archived: true, notDuplicate: true })],
    partners: [{ id: 'p9', name: 'Associé', photo }], partnerTransactions: [ptx('p9', 'withdrawal', 3000, '2026-11-02')],
  };
  const r = await inspectBackup(JSON.stringify(await buildBackup(data)));
  assert.equal(r.ok, true);
  const e = r.data.employees[0];
  assert.equal(e.photo, photo);
  assert.equal(e.startDate, '2026-10-15');
  assert.deepEqual(e.salaryHistory, data.employees[0].salaryHistory);
  assert.equal(r.data.staffTransactions[0].archived, true);
  assert.equal(r.data.staffTransactions[0].notDuplicate, true);
  assert.equal(r.data.partners[0].photo, photo);
  // an old backup (original format) without the new keys
  const old = await inspectBackup(JSON.stringify({ employees: [{ id: 'o1', name: 'Ancien', monthlySalary: 15000, createdAt: '2026-11-01T00:00:00Z' }], employeePayments: [{ id: 'op1', employeeId: 'o1', amount: 5000, date: '2026-11-05', month: '2026-11' }], partners: [{ id: 'op', name: 'Associé' }], dailyRecords: [] }));
  assert.equal(old.ok, true);
  assert.equal('photo' in old.data.employees[0], false); // keeps the device photo on import
  assert.equal(staffMonth(old.data.employees[0], old.data.staffTransactions, '2026-11').remaining, 10000);
  // an unsafe photo is dropped, the rest loads
  const bad = await inspectBackup(JSON.stringify({ employees: [{ id: 'b1', name: 'X', monthlySalary: 1, photo: 'https://example.com/x.png' }], dailyRecords: [] }));
  assert.equal(bad.data.employees[0].photo, null);
});
