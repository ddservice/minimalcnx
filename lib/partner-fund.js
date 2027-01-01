// กำไรและเงินกองกลาง (/admin/fund) — ฟังก์ชันล้วน ใช้ทั้ง client และ server
// สิทธิ์จริงอยู่ที่ RLS: sql/add_partner_fund.sql (admin เท่านั้น)
import { validBusinessDate, bangkokToday } from './sales-policy.js';
import { computeEffectiveOpex, OPEX_STAFF, OPEX_TAX } from './opex.js';
import { daysInMonth } from './dashboard.js';

export const PAYOUT_RATE = 0.6;      // แบ่งไม่เกิน 60% ของกำไรปีนั้น
export const RESERVE_MONTHS = 2;     // สำรองค่าใช้จ่ายร้านกี่เดือน

export const FUND_KINDS = [
  { value: 'balance', label: 'ยอดเงินจริง' },
  { value: 'payout', label: 'แบ่งกำไร' },
  { value: 'capital_return', label: 'คืนค่าเปิดร้าน' },
  { value: 'topup', label: 'หุ้นส่วนเติมเงิน' },
  { value: 'reserve', label: 'เป้าเงินสำรอง' },
];
export const kindLabel = (k) => FUND_KINDS.find((x) => x.value === k)?.label || k;
const isMove = (k) => ['payout', 'capital_return', 'topup'].includes(k);
// แบ่งกำไรลงยอดรวมทุกคนในรายการเดียว จึงไม่มีชื่อรายคน
export const hasPartner = (k) => ['capital_return', 'topup'].includes(k);

const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const sumBy = (rows, f) => rows.reduce((a, r) => a + Math.round(f(r) * 100), 0) / 100;

function parseAmount(v) {
  const s = String(v ?? '').replace(/,/g, '').trim();
  const n = /^\d+(\.\d*)?$|^\.\d+$/.test(s) ? r2(Number(s)) : NaN;
  return Number.isFinite(n) && n <= 9_999_999_999 ? n : null;
}
const text = (v, max) => String(v ?? '').trim().slice(0, max) || null;

/** หุ้นส่วนหนึ่งคนจากฟอร์ม → { row } หรือ { error } */
export function parseShare(input) {
  const name = text(input?.name, 100);
  if (!name) return { error: 'กรุณากรอกชื่อหุ้นส่วน' };
  const capital = parseAmount(input?.capital);
  if (!capital) return { error: 'เงินลงหุ้นต้องมากกว่า 0' };
  return { row: { name, capital, note: text(input?.note, 500) } };
}

/** แบ่งยอดตามเงินลงหุ้นเป็นบาทเต็ม เศษให้คนที่เศษมากสุดก่อน ผลรวมจึงเท่ายอดเดิมเสมอ */
export function splitByShare(shares, total) {
  const caps = shares.map((s) => Math.round(Number(s.capital) * 100));
  const sum = caps.reduce((a, c) => a + c, 0);
  if (!sum) return [];
  const pool = Math.max(0, Math.floor(total || 0));
  const exact = caps.map((c) => (pool * c) / sum);
  const out = exact.map(Math.floor);
  const order = exact.map((x, i) => i).sort((a, b) => (exact[b] - out[b]) - (exact[a] - out[a]) || a - b);
  const left = pool - out.reduce((a, x) => a + x, 0);
  for (let i = 0; i < left; i += 1) out[order[i]] += 1;
  return shares.map((s, i) => ({ ...s, capital: Number(s.capital), percent: (caps[i] / sum) * 100, amount: out[i] }));
}

/** ตรวจและจัดข้อมูลจากฟอร์ม → { row } หรือ { error } */
export function parseFundEntry(input, today = bangkokToday()) {
  const kind = String(input?.kind || '');
  if (!FUND_KINDS.some((k) => k.value === kind)) return { error: 'ประเภทไม่ถูกต้อง' };
  const entry_date = String(input?.entry_date || '');
  if (!validBusinessDate(entry_date)) return { error: 'กรุณาเลือกวันที่' };
  if (entry_date > today) return { error: 'วันที่ต้องไม่เกินวันนี้' };
  const amount = parseAmount(input?.amount);
  if (amount == null) return { error: 'กรุณากรอกจำนวนเงินให้ถูกต้อง' };
  if (amount === 0 && isMove(kind)) return { error: 'จำนวนเงินต้องมากกว่า 0' };
  let profit_year = null;
  if (kind === 'payout') {
    profit_year = Number(input?.profit_year);
    if (!Number.isInteger(profit_year) || profit_year < 2020 || profit_year > Number(today.slice(0, 4))) return { error: 'กรุณาเลือกปีของกำไรที่แบ่ง' };
  }
  return { row: { kind, entry_date, amount, profit_year, partner: hasPartner(kind) ? text(input?.partner, 100) : null, note: text(input?.note, 500) } };
}

/** แถวจาก RPC get_months_kpis → กำไรขาดทุนของเดือน (สูตรรายจ่ายเดียวกับหน้าภาพรวม/วิเคราะห์) */
export function monthPnl(row, opexDefaults = {}, builtin) {
  const items = row?.opex_items || [];
  const without = (key, category) => computeEffectiveOpex(
    [...items.filter((i) => i.item_key !== key), { item_key: key, category, total_amount: 0 }], opexDefaults, builtin);
  const opex = computeEffectiveOpex(items, opexDefaults, builtin);
  const partnerPay = r2(opex - without('salary_dir', OPEX_STAFF.category));
  const vat = r2(opex - without('vat', OPEX_TAX.category));
  const income = Number(row?.income || 0);
  const reg = Number(row?.expenses_reg || 0);
  const materials = sumBy(row?.materials || [], (m) => Number(m.total || 0));
  const [mm, yyyy] = String(row?.month || '').split('/');
  return {
    input: `${yyyy}-${mm}`, label: row?.month, income, materials,
    other: r2(reg - materials), running: r2(opex - partnerPay - vat), vat, partnerPay,
    profit: r2(income - reg - opex), hasData: income > 0,
  };
}

const KEYS = ['income', 'materials', 'other', 'running', 'vat', 'partnerPay', 'profit'];
export function totalPnl(months) {
  return Object.fromEntries(KEYS.map((k) => [k, sumBy(months, (m) => m[k])]));
}
export function byYear(months) {
  const years = [...new Set(months.map((m) => m.input.slice(0, 4)))].sort();
  return years.map((year) => {
    const list = months.filter((m) => m.input.startsWith(year));
    return { year: Number(year), count: list.length, ...totalPnl(list) };
  });
}

/** เงินสำรองที่แนะนำ: ค่าใช้จ่ายร้าน 2 เดือน (ไม่รวม VAT และเงินหุ้นส่วน) + VAT 1 เดือน เฉลี่ย 12 เดือนล่าสุด ปัดขึ้นหลักหมื่น */
export function suggestReserve(months) {
  const last = months.slice(-12);
  if (!last.length) return { cost: 0, vat: 0, amount: 0 };
  const t = totalPnl(last);
  const cost = r2((t.materials + t.other + t.running) / last.length);
  const vat = r2(t.vat / last.length);
  return { cost, vat, amount: Math.ceil((cost * RESERVE_MONTHS + vat) / 10000) * 10000 };
}

/**
 * months = เดือนที่จบแล้ว เรียงเก่า→ใหม่, entries = แถว partner_fund_entries
 * ไม่มียอดเงินจริง → บอกได้แค่ยอดที่ควรมี และไม่แนะนำยอดแบ่ง
 */
export function summarizeFund(months, entries = []) {
  const at = (e) => String(e.entry_date).slice(0, 10);
  const sorted = [...entries].sort((a, b) => at(a).localeCompare(at(b)) || String(a.created_at || '').localeCompare(String(b.created_at || '')));
  const last = (kind) => sorted.filter((e) => e.kind === kind).at(-1) || null;
  const sumKind = (list, kind) => sumBy(list.filter((e) => e.kind === kind), (e) => Number(e.amount || 0));
  const net = (list) => r2(sumKind(list, 'topup') - sumKind(list, 'payout') - sumKind(list, 'capital_return'));

  const end = (m) => `${m.input}-${String(daysInMonth(m.input)).padStart(2, '0')}`;
  const balance = last('balance');
  const lastEnd = months.length ? end(months.at(-1)) : null;
  // มียอดจริง = เทียบ ณ วันนั้น, ไม่มี = ณ สิ้นเดือนล่าสุดที่จบแล้ว รวมเงินเข้าออกทุกแถว
  const asOf = balance ? at(balance) : lastEnd;
  const counted = balance ? months.filter((m) => end(m) <= asOf) : months;
  const moves = balance ? sorted.filter((e) => at(e) <= asOf) : sorted;
  const profit = totalPnl(counted).profit;
  const expected = r2(profit + net(moves));
  const actual = balance ? Number(balance.amount) : null;
  // ยอดจริงเก่ากว่าเงินเข้าออกล่าสุด → ปรับด้วยรายการหลังวันนั้น
  const available = balance ? r2(actual + net(sorted.filter((e) => at(e) > asOf))) : null;

  const auto = suggestReserve(months);
  const custom = last('reserve');
  const reserve = custom ? Number(custom.amount) : auto.amount;

  // ปีล่าสุดที่จบครบถึงเดือนธันวาคม
  const years = byYear(months);
  const base = years.filter((y) => months.some((m) => m.input === `${y.year}-12`)).at(-1) || null;
  const paid = base ? sumBy(sorted.filter((e) => e.kind === 'payout' && Number(e.profit_year) === base.year), (e) => Number(e.amount)) : 0;
  const cap = base ? r2(Math.max(0, base.profit * PAYOUT_RATE - paid)) : 0;
  const spare = available == null ? null : r2(Math.max(0, available - reserve));
  const payout = spare == null ? null : Math.floor(Math.min(spare, cap) / 1000) * 1000;

  return {
    asOf, lastEnd, balance, profit, expected, actual, available, diff: actual == null ? null : r2(actual - expected),
    monthEnd: counted.length ? end(counted.at(-1)) === asOf : false,
    paidOut: sumKind(moves, 'payout'), returned: sumKind(moves, 'capital_return'), topups: sumKind(moves, 'topup'),
    auto, custom, reserve, years, base, paid, cap, spare, payout,
    short: available == null ? null : r2(Math.max(0, reserve - available)),
  };
}
