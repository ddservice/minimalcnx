import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseFundEntry, parseShare, splitByShare, monthPnl, byYear, suggestReserve, summarizeFund } from '../lib/partner-fund.js';

const OP = 'ค่าใช้จ่ายดำเนินการ', ST = 'ค่าแรงพนักงาน', TX = 'ภาษีและอื่นๆ';
const kpi = (month, o = {}) => ({ month, income: 200000, expenses_reg: 100000, materials: [{ total: 90000 }], opex_items: [
  { item_key: 'rent', category: OP, total_amount: 5000 }, { item_key: 'emp1', category: ST, total_amount: 20000 },
  { item_key: 'salary_dir', category: ST, total_amount: 36000 }, { item_key: 'vat', category: TX, total_amount: 14000 }], ...o });
const year = (y, n = 12, from = 1) => Array.from({ length: n }, (_, i) => monthPnl(kpi(`${String(i + from).padStart(2, '0')}/${y}`), {}, false));

test('แยกเงินหุ้นส่วนและ VAT ออกจากค่าใช้จ่ายร้าน กำไรรวมไม่เปลี่ยน', () => {
  const m = monthPnl(kpi('03/2026'), {}, false);
  assert.deepEqual([m.input, m.materials, m.other, m.running, m.vat, m.partnerPay, m.profit], ['2026-03', 90000, 10000, 25000, 14000, 36000, 25000]);
  assert.equal(monthPnl(kpi('02/2025', { opex_items: [{ item_key: 'salary_dir', category: ST, total_amount: 0 }] }), {}, true).partnerPay, 0);
  assert.equal(monthPnl(kpi('02/2026', { opex_items: [] }), {}, true).partnerPay, 36000); // ยังไม่บันทึก = ค่าตั้งต้น
});

test('เงินสำรอง = ค่าใช้จ่ายร้าน 2 เดือน + VAT 1 เดือน ปัดขึ้นหลักหมื่น', () => {
  assert.deepEqual(suggestReserve(year(2026)), { cost: 125000, vat: 14000, amount: 270000 });
  assert.equal(suggestReserve([]).amount, 0);
});

test('ไม่มียอดเงินจริง → บอกยอดที่ควรมี แต่ไม่แนะนำยอดแบ่ง', () => {
  const s = summarizeFund(year(2026), [{ kind: 'payout', entry_date: '2026-05-01', amount: 30000, profit_year: 2025 }]);
  assert.equal(s.expected, 270000);
  assert.equal(s.payout, null);
  assert.equal(s.asOf, '2026-12-31');
});

test('ยอดแบ่งไม่เกินเงินเหลือหลังสำรอง และไม่เกิน 60% ของกำไรปี', () => {
  const months = year(2026); // กำไร 300,000 → เพดาน 180,000
  const bal = (amount, date = '2026-12-31') => ({ kind: 'balance', entry_date: date, amount });
  assert.equal(summarizeFund(months, [bal(1000000)]).payout, 180000);
  assert.equal(summarizeFund(months, [bal(300000)]).payout, 30000);
  const low = summarizeFund(months, [bal(200000)]);
  assert.deepEqual([low.payout, low.short, low.diff], [0, 70000, -100000]);
  // จ่ายหลังวันที่นับเงิน → หักทั้งเงินเหลือและเพดาน
  const after = summarizeFund(months, [bal(1000000), { kind: 'payout', entry_date: '2027-01-05', amount: 90000, profit_year: 2026 }]);
  assert.deepEqual([after.available, after.expected, after.cap, after.payout], [910000, 300000, 90000, 90000]);
  assert.equal(summarizeFund(months, [bal(1000000), { kind: 'reserve', entry_date: '2026-01-01', amount: 950000 }]).payout, 50000);
  assert.equal(summarizeFund(months, [bal(500000, '2026-06-15')]).expected, 125000); // นับเฉพาะเดือนที่จบก่อนวันนั้น
});

test('ฐานปันผลใช้ปีที่จบแล้วเท่านั้น', () => {
  const s = summarizeFund([...year(2025, 11, 2), ...year(2026), ...year(2027, 3)], []);
  assert.equal(s.base.year, 2026);
  assert.deepEqual(byYear([...year(2025, 11, 2), ...year(2026)]).map((y) => [y.year, y.count, y.profit]), [[2025, 11, 275000], [2026, 12, 300000]]);
  assert.equal(summarizeFund(year(2027, 3), []).base, null);
});

test('ปฏิเสธค่าที่ผิดรูป', () => {
  const ok = { kind: 'payout', entry_date: '2027-01-01', amount: '30,000', profit_year: '2026', partner: ' ก ' };
  assert.deepEqual(parseFundEntry(ok, '2027-01-02').row, { kind: 'payout', entry_date: '2027-01-01', amount: 30000, profit_year: 2026, partner: null, note: null }); // แบ่งกำไรลงยอดรวม ไม่เก็บชื่อ
  assert.equal(parseFundEntry({ ...ok, kind: 'topup' }, '2027-01-02').row.partner, 'ก');
  for (const bad of [{ kind: 'x' }, { entry_date: '2027-02-30' }, { entry_date: '2027-01-03' }, { amount: '-1' }, { amount: '' }, { amount: '0' }, { amount: '1e9' }, { profit_year: '' }, { profit_year: 2028 }]) {
    assert.ok(parseFundEntry({ ...ok, ...bad }, '2027-01-02').error, JSON.stringify(bad));
  }
  assert.equal(parseFundEntry({ kind: 'balance', entry_date: '2027-01-01', amount: '0', profit_year: 2026, partner: 'ก' }, '2027-01-02').row.profit_year, null);
});

test('แบ่งตามเงินลงหุ้น ผลรวมเท่ายอดเดิมทุกบาท', () => {
  const s = [{ name: 'ก', capital: '300000.00' }, { name: 'ข', capital: 350000 }, { name: 'ค', capital: 350000 }];
  const got = splitByShare(s, 150000);
  assert.deepEqual(got.map((x) => x.amount), [45000, 52500, 52500]);
  assert.deepEqual(got.map((x) => x.percent), [30, 35, 35]);
  for (const total of [0, 1, 1000, 77777, 165000]) {
    for (const caps of [[1, 1, 1], [300000, 350000, 350000], [0.01, 999999.99], [7]]) {
      assert.equal(splitByShare(caps.map((capital) => ({ capital })), total).reduce((a, x) => a + x.amount, 0), total);
    }
  }
  assert.deepEqual(splitByShare([], 1000), []);
  assert.equal(splitByShare(s, null)[0].amount, 0);
  assert.deepEqual(parseShare({ name: ' ก ', capital: '300,000' }).row, { name: 'ก', capital: 300000, note: null });
  for (const bad of [{ name: ' ' }, { capital: '0' }, { capital: '-5' }, { capital: '' }]) assert.ok(parseShare({ name: 'ก', capital: '1', ...bad }).error);
});

test('หน้า, action, เมนู และ RLS ล็อกเฉพาะ admin', () => {
  const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  assert.match(read('app/admin/fund/page.js'), /if \(!isAdmin\) redirect/);
  assert.match(read('app/admin/fund/actions.js'), /if \(!a\.isAdmin\)/);
  const sql = read('sql/add_partner_fund.sql');
  assert.equal(sql.match(/p\.role = 'admin' and p\.is_active/g).length, 4); // using + with check ของสองตาราง
  assert.doesNotMatch(sql, /'co-admin'/);
  const before = read('components/sidebar.js').split("href: '/admin/fund'")[0];
  assert.ok(before.lastIndexOf('? [') > before.lastIndexOf('docTab =') && /const tabs = isAdmin/.test(before));
});
