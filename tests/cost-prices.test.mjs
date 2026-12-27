import test from 'node:test';
import assert from 'node:assert/strict';
import { costPriceBoard, hasVat, paidUnitPrice, priceWarning, summarizeItem } from '../lib/cost-prices.js';

const row = (date, unit_price, { qty = 5, vat = false, ...x } = {}) => ({
  id: date + unit_price, date, item_name: 'เมล็ด', unit_price, quantity: qty,
  total_amount: Math.round(unit_price * qty * (vat ? 1.07 : 1) * 100) / 100, ...x,
});

test('ราคารวม VAT กับราคาก่อน VAT ที่ติ๊ก VAT = จ่ายเท่ากัน ไม่ใช่ราคาลง', () => {
  const s = summarizeItem([row('2026-06-03', 535), row('2026-07-03', 500, { vat: true })]);
  assert.equal(s.status, 'same');
  assert.equal(s.last, 535);
  assert.equal(hasVat(row('2026-07-03', 500, { vat: true })), true);
  assert.equal(hasVat(row('2026-07-03', 535)), false);
  assert.equal(paidUnitPrice({ quantity: 0, total_amount: 10 }), null);
});

test('แก้ไขรายการเดิม: รู้ว่าเคยติ๊ก VAT จากยอดรวม รวมถึงราคาน้อยและจำนวนเศษ', () => {
  for (const [price, qty] of [[500, 5], [0.5, 1], [1177.57, 6], [33.33, 0.35], [7, 3]]) {
    assert.equal(hasVat(row('2026-07-01', price, { qty, vat: true })), true, `${price}x${qty} vat`);
    assert.equal(hasVat(row('2026-07-01', price, { qty })), false, `${price}x${qty}`);
  }
  assert.equal(hasVat({ unit_price: null, quantity: 1, total_amount: 10 }), false);
});

test('ลืมติ๊ก VAT ถูกติดธง ไม่นับเป็นราคาลง ไม่ว่าจะมาก่อนหรือหลัง', () => {
  const v = { vat: true };
  const a = summarizeItem([row('2026-07-01', 100, v), row('2026-07-08', 100), row('2026-07-15', 100, v)]);
  assert.deepEqual([a.status, a.last, a.points[1].flag, a.points[1].usual], ['same', 107, 'vat', 107]);
  const b = summarizeItem([row('2026-07-01', 100), row('2026-07-08', 100, v)]);
  assert.deepEqual([b.status, b.last, b.points[0].flag], ['same', 107, 'vat']);
});

test('ขนมที่จ่าย 40 ตลอด มี 42.80 ครั้งเดียว → ธงอยู่ที่ครั้งเดียวนั้น ไม่ใช่ทุกครั้งที่เหลือ', () => {
  const s = summarizeItem([row('2026-06-02', 42.8), row('2026-06-06', 40), row('2026-06-16', 40), row('2026-06-22', 40)]);
  assert.deepEqual([s.status, s.last, s.points.map((p) => p.flag || '').join()], ['same', 40, 'vat,,,']);
});

test('ราคาเพี้ยนครั้งเดียวแล้วกลับ = ให้ตรวจ ไม่ใช่ราคาขึ้น', () => {
  const s = summarizeItem([row('2026-06-03', 535), row('2026-06-10', 588.5), row('2026-06-17', 535), row('2026-06-20', 600), row('2026-06-26', 535)]);
  assert.equal(s.status, 'same');
  assert.deepEqual(s.points.map((p) => p.flag || ''), ['', 'spike', '', 'spike', '']);
});

test('ราคาขึ้น/ลงจริง เทียบต้นช่วงกับล่าสุด พร้อมวันที่เริ่มราคาใหม่', () => {
  const up = summarizeItem([row('2026-09-28', 1200), row('2026-07-27', 1000), row('2026-08-31', 1200)]);
  assert.deepEqual([up.status, up.first, up.last, up.since], ['up', 1000, 1200, '2026-08-31']);
  assert.equal(Math.round(up.change), 20);
  assert.equal(summarizeItem([row('2026-07-01', 2800), row('2026-08-25', 2500)]).status, 'down');
  assert.equal(summarizeItem([row('2026-07-01', 2800)]).status, 'once');
});

test('เปลี่ยนหน่วยนับไม่ถือว่าราคาลง 97%', () => {
  const s = summarizeItem([row('2026-07-04', 1540), row('2026-08-05', 35), row('2026-09-05', 35)]);
  assert.deepEqual([s.status, s.unitChanged, s.points.length], ['same', true, 2]);
});

test('ครั้งแรกในช่วงที่ดูลงราคาผิด ต้องไม่กลายเป็นราคาขึ้น (ชาเขียว 3 ก.ค. 2026)', () => {
  const rows = [row('2026-06-17', 502.9), row('2026-07-03', 438.7), row('2026-07-04', 502.9), row('2026-11-24', 502.9)];
  const s = summarizeItem(rows, '2026-07-01');
  assert.deepEqual([s.status, s.first, s.points.map((p) => p.flag || '').join()], ['same', 502.9, ',spike,,']);
});

test('ช่วงที่ดู: เทียบกับราคาก่อนเข้าช่วง และไม่แสดงของที่ไม่ได้ซื้อในช่วง', () => {
  const rows = [row('2026-05-01', 90), row('2026-06-27', 100), row('2026-07-27', 120)];
  const s = summarizeItem(rows, '2026-07-01');
  assert.deepEqual([s.status, s.first, s.last, s.points.length], ['up', 100, 120, 2]);
  assert.equal(summarizeItem(rows, '2026-08-01'), null);
  assert.equal(costPriceBoard(rows, '2026-07-01')[0].spend, 600);
});

test('board รวมชื่อที่เว้นวรรคต่างกัน และไม่รวมค่าดำเนินการ', () => {
  const b = costPriceBoard([row('2026-07-01', 10, { item_name: 'ชา  แดง' }), row('2026-07-02', 10, { item_name: ' ชา แดง ' }), row('2026-07-02', 5000, { item_key: 'rent' })]);
  assert.deepEqual(b.map((x) => [x.name, x.points.length]), [['ชา แดง', 2]]);
});

test('ตัวเตือนตอนกรอก', () => {
  const last = { price: 535, date: '2026-11-24' };
  assert.equal(priceWarning({ paid: 535, last }), null);
  assert.equal(priceWarning({ paid: 545, last }), null);
  assert.equal(priceWarning({ paid: 500, last: null }), null);
  assert.equal(priceWarning({ paid: 0, last }), null);
  assert.equal(priceWarning({ paid: 500, last }).type, 'vat-missing');
  assert.equal(priceWarning({ paid: 572.45, last }).type, 'vat-extra');
  assert.equal(priceWarning({ paid: 5350, last }).type, 'unit');
  const swap = priceWarning({ paid: 588.5, last, others: [{ name: 'คั่วกลาง', price: 588.5 }] });
  assert.deepEqual([swap.type, Math.round(swap.change), swap.twin], ['up', 10, 'คั่วกลาง']);
});
