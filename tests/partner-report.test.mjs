import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { channelSales, monthColumns, fundMonth } from '../lib/partner-report.js';
import { computeNetRevenue } from '../lib/gp.js';

const day = (date, o = {}) => {
  const s = { date, kshop_amount: 4000.5, cash_amount: 1000, shopee_before_gp: 333.33, grab_before_gp: 0, lineman_before_gp: 289, total_cups: 100, free_cups: 2, pastry_pieces: 3, ...o };
  return { ...s, net_revenue: computeNetRevenue(s) };
};
const pnl = (input, income, profit) => ({ input, income, materials: income - profit, other: 0, running: 0, vat: 0, partnerPay: 0, profit });
const months = [pnl('2025-11', 100, 10), pnl('2025-12', 200, 50), pnl('2026-01', 300, -20), pnl('2026-02', 400, 100.1)];

test('ยอดตามช่องทางรวมแล้วเท่ายอดสุทธิที่บันทึก ทั้งอัตรา LINE MAN เก่าและใหม่', () => {
  for (const d of ['2025-06-30', '2025-07-01']) {
    const c = channelSales([day(d), day(d, { lineman_before_gp: 77.77 })]);
    assert.equal(c.diff, 0);
    assert.deepEqual(c.rows.map((r) => r.key), ['kshop', 'cash', 'lineman', 'shopee']); // ช่องทางที่ไม่มียอดไม่แสดง
    assert.equal(Math.round((c.gross - c.fee) * 100), Math.round(c.net * 100));
    assert.deepEqual([c.days, c.cups, c.freeCups, c.pastry], [2, 200, 4, 6]);
  }
  assert.ok(channelSales([day('2025-06-30')]).fee < channelSales([day('2025-07-01')]).fee);
  assert.equal(channelSales([{ ...day('2026-01-01'), net_revenue: 1 }]).diff < 0, true); // ยอดเก่าไม่ตรงต้องมองเห็น
  assert.equal(channelSales([]).perDay, 0);
});

test('คอลัมน์เดือนก่อนข้ามปีได้ และสะสมนับเฉพาะปีเดียวกันถึงเดือนที่เลือก', () => {
  const jan = monthColumns(months, '2026-01');
  assert.deepEqual([jan.prev.input, jan.ytd.count, jan.ytd.profit, jan.cur.cost], ['2025-12', 1, -20, 320]);
  const feb = monthColumns(months, '2026-02');
  assert.deepEqual([feb.ytd.income, feb.ytd.profit, feb.ytd.cost], [700, 80.1, 619.9]);
  assert.equal(monthColumns(months, '2025-11').prev, null);
  assert.equal(monthColumns([months[0], months[2]], '2026-01').prev, null); // เดือนก่อนไม่มีข้อมูล ห้ามเอาเดือนอื่นมาแทน
  assert.equal(monthColumns(months, '2026-09'), null);
});

test('เงินกองกลางยกมา + เข้า − ออก และเทียบเงินจริงเฉพาะวันสิ้นเดือน', () => {
  const e = (kind, entry_date, amount) => ({ kind, entry_date, amount });
  assert.equal(fundMonth(months, [e('payout', '2026-01-05', 5)], '2026-01'), null);
  const list = [e('payout', '2025-12-20', 15), e('payout', '2026-01-05', 5), e('topup', '2026-01-06', 30), e('capital_return', '2026-01-07', 1), e('balance', '2026-01-31', 40), e('payout', '2026-02-01', 9)];
  const jan = fundMonth(months, list, '2026-01');
  assert.deepEqual([jan.opening, jan.profit, jan.payout, jan.topup, jan.returned, jan.expected, jan.diff], [45, -20, 5, 30, 1, 49, -9]);
  const feb = fundMonth(months, list, '2026-02');
  assert.deepEqual([feb.opening, feb.expected, feb.balance, feb.diff], [49, 140.1, null, null]); // ยกมา = ควรมีของเดือนก่อน
  assert.equal(fundMonth(months, [e('balance', '2026-01-15', 40)], '2026-01').diff, null);
  assert.equal(fundMonth(months, list, '2025-12'), null);
});

test('หน้าสรุปล็อกเฉพาะ admin และไม่พิมพ์หมายเหตุของหุ้นส่วน', () => {
  const src = readFileSync(new URL('../app/admin/fund/report/page.js', import.meta.url), 'utf8');
  assert.match(src, /if \(!isAdmin\) redirect/);
  assert.doesNotMatch(src, /\bs\.note\b/);
});
