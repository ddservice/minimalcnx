import test from 'node:test';
import assert from 'node:assert/strict';
import { pageNumbers } from '../lib/pagination.js';

test('เลขหน้า: แสดงหน้าแรก หน้าสุดท้าย และหน้าใกล้เคียง', () => {
  assert.deepEqual(pageNumbers(1, 1), [1]);
  assert.deepEqual(pageNumbers(2, 3), [1, 2, 3]);
  assert.deepEqual(pageNumbers(1, 20), [1, 2, null, 20]);
  assert.deepEqual(pageNumbers(4, 20), [1, 2, 3, 4, 5, null, 20]);
  assert.deepEqual(pageNumbers(10, 20), [1, null, 9, 10, 11, null, 20]);
  assert.deepEqual(pageNumbers(17, 20), [1, null, 16, 17, 18, 19, 20]);
  assert.deepEqual(pageNumbers(20, 20), [1, null, 19, 20]);
});
