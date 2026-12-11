import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plural, t } from '../js/i18n.js';

test('Arabic counted nouns follow number agreement', () => {
  assert.equal(plural(1, 'day', 'ar'), 'يوم واحد');
  assert.equal(plural(2, 'day', 'ar'), 'يومان');
  assert.equal(plural(3, 'day', 'ar'), '3 أيام');
  assert.equal(plural(10, 'day', 'ar'), '10 أيام');
  assert.equal(plural(11, 'day', 'ar'), '11 يوم');
  assert.equal(plural(103, 'day', 'ar'), '103 أيام');
  assert.equal(plural(132, 'day', 'ar'), '132 يوم');
  assert.equal(plural(0, 'day', 'ar'), '0 أيام');
});

test('French counted nouns and template substitution', () => {
  assert.equal(plural(1, 'op', 'fr'), '1 opération');
  assert.equal(plural(5, 'op', 'fr'), '5 opérations');
  assert.equal(t('ledger.days', { n: 4 }, 'ar'), '4 أيام');
  assert.equal(t('staff.deleteBody', { n: 2 }, 'ar'), 'سيُحذف العامل وكل عملياته (عمليتان). لا يمكن التراجع.');
});
