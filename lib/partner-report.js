// สรุปรายเดือนสำหรับหุ้นส่วน (/admin/fund/report) — ฟังก์ชันล้วน ครอบโดย tests/partner-report.test.mjs
import { gpNet } from './gp.js';
import { daysInMonth } from './dashboard.js';
import { totalPnl } from './partner-fund.js';

const satang = (n) => Math.round((Number(n) || 0) * 100);
const CHANNELS = [
  { key: 'kshop', label: 'K-Shop', col: 'kshop_amount' },
  { key: 'cash', label: 'เงินสด', col: 'cash_amount' },
  { key: 'lineman', label: 'LINE MAN', col: 'lineman_before_gp', gp: true },
  { key: 'grab', label: 'Grab', col: 'grab_before_gp', gp: true },
  { key: 'shopee', label: 'Shopee', col: 'shopee_before_gp', gp: true },
];

/** ยอดขายของเดือนแยกช่องทาง — ผลรวมสุทธิต้องเท่า net_revenue ที่เก็บไว้ ถ้าไม่เท่าจะคืนส่วนต่างใน diff */
export function channelSales(sales = []) {
  const rows = CHANNELS.map((c) => {
    const gross = sales.reduce((a, s) => a + satang(s[c.col]), 0);
    const net = c.gp ? sales.reduce((a, s) => a + satang(gpNet(c.key, s[c.col], s.date)), 0) : gross;
    return { key: c.key, label: c.label, gross: gross / 100, fee: (gross - net) / 100, net: net / 100 };
  }).filter((r) => r.gross > 0);
  const sum = (k) => rows.reduce((a, r) => a + satang(r[k]), 0);
  const stored = sales.reduce((a, s) => a + satang(s.net_revenue), 0);
  const count = (k) => sales.reduce((a, s) => a + Number(s[k] || 0), 0);
  const days = sales.length;
  return {
    rows, gross: sum('gross') / 100, fee: sum('fee') / 100, net: stored / 100, diff: (stored - sum('net')) / 100,
    days, cups: count('total_cups'), freeCups: count('free_cups'), pastry: count('pastry_pieces'),
    perDay: days ? stored / 100 / days : 0,
  };
}

/** กำไรขาดทุน: เดือนที่เลือก, เดือนก่อน (null ถ้าไม่มีข้อมูล), สะสมตั้งแต่ต้นปีถึงเดือนที่เลือก */
export function monthColumns(months, input) {
  const i = months.findIndex((m) => m.input === input);
  if (i < 0) return null;
  const [y, m] = input.split('-').map(Number);
  const before = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
  const ytd = months.filter((x) => x.input.slice(0, 4) === input.slice(0, 4) && x.input <= input);
  const withCost = (p) => ({ ...p, cost: (satang(p.income) - satang(p.profit)) / 100 });
  const prev = months.find((x) => x.input === before);
  return { cur: withCost(months[i]), prev: prev ? withCost(prev) : null, ytd: withCost({ ...totalPnl(ytd), count: ytd.length }) };
}

/**
 * เงินกองกลางของเดือน: ยกมา + กำไร + เติม − แบ่ง − คืนค่าเปิดร้าน = ควรมีสิ้นเดือน
 * คืน null เมื่อยังไม่เคยกรอกยอดเงินจริงถึงสิ้นเดือนนั้น เพราะยอดยกมายังเชื่อไม่ได้
 */
export function fundMonth(months, entries = [], input) {
  const end = `${input}-${String(daysInMonth(input)).padStart(2, '0')}`;
  const at = (e) => String(e.entry_date).slice(0, 10);
  const upto = entries.filter((e) => at(e) <= end);
  const balances = upto.filter((e) => e.kind === 'balance')
    .sort((a, b) => at(a).localeCompare(at(b)) || String(a.created_at || '').localeCompare(String(b.created_at || '')));
  if (!balances.length) return null;
  const sum = (list, kind) => list.filter((e) => e.kind === kind).reduce((a, e) => a + satang(e.amount), 0);
  const moves = (list) => sum(list, 'topup') - sum(list, 'payout') - sum(list, 'capital_return');
  const inMonth = upto.filter((e) => at(e).startsWith(input));
  const opening = satang(totalPnl(months.filter((m) => m.input < input)).profit) + moves(upto.filter((e) => !at(e).startsWith(input)));
  const profit = satang(totalPnl(months.filter((m) => m.input === input)).profit);
  const expected = opening + profit + moves(inMonth);
  const last = balances.at(-1);
  const balance = at(last).startsWith(input) ? { date: at(last), amount: Number(last.amount) } : null;
  return {
    end, opening: opening / 100, profit: profit / 100, topup: sum(inMonth, 'topup') / 100, payout: sum(inMonth, 'payout') / 100,
    returned: sum(inMonth, 'capital_return') / 100, expected: expected / 100, balance,
    // เทียบได้เฉพาะเมื่อนับเงินตรงวันสิ้นเดือน
    diff: balance?.date === end ? (satang(balance.amount) - expected) / 100 : null,
  };
}
