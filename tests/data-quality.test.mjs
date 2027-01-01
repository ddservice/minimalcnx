// กฎเตือนข้อมูล: กำไรไม่ครบ / กรอกผิดช่อง / วันที่ลืมกรอก
import test from 'node:test';
import assert from 'node:assert/strict';
import { profitGaps, monthGaps, recentMissingDays, needsTodayReminder, salesWarnings, profitView, overdueCosts } from '../lib/data-quality.js';

const keys = (g) => g.map((x) => x.key);
const staff = { item_key: 'emp1', category: 'ค่าแรงพนักงาน' };
const rent = { item_key: 'rent', category: 'ค่าใช้จ่ายดำเนินการ' };
const base = { monthInput: '2026-10', todayISO: '2026-12-26', hasSales: true, hasMaterials: true, opexRows: [staff, rent] };

test('profitGaps: เดือนที่จบแล้วและลงครบไม่เตือน', () => {
  assert.deepEqual(profitGaps(base), []);
});

test('profitGaps: ไม่มีวัตถุดิบ / ค่าแรง / ค่าดำเนินการ แม้ระบบเติมค่าตั้งต้นให้', () => {
  assert.deepEqual(keys(profitGaps({ ...base, hasMaterials: false })), ['materials']);
  assert.deepEqual(keys(profitGaps({ ...base, opexRows: [] })), ['staff', 'operating']);
  assert.deepEqual(keys(profitGaps({ ...base, opexRows: [rent] })), ['staff']);
});

test('profitGaps: เดือนปัจจุบันไม่ทวงค่าแรง และให้เวลาลงวัตถุดิบ 10 วัน', () => {
  const now = { ...base, monthInput: '2026-12', hasMaterials: false, opexRows: [] };
  assert.deepEqual(keys(profitGaps({ ...now, todayISO: '2026-12-10' })), []);
  assert.deepEqual(keys(profitGaps({ ...now, todayISO: '2026-12-11' })), ['materials']);
});

test('profitGaps: วัตถุดิบลงค้างเกิน 10 วันถือว่ายังไม่ครบ', () => {
  const now = { ...base, monthInput: '2026-12' };
  assert.deepEqual(keys(profitGaps({ ...now, materialDates: ['2026-12-01', '2026-12-16'] })), []);
  assert.match(profitGaps({ ...now, materialDates: ['2026-12-15', '2026-12-02'] })[0].text, /15\/12/);
});

test('profitGaps: เดือนที่ไม่มียอดขายเลยคือยังไม่ได้ใช้ ไม่ใช่ข้อมูลขาด', () => {
  assert.deepEqual(profitGaps({ ...base, hasSales: false, hasMaterials: false, opexRows: [] }), []);
});

test('monthGaps: นับวันยอดขายที่ขาดจากแถวจริง', () => {
  const sales = Array.from({ length: 30 }, (_, i) => ({ date: `2026-08-${String(i + 2).padStart(2, '0')}` }));
  const expenses = [staff, rent, { category: 'ต้นทุนวัตถุดิบ', date: '2026-08-31' }];
  assert.deepEqual(monthGaps('2026-08', '2026-12-26', sales, expenses), [{ key: 'sales', text: 'ยอดขายขาด 1 วัน' }]);
});

test('monthGaps: ขายขนมแต่ไม่มีต้นทุนขนม (เคสจริง ธ.ค. 2569)', () => {
  const sales = Array.from({ length: 31 }, (_, i) => ({ date: `2026-12-${String(i + 1).padStart(2, '0')}`, pastry_revenue: i === 3 ? '150' : 0 }));
  const expenses = [staff, rent, { category: 'ต้นทุนวัตถุดิบ', date: '2026-12-30' }];
  const bakery = { category: 'ต้นทุนขนมหน้าร้าน', date: '2026-12-02' };
  assert.deepEqual(keys(monthGaps('2026-12', '2027-01-01', sales, expenses)), ['bakery']);
  assert.deepEqual(monthGaps('2026-12', '2027-01-01', sales, [...expenses, bakery]), []);
  assert.deepEqual(monthGaps('2026-12', '2027-01-01', sales.map((s) => ({ ...s, pastry_revenue: 0 })), expenses), []);
  assert.deepEqual(profitGaps({ ...base, monthInput: '2026-12', todayISO: '2026-12-10', bakeryMissing: true }), []);
});

test('profitView: ต้นเดือนไม่ขึ้นขาดทุน แต่เดือนที่จบแล้วขาดทุนต้องเป็นสีแดง', () => {
  const v = (x) => profitView({ profit: -71269.93, hasSales: true, monthInput: '2027-01', todayISO: '2027-01-05', ...x });
  assert.equal(v({ hasSales: false }).state, 'none');
  assert.deepEqual([v().state, v().tone], ['early', 'warn']);
  assert.deepEqual([v({ profit: 10 }).label, v({ profit: 10 }).tone], ['กำไรสุทธิ', 'good']);
  assert.deepEqual([v({ monthInput: '2026-12' }).label, v({ monthInput: '2026-12' }).tone], ['ขาดทุนสุทธิ', 'bad']);
  assert.equal(v({ monthInput: '2026-12', gaps: [{ key: 'bakery' }] }).state, 'partial');
  assert.equal(v({ monthInput: '2026-12', hasSales: false }).state, 'final');
});

test('overdueCosts: ขนมเตือนเฉพาะเมื่อยังขายขนมหลังวันที่ลงต้นทุนล่าสุด', async () => {
  const db = (sold) => ({ from: (table) => {
    let category;
    const q = { then: (ok) => ok({ data: table === 'sales_daily' ? sold : [{ date: category === 'ต้นทุนวัตถุดิบ' ? '2026-12-30' : '2026-11-29' }] }) };
    for (const m of ['select', 'is', 'lte', 'gt', 'order', 'limit']) q[m] = () => q;
    q.eq = (_, value) => { category = value; return q; };
    return q;
  } });
  assert.deepEqual(await overdueCosts(db([{ date: '2026-12-31' }]), '2027-01-01'), { materials: null, bakery: { days: 33, last: '2026-11-29' } });
  assert.equal((await overdueCosts(db([]), '2027-01-01')).bakery, null);
});

test('recentMissingDays: ข้ามเดือน ไม่นับวันนี้ ไม่นับก่อนวันแรกที่มีข้อมูล', () => {
  assert.deepEqual(recentMissingDays('2027-01-02', ['2026-12-29', '2026-12-31']), ['2026-12-30', '2027-01-01']);
  assert.deepEqual(recentMissingDays('2026-12-26', []), []);
  assert.equal(recentMissingDays('2026-12-26', ['2026-01-01']).length, 14);
});

test('needsTodayReminder: เตือนหลัง 17:00 เวลาไทย เฉพาะเมื่อยังไม่กรอก', () => {
  assert.equal(needsTodayReminder(false, new Date('2026-12-26T09:59:00Z')), false);
  assert.equal(needsTodayReminder(false, new Date('2026-12-26T10:00:00Z')), true);
  assert.equal(needsTodayReminder(true, new Date('2026-12-26T12:00:00Z')), false);
});

const dec23 = { total_cups: 87, kshop_amount: 3268, cash_amount: 1079, shopee_before_gp: 1009, grab_before_gp: 1077,
  lineman_before_gp: 70, pastry_pieces: 3, pastry_revenue: 150, free_cups: 5 };

test('salesWarnings: ยอดปกติไม่เตือน', () => {
  assert.deepEqual(salesWarnings(dec23), []);
  assert.deepEqual(salesWarnings({}), []);
});

test('salesWarnings: เคสจริง 23 ธ.ค. 2569 กรอก K-Shop + เงินสด ลงช่องแก้ว', () => {
  const w = salesWarnings({ ...dec23, total_cups: 4347 });
  assert.equal(w.length, 1);
  assert.match(w[0], /K-Shop \+ เงินสด/);
  assert.equal(salesWarnings({ ...dec23, total_cups: '4347' }, false).length, 1); // ร้านอื่นก็ต้องจับได้
});

test('salesWarnings: บาทต่อแก้วผิดปกติ ตรวจเฉพาะร้านเดิม', () => {
  assert.equal(salesWarnings({ ...dec23, total_cups: 870 }).length, 1);
  assert.equal(salesWarnings({ ...dec23, total_cups: 8 }).length, 1);
  assert.deepEqual(salesWarnings({ ...dec23, total_cups: 870 }, false), []);
});

test('salesWarnings: แก้วเป็น 0, แก้วฟรีเกิน, ขนมสลับช่อง', () => {
  assert.match(salesWarnings({ ...dec23, total_cups: 0, free_cups: 0 })[0], /เป็น 0/);
  assert.match(salesWarnings({ ...dec23, free_cups: 88 })[0], /แก้วฟรี/);
  assert.match(salesWarnings({ ...dec23, pastry_pieces: 150, pastry_revenue: 3 })[0], /สลับ/);
});
