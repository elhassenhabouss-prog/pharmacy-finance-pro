// Bank-app logos in backups (v3.2). Synthetic data only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inspectBackup, buildBackup, isLogoDataURL, LOGO_MAX_CHARS } from '../js/core/backup.js';
import { computeResult } from '../js/core/accounting.js';

// 1×1 transparent PNG, generated for the test
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
const WEBP = 'data:image/webp;base64,UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==';

const base = (apps) => ({
  dailyRecords: [{ id: 'r1', date: '2026-03-10', currentBalance: 238350, totalExpenses: 209900, yesterdayBalance: 272430, cashSalesResult: computeResult(238350, 209900, 272430), expenses: [{ id: 'x1', title: 'T', amount: 209900 }], createdAt: '2026-03-10T20:00:00Z', updatedAt: '2026-03-10T20:00:00Z' }],
  bankApps: apps.map((a) => ({ updatedAt: '2026-03-10T20:00:00Z', ...a })),
  bankAppEntries: [{ id: 'e1', date: '2026-03-10', appId: 'bankily', amount: 600000, createdAt: '2026-03-10T20:00:00Z', updatedAt: '2026-03-10T20:00:00Z' }],
  employees: [], staffTransactions: [], partners: [], partnerTransactions: [], settings: {},
});

test('logo validation accepts embedded PNG/JPEG/WebP only', () => {
  assert.equal(isLogoDataURL(PNG), true);
  assert.equal(isLogoDataURL(WEBP), true);
  assert.equal(isLogoDataURL('data:image/jpeg;base64,/9j/4AAQ'), true);
  assert.equal(isLogoDataURL('https://example.test/logo.png'), false, 'no external links');
  assert.equal(isLogoDataURL('data:image/svg+xml;base64,PHN2Zz4='), false, 'no SVG (could carry script)');
  assert.equal(isLogoDataURL('data:image/gif;base64,R0lGOD'), false);
  assert.equal(isLogoDataURL('data:image/png;base64,abc"onerror=x'), false);
  assert.equal(isLogoDataURL('data:image/png;base64,' + 'A'.repeat(LOGO_MAX_CHARS)), false, 'oversized');
  assert.equal(isLogoDataURL(null), false);
});

test('logos survive a backup round trip, tied to the app id', async () => {
  const data = base([
    { id: 'bankily', nameAr: 'بنكيلي', nameFr: 'Bankily', color: '#E8730C', logo: PNG },
    { id: 'masrvi', nameAr: 'مصرفي', nameFr: 'Masrvi', color: '#2C6CB0', logo: WEBP },
    { id: 'sedad', nameAr: 'السداد', nameFr: 'Sedad', color: '#2E7D4F', logo: null },
  ]);
  const json = JSON.stringify(await buildBackup(data));
  const res = await inspectBackup(json);
  assert.equal(res.ok, true);
  const byId = Object.fromEntries(res.data.bankApps.map((a) => [a.id, a]));
  assert.equal(byId.bankily.logo, PNG);
  assert.equal(byId.masrvi.logo, WEBP);
  assert.equal(byId.sedad.logo, null, 'explicit "no logo" is kept as such');
  // renaming the app does not detach its logo
  const renamed = await inspectBackup(JSON.stringify(await buildBackup(base([{ id: 'bankily', nameAr: 'اسم جديد', nameFr: 'New', logo: PNG }]))));
  assert.equal(renamed.data.bankApps[0].logo, PNG);
});

test('old backups without logos still load; logo key stays absent so the device keeps its own', async () => {
  const res = await inspectBackup(JSON.stringify(await buildBackup(base([{ id: 'bankily', nameAr: 'بنكيلي', nameFr: 'Bankily', color: '#E8730C' }]))));
  assert.equal(res.ok, true);
  assert.equal('logo' in res.data.bankApps[0], false);
  assert.equal(res.data.bankAppEntries.length, 1);
});

test('unsafe or external logos in a file are dropped, the rest of the backup loads', async () => {
  const res = await inspectBackup(JSON.stringify(await buildBackup(base([
    { id: 'bankily', nameAr: 'بنكيلي', logo: 'https://example.test/x.png' },
    { id: 'bim', nameAr: 'بيم', logo: 'data:image/svg+xml;base64,PHN2Zz4=' },
  ]))));
  assert.equal(res.ok, true);
  assert.deepEqual(res.data.bankApps.map((a) => a.logo), [null, null]);
});

test('logos do not change any accounting figure', async () => {
  const withLogo = await inspectBackup(JSON.stringify(await buildBackup(base([{ id: 'bankily', nameAr: 'بنكيلي', logo: PNG }]))));
  const without = await inspectBackup(JSON.stringify(await buildBackup(base([{ id: 'bankily', nameAr: 'بنكيلي' }]))));
  assert.deepEqual(withLogo.data.dailyRecords, without.data.dailyRecords);
  assert.deepEqual(withLogo.data.bankAppEntries, without.data.bankAppEntries);
  assert.equal(withLogo.data.dailyRecords[0].cashSalesResult, 175820);
});
