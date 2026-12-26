import test from 'node:test';
import assert from 'node:assert/strict';
import { thaiDate, thaiMonth, thaiMonthShort } from '../lib/format.js';

test('thaiMonth: รับทั้งรูปแบบช่องเลือกเดือนและ month_label', () => {
  assert.equal(thaiMonth('2026-12'), 'ธันวาคม 2569');
  assert.equal(thaiMonth('12/2026'), 'ธันวาคม 2569');
  assert.equal(thaiMonthShort('01/2027'), 'ม.ค. 70');
  assert.equal(thaiMonthShort('2027-01', false), 'ม.ค.');
});

test('thaiDate: พ.ศ. และไม่เลื่อนวันตามเขตเวลา', () => {
  assert.equal(thaiDate('2026-12-05'), '5 ธ.ค. 2569');
  assert.equal(thaiDate('2026-12-31T23:59:00Z', false), '31 ธ.ค.');
});

test('วันที่ว่างหรือผิดรูปแบบคืนข้อความว่าง', () => {
  for (const v of ['', null, undefined, '2026-13', 'abc']) {
    assert.equal(thaiMonth(v), '');
    assert.equal(thaiDate(v), '');
  }
});
