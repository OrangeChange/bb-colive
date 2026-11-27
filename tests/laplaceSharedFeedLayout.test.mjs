import test from 'node:test';
import assert from 'node:assert/strict';
import { collapsedMarginOverlap } from '../src/compat/laplace/sharedFeedLayout.ts';
test('保留正、负和混合外边距的相邻折叠距离', () => {
  assert.equal(collapsedMarginOverlap(5, 5), 5);
  assert.equal(collapsedMarginOverlap(8, 3), 3);
  assert.equal(collapsedMarginOverlap(-8, -3), -3);
  assert.equal(collapsedMarginOverlap(-8, 3), 0);
});
