import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBills, checkDays, analyseBills, weekday } from '../lib/pos-bills.js';

const HEAD = ['วันที่ชำระเงิน', 'เวลาที่ชำระเงิน', 'หมายเลขใบเสร็จ / ID', 'โต๊ะ', 'ชื่อเมนู', 'จำนวน', 'ยอดก่อนลด', 'ราคาสุทธิ', 'ช่องทาง', 'ประเภทการชำระเงิน', 'หมายเหตุ', 'หมวดสินค้า', 'รหัสถาดเก็บเงิน'];
const row = (date, bill, { menu = 'ลาเต้ - หวานน้อย x 1', qty = 1, net = 50 * qty, ch = 'หน้าร้าน (Storefront)', pay = 'โอนเงิน', note = '', cat = 'COFFEE', time = '08:15', tray = `T${date}` } = {}) =>
  [date, time, bill, 'ชื่อลูกค้า', menu, qty, net, net, ch, pay, note, cat, tray];
// วันละ 10 แก้วโอน + เงินสดต่างกันทุกวัน + LINE MAN ต่างกันทุกวัน
const day = (d) => {
  const date = `${String(d).padStart(2, '0')}/03/2026`;
  return [row(date, `a${d}`, { qty: 10 }), row(date, `b${d}`, { qty: d, pay: 'Cash', cat: 'HOT', menu: 'Hot Latte' }), row(date, `c${d}`, { net: 60 + d, ch: 'LINE MAN Delivery', pay: 'Line Man - Rabbit Linepay' })];
};
const rec = (d, x = {}) => ({ date: `2026-03-${String(d).padStart(2, '0')}`, kshop_amount: 500, cash_amount: d * 50, lineman_before_gp: 60 + d, pastry_pieces: 0, free_cups: 0, ...x });
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const issues = (days, d) => days.find((r) => r.date === `2026-03-${String(d).padStart(2, '0')}`).issues;

test('อ่านบิล: ข้ามแถวรวมและบิลยกเลิก ไม่เก็บช่องโต๊ะ', () => {
  const b = parseBills([HEAD, ...day(1), row('01/03/2026', 'v', { pay: 'Void All' }), row('01/03/2026', 'w', { note: 'Void item' }), ['รวม', ...Array(12).fill(9999)]]);
  assert.equal(b.lines.length, 3);
  assert.equal(b.lines[0].menu, 'ลาเต้');
  assert.ok(!JSON.stringify(b).includes('ชื่อลูกค้า'));
  assert.throws(() => parseBills([['วันที่', 'ยอด']]), /รายละเอียดบิล/);
});

test('วันที่จริงมาจากรอบขาย: บิลก่อน 7 โมงที่ไฟล์ลงเป็นวันก่อนหน้า และบิล 01/01/1970', () => {
  const b = parseBills([HEAD, ...range(1, 3).flatMap(day),
    row('01/03/2026', 'early', { time: '06:50', tray: 'T02/03/2026' }),
    row('01/01/1970', 'x', { qty: 2, tray: 'T03/03/2026' }),
    row('01/01/1970', 'y', { qty: 3, tray: 'ไม่รู้จัก' })]);
  assert.equal(b.lines.find((l) => l.bill === 'early').date, '2026-03-02');
  assert.equal(b.lines.find((l) => l.bill === 'x').date, '2026-03-03');
  assert.equal(b.moved, 2);
  assert.deepEqual(b.undated, { rows: 1, net: 150 });
  assert.ok(!b.lines.some((l) => l.bill === 'y'));
  assert.deepEqual([b.from, b.to], ['2026-03-01', '2026-03-03']);
});

test('ตรวจรายวัน: ตรง แก้วฟรี ขาด เกิน LINE MAN และยังไม่บันทึก', () => {
  const b = parseBills([HEAD, ...range(1, 8).flatMap(day)]);
  const days = checkDays(b, [
    rec(1),
    rec(2, { kshop_amount: 350, free_cups: 3 }), // หักแก้วฟรี 3 แก้วแล้วพอดี
    rec(3, { kshop_amount: 200 }), // ขาด 300 ยังไม่ลงแก้วฟรี
    rec(4, { kshop_amount: 100, free_cups: 1 }), // ขาด 400 แต่ลงฟรีแค่ 1
    rec(5, { kshop_amount: 1200 }),
    rec(6, { lineman_before_gp: 0 }),
    rec(7),
  ]);
  assert.deepEqual(issues(days, 1), []);
  assert.deepEqual(issues(days, 2), []);
  assert.deepEqual(issues(days, 3), [{ kind: 'free', value: 6 }]);
  assert.equal(issues(days, 4)[0].kind, 'short');
  assert.deepEqual(issues(days, 5), [{ kind: 'over', value: 700 }]);
  assert.deepEqual(issues(days, 6), [{ kind: 'lineman', value: 66 }]);
  assert.equal(issues(days, 8)[0].kind, 'missing');
});

test('ลงผิดวัน: บอกวันที่ถูกต้อง', () => {
  const b = parseBills([HEAD, ...range(1, 5).flatMap(day).map((r) => (r[0].startsWith('03/') && r[2] === 'a3' ? row('03/03/2026', 'a3', { qty: 12 }) : r))]);
  const swapped = { ...rec(4), date: '2026-03-03' };
  const days = checkDays(b, [rec(1), rec(2), swapped, rec(4), rec(5)]);
  assert.deepEqual(issues(days, 3), [{ kind: 'wrongday', value: '2026-03-04' }]);
  assert.deepEqual(issues(days, 4), []);
});

test('ต่างไม่เกิน 100 บาทนับว่าตรง และเทียบจำนวนขนม', () => {
  const b = parseBills([HEAD, ...range(1, 2).flatMap(day), row('02/03/2026', 'a2', { menu: 'คุกกี้', cat: 'BAKERY', net: 0 })]);
  const days = checkDays(b, [rec(1, { kshop_amount: 580 }), rec(2)]);
  assert.deepEqual(issues(days, 1), []);
  assert.deepEqual(issues(days, 2), [{ kind: 'pieces', value: { bill: 1, rec: 0 } }]);
});

test('วิเคราะห์: ยอดต่อบิล ช่วงเวลา และเมนูต่อสัปดาห์นับจากวันเริ่มขาย', () => {
  const b = parseBills([HEAD, ...range(1, 14).flatMap(day), row('14/03/2026', 'a14', { menu: 'คุกกี้', cat: 'BAKERY', net: 40 }), row('14/03/2026', 'z', { menu: 'น้ำดื่ม', cat: 'น้ำดื่ม', net: 10 })]);
  const a = analyseBills(b, 'front');
  assert.equal(a.bills, 29);
  assert.equal(a.net, 14 * 500 + 105 * 50 + 50);
  assert.equal(a.hours.length, 1);
  assert.equal(a.menus.find((m) => m.menu === 'คุกกี้').perWeek, 1);
  assert.equal(a.menus.find((m) => m.menu === 'ลาเต้').perWeek, 70);
  assert.ok(!a.menus.some((m) => m.menu === 'น้ำดื่ม'));
  assert.equal(analyseBills(b, 'lineman').bills, 14);
  assert.equal(weekday('2026-03-01'), 6); // อาทิตย์
});
