// v3.3: one accounting source for cash sales, app sales and total collections. Synthetic data only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeResult } from '../js/core/accounting.js';
import {
  dayFigures, daySeries, periodFigures, bankForDate, bankInRange, previousDay, metricValue, stats, change,
  incompleteDates, appRanking, collectionIndex,
} from '../js/core/collections.js';
import { inspectBackup, buildBackup } from '../js/core/backup.js';

const rec = (date, current, expenses, yesterday) => ({
  id: 'r' + date, date, currentBalance: current, totalExpenses: expenses, yesterdayBalance: yesterday,
  cashSalesResult: computeResult(current, expenses, yesterday), expenses: [],
});
let n = 0;
const ent = (date, appId, amount, extra = {}) => ({ id: 'c' + ++n, date, appId, amount, createdAt: `2026-01-01T00:00:${String(n % 60).padStart(2, '0')}Z`, ...extra });

// The example from the specification: 220 000 + 150 200 − 170 000 = 200 200; apps 488 430; total 688 630.
const D = '2026-12-12';
const R = rec(D, 220000, 150200, 170000);
const APPS = [ent(D, 'bankily', 250000), ent(D, 'masrvi', 138430), ent(D, 'sedad', 100000)];

test('specification example: 200 200 cash + 488 430 apps = 688 630', () => {
  assert.equal(R.cashSalesResult, 200200);
  const d = dayFigures(R, APPS);
  assert.equal(d.cash, 200200);
  assert.equal(d.bank, 488430);
  assert.equal(d.total, 688630);
  assert.equal(d.bankRecorded, true);
  const p = periodFigures([R], APPS, D, D);
  assert.equal(p.total, 688630);
  assert.equal(Math.round(p.cashShare * 100), 29);
  assert.equal(Math.round(p.bankShare * 100), 71);
});

test('the same figure comes out of every entry point (home, ledger, day detail, analytics, reports)', () => {
  const recs = [R, rec('2026-12-11', 170000, 20000, 150000)];
  const entries = [...APPS, ent('2026-12-11', 'bankily', 5000)];
  const fromDay = dayFigures(R, entries).total;
  const fromSeries = daySeries(recs, entries, '2026-12-01', '2026-12-31').find((x) => x.date === D).total;
  const fromPeriod = periodFigures(recs, entries, D, D).total;
  const fromMonth = periodFigures(recs, entries, '2026-12-01', '2026-12-31');
  assert.equal(fromDay, 688630);
  assert.equal(fromSeries, 688630);
  assert.equal(fromPeriod, 688630);
  assert.equal(fromMonth.total, 688630 + 40000 + 5000);
  assert.equal(fromMonth.daysRecorded, 2);
});

test('apps never change the cash equation, and expenses are not deducted a second time', () => {
  const before = R.cashSalesResult;
  const d = dayFigures(R, [ent(D, 'x', 999999)]);
  assert.equal(R.cashSalesResult, before);
  assert.equal(d.total, 200200 + 999999);
});

test('a recorded zero is different from nothing recorded', () => {
  const none = bankForDate([], D);
  assert.deepEqual([none.recorded, none.amount], [false, 0]);
  const zero = bankForDate([ent(D, 'bankily', 0)], D);
  assert.deepEqual([zero.recorded, zero.amount], [true, 0]);
  assert.equal(metricValue(dayFigures(R, []), 'bank'), null);
  assert.equal(metricValue(dayFigures(R, [ent(D, 'bankily', 0)]), 'bank'), 0);
});

test('unrecorded days are not zero: averages use recorded days only', () => {
  const recs = [rec('2026-12-01', 1000, 0, 0), rec('2026-12-10', 3000, 0, 1000)]; // gap of 8 days
  const p = periodFigures(recs, [], '2026-12-01', '2026-12-10');
  assert.equal(p.daysRecorded, 2);
  assert.equal(p.avgTotal, 1500);
  assert.equal(stats([null, 10, 20]).avg, 15);
  assert.equal(stats([]).avg, null);
});

test('no misleading growth without a comparison', () => {
  assert.equal(change(100, null), null);
  assert.equal(change(100, 0), null);
  assert.equal(change(null, 100), null);
  assert.equal(Math.round(change(150, 100)), 50);
});

test('previous recorded day skips gaps', () => {
  const recs = [rec('2026-12-01', 1000, 0, 0), rec('2026-12-05', 1500, 0, 1000)];
  assert.equal(previousDay(recs, [], '2026-12-05').date, '2026-12-01');
  assert.equal(previousDay(recs, [], '2026-12-01'), null);
});

test('collections on a day without a cash record are flagged incomplete but still counted in the period', () => {
  const recs = [R];
  const entries = [...APPS, ent('2026-12-13', 'bankily', 7000)];
  assert.deepEqual(incompleteDates(recs, entries), ['2026-12-13']);
  const p = periodFigures(recs, entries, '2026-12-01', '2026-12-31');
  assert.equal(p.bank, 488430 + 7000);
  assert.equal(p.daysRecorded, 1);
});

test('back-dated entries, edits and deletions are reflected immediately (no stale cache)', () => {
  let entries = [...APPS];
  assert.equal(periodFigures([R], entries, D, D).total, 688630);
  entries = [...entries, ent('2026-12-10', 'bim', 1234)];                 // back-dated
  assert.equal(bankInRange(entries, '2026-12-10', '2026-12-10').total, 1234);
  entries = entries.map((e) => (e.appId === 'sedad' ? { ...e, amount: 90000 } : e)); // edit
  assert.equal(dayFigures(R, entries).total, 678630);
  entries = entries.filter((e) => e.appId !== 'masrvi');                   // delete
  assert.equal(dayFigures(R, entries).total, 540200);
  assert.notEqual(collectionIndex(entries), collectionIndex([...entries]));
});

test('duplicates are never counted twice', () => {
  const entries = [...APPS, { ...APPS[0], id: 'dup', createdAt: '2026-12-12T23:00:00Z' }];
  const d = dayFigures(R, entries);
  assert.equal(d.total, 688630);
  assert.equal(bankInRange(entries).review.length, 1);
});

test('app ranking and shares', () => {
  const p = periodFigures([R], APPS, D, D);
  const ranked = appRanking([{ id: 'sedad' }, { id: 'bankily' }, { id: 'masrvi' }, { id: 'bci' }], p.byApp);
  assert.deepEqual(ranked.map((r) => r.app.id), ['bankily', 'masrvi', 'sedad', 'bci']);
  assert.equal(Math.round(ranked[0].share * 1000), 512);
  assert.equal(ranked[3].recorded, false);
  assert.ok(Math.abs(ranked.reduce((a, r) => a + r.share, 0) - 1) < 1e-9);
});

test('the example survives a backup round trip with the same total', async () => {
  const data = {
    dailyRecords: [{ ...R, expenses: [{ id: 'x', title: 'T', amount: 150200 }], createdAt: '2026-12-12T20:00:00Z', updatedAt: '2026-12-12T20:00:00Z' }],
    bankApps: [{ id: 'bankily', nameAr: 'بنكيلي' }, { id: 'masrvi', nameAr: 'مصرفي' }, { id: 'sedad', nameAr: 'السداد' }],
    bankAppEntries: APPS,
    employees: [], staffTransactions: [], partners: [], partnerTransactions: [], settings: {},
  };
  const res = await inspectBackup(JSON.stringify(await buildBackup(data)));
  assert.equal(res.ok, true);
  assert.equal(dayFigures(res.data.dailyRecords[0], res.data.bankAppEntries).total, 688630);
});
