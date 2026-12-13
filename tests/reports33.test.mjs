// v3.3: PDF reports use the same accounting source as the screens. Synthetic data only.
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const { state } = await import('../js/data/store.js');
const { financialReport, staffStatementDoc } = await import('../js/report/docs.js');
const { computeResult } = await import('../js/core/accounting.js');

const D = '2026-12-12';
const rec = (date, cur, exp, prev) => ({
  id: 'r' + date, date, currentBalance: cur, totalExpenses: exp, yesterdayBalance: prev,
  cashSalesResult: computeResult(cur, exp, prev), expenses: [{ id: 'e' + date, title: 'Test', amount: exp }], notes: '',
});
state.bankApps = [
  { id: 'bankily', nameAr: 'تطبيق أ', nameFr: 'App A', color: '#C27A12' },
  { id: 'masrvi', nameAr: 'تطبيق ب', nameFr: 'App B', color: '#1F6FA8' },
  { id: 'sedad', nameAr: 'تطبيق ج', nameFr: 'App C', color: '#1E7A4C' },
];
state.dailyRecords = [rec(D, 220000, 150200, 170000)];
state.bankAppEntries = [
  { id: 'c1', date: D, appId: 'bankily', amount: 250000 },
  { id: 'c2', date: D, appId: 'masrvi', amount: 138430 },
  { id: 'c3', date: D, appId: 'sedad', amount: 100000 },
];
state.settings = { pharmacyName: 'Test' };

const text = (doc) => doc.blocks.map((b) => b.html || JSON.stringify(b.table || '')).join(' ').replace(/[  ]/g, ' ');

for (const [type, from, to] of [['daily', D, D], ['weekly', '2026-12-07', '2026-12-13'], ['monthly', '2026-12-01', '2026-12-31'], ['custom', '2026-12-10', D], ['annual', '2026-01-01', '2026-12-31']]) {
  test(`${type} report shows 200 200 + 488 430 = 688 630`, () => {
    for (const lang of ['ar', 'fr']) {
      const s = text(financialReport({ type, from, to, lang, banks: true, expenses: true }));
      assert.match(s, /688 630/, `${type}/${lang} total`);
      assert.match(s, /200 200/, `${type}/${lang} cash`);
      assert.match(s, /488 430/, `${type}/${lang} apps`);
      assert.doesNotMatch(s, /rp-sign/, 'no signature or stamp block in v3.3');
    }
  });
}

test('older special movements are shown as "to review" and never added to a report', () => {
  const before = state.bankAppEntries;
  state.bankAppEntries = [...before, { id: 'old1', date: D, appId: 'bankily', amount: 9999, type: 'out', kind: 'withdrawal' }];
  const s = text(financialReport({ type: 'daily', from: D, to: D, lang: 'fr', banks: true, expenses: true }));
  assert.match(s, /688 630/);
  assert.doesNotMatch(s, /698 629|9 999/);
  assert.match(s, /vérification/);
  state.bankAppEntries = before;
});

test('staff statements carry no signature or stamp block', () => {
  state.employees = [{ id: 'e1', name: 'Test', salary: 1000, active: true }];
  state.staffTransactions = [];
  const doc = staffStatementDoc ? staffStatementDoc({ employeeId: 'e1', lang: 'ar' }) : null;
  if (doc) assert.doesNotMatch(text(doc), /rp-sign/);
});
