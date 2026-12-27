import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBills, checkDays, analyseBills, weekday } from '../lib/pos-bills.js';

const HEAD = ['วันที่ชำระเงิน', 'เวลาที่ชำระเงิน', 'หมายเลขใบเสร็จ / ID', 'โต๊ะ', 'ชื่อเมนู', 'จำนวน', 'ยอดก่อนลด', 'ราคาสุทธิ', 'ช่องทาง', 'ประเภทการชำระเงิน', 'หมายเหตุ', 'หมวดสินค้า'];
const row = (date, bill, { menu = 'ลาเต้ - หวานน้อย x 1', qty = 1, net = 50 * qty, ch = 'หน้าร้าน (Storefront)', pay = 'โอนเงิน', note = '', cat = 'COFFEE', time = '08:15' } = {}) =>
  [date, time, bill, 'ชื่อลูกค้า', menu, qty, net, net, ch, pay, note, cat];
// วันละ 10 แก้วโอน + เงินสดต่างกันทุกวัน + LINE MAN ต่างกันทุกวัน
const day = (d) => {
  const date = `${String(d).padStart(2, '0')}/03/2026`;
  return [row(date, `a${d}`, { qty: 10 }), row(date, `b${d}`, { qty: d, pay: 'Cash', cat: 'HOT', menu: 'Hot Latte' }), row(date, `c${d}`, { net: 60 + d, ch: 'LINE MAN Delivery', pay: 'Line Man - Rabbit Linepay' })];
};
const rec = (d, x = {}) => ({ date: `2026-03-${String(d).padStart(2, '0')}`, kshop_amount: 500, cash_amount: d * 50, lineman_before_gp: 60 + d, pastry_pieces: 0, free_cups: 0, ...x });
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const issues = (days, d) => days.find((r) => r.date === `2026-03-${String(d).padStart(2, '0')}`).issues;

test('อ่านบิล: ข้ามแถวรวมและบิลยกเลิก ไม่เก็บช่องโต๊ะ', () => {
  const b = parseBills([HEAD, ...day(1), row('01/03/2026', 'v', { pay: 'Void All' }), row('01/03/2026', 'w', { note: 'Void item' }), ['รวม', ...Array(11).fill(9999)]]);
  assert.equal(b.lines.length, 3);
  assert.equal(b.lines[0].menu, 'ลาเต้');
  assert.ok(!JSON.stringify(b).includes('ชื่อลูกค้า'));
  assert.throws(() => parseBills([['วันที่', 'ยอด']]), /รายละเอียดบิล/);
});

test('วันที่ 1970: เติมให้เมื่อมีวันเดียวที่ยอดหาย ไม่งั้นแจ้งยอดที่ไม่รวม', () => {
  const lost = range(1, 7).flatMap((d) => day(d).map((r) => (d === 4 && r[8].startsWith('หน้าร้าน') ? ['01/01/1970', ...r.slice(1)] : r)));
  const b = parseBills([HEAD, ...lost]);
  assert.equal(b.fixedDate, '2026-03-04');
  assert.equal(b.undated, null);
  const two = parseBills([HEAD, ...lost.filter((r) => !r[0].startsWith('06/'))]);
  assert.equal(two.fixedDate, null);
  assert.deepEqual(two.undated, { rows: 2, net: 700 });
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

test('วันติดกันขาดกับเกินพอ ๆ กัน = ยอดสลับวัน และต่างไม่เกิน 100 บาทนับว่าตรง', () => {
  const b = parseBills([HEAD, ...range(1, 5).flatMap(day)]);
  const days = checkDays(b, [rec(1, { kshop_amount: 580 }), rec(2, { kshop_amount: 150, free_cups: 1 }), rec(3, { kshop_amount: 800 }), rec(4), rec(5)]);
  assert.deepEqual(issues(days, 1), []);
  assert.equal(issues(days, 2)[0].kind, 'shift');
  assert.equal(issues(days, 2)[0].value.date, '2026-03-03');
  assert.equal(issues(days, 3)[0].value.date, '2026-03-02');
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
