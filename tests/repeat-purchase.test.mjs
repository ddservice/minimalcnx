import test from 'node:test';
import assert from 'node:assert/strict';
import { lastPurchases, addPurchase } from '../lib/repeat-purchase.js';
import { materialsOverdue } from '../lib/data-quality.js';

const MAT = 'ต้นทุนวัตถุดิบ';
const row = (date, subcategory, item_name, unit_price, quantity, x = {}) => ({
  category: MAT, date, subcategory, item_name, unit_price, quantity, unit: 'กก.',
  total_amount: Math.round(unit_price * quantity * (x.vat ? 1.07 : 1) * 100) / 100,
  payment_method: 'เงินสด', logged_at: `${date}T08:00:0${x.n || 0}`, ...x,
});
const rows = [
  row('2026-12-20', 'Makro', 'ส้ม', 80, 3),
  row('2026-11-24', 'Minimal', 'คั่วกลาง', 550, 5, { vat: true, n: 2 }),
  row('2026-11-24', 'Minimal', 'คั่วเข้ม', 500, 5, { vat: true, n: 1 }),
  row('2026-10-31', 'Minimal', 'คั่วเข้ม', 500, 10, { vat: true }),
  row('2026-11-11', 'Makro', 'ส้ม', 69, 1.2),
  row('2026-11-30', 'Queen', 'ปัง', 40, 4, { category: 'ต้นทุนขนมหน้าร้าน' }),
  row('2026-11-30', 'Queen', 'บิลขนม', 900, 1, { bakery_invoice_id: 'b1' }),
  row('2026-11-30', 'เจ้าของตึก', 'ค่าเช่า', 5000, 1, { item_key: 'rent' }),
];

test('ซื้อเหมือนครั้งก่อน: เอาวันซื้อล่าสุดก่อนวันที่กำลังกรอก แยกผู้ขาย', () => {
  const r = lastPurchases(rows, MAT, '2026-12-05');
  assert.deepEqual(r.map((x) => [x.supplier, x.date, x.rows.map((i) => i.item_name)]),
    [['Minimal', '2026-11-24', ['คั่วเข้ม', 'คั่วกลาง']], ['Makro', '2026-11-11', ['ส้ม']]]);
  assert.equal(lastPurchases(rows, MAT, '2026-12-21')[0].rows[0].unit_price, '80');
  assert.equal(lastPurchases(rows, MAT, '2026-12-20').find((x) => x.supplier === 'Makro').date, '2026-11-11');
});

test('ซื้อเหมือนครั้งก่อน: คงจำนวน ราคาก่อน VAT การติ๊ก VAT และวิธีจ่าย', () => {
  const [minimal, makro] = lastPurchases(rows, MAT, '2026-12-05');
  assert.deepEqual(minimal.rows[0], { item_name: 'คั่วเข้ม', supplier: 'Minimal', quantity: '5', unit: 'กก.', unit_price: '500', vat: true, payment_method: 'เงินสด', copied: true });
  assert.equal(makro.rows[0].vat, false);
  assert.equal(makro.rows[0].quantity, '1.2');
});

test('ซื้อเหมือนครั้งก่อน: ทิ้งแถวว่าง เก็บแถวที่พิมพ์ไว้ กดซ้ำไม่เพิ่มซ้ำ', () => {
  const [minimal] = lastPurchases(rows, MAT, '2026-12-05');
  const empty = { item_name: '', supplier: '', unit_price: '' };
  const once = addPurchase([empty], minimal);
  assert.equal(once.length, 2);
  assert.equal(addPurchase(once, minimal).length, 2);
  const typed = { item_name: 'คั่วเข้ม', supplier: 'Minimal', unit_price: '520' };
  const mixed = addPurchase([typed, empty], minimal);
  assert.deepEqual(mixed.map((r) => [r.item_name, r.unit_price]), [['คั่วเข้ม', '520'], ['คั่วกลาง', '550']]);
});

test('เตือนรายจ่ายค้าง: เกิน 7 วันจึงเตือน ข้ามเดือนและปีได้', () => {
  assert.equal(materialsOverdue('2026-12-25', '2027-01-01'), null);
  assert.deepEqual(materialsOverdue('2026-12-24', '2027-01-01'), { days: 8, last: '2026-12-24' });
  assert.equal(materialsOverdue('2026-11-24', '2027-01-01').days, 38);
  assert.equal(materialsOverdue(null, '2027-01-01'), null);
});
