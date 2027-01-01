// กฎเตือนข้อมูล — ฟังก์ชันล้วน ใช้ร่วมทุกหน้าและ Server Action (ครอบโดย tests/data-quality.test.mjs)
import { OPEX_OPERATING, OPEX_STAFF } from './opex.js';
import { IS_ORIGINAL_SHOP } from './brand.js';
import { computeSalesReconciliation } from './gp.js';
import { cutoffDay, missingSalesDays, daysInMonth } from './dashboard.js';

export const MATERIAL_CATEGORY = 'ต้นทุนวัตถุดิบ';
const MATERIAL_STALE_DAYS = 10; // ร้านซื้อวัตถุดิบเดือนละ 8–16 วัน เงียบเกินนี้ = น่าจะยังไม่ได้ลง
const MATERIAL_REMIND_DAYS = 7; // เตือนให้ลงรายจ่ายสัปดาห์ละครั้ง
const LOOKBACK_DAYS = 14;
// เวลาที่ถือว่าร้านปิดแล้ว (นาฬิกาไทย) — ร้านเดิมปิดรอบ POS 16:00 เผื่อเวลากรอก 1 ชม.
const REMIND_HOUR = IS_ORIGINAL_SHOP ? 17 : 22;

const day = (iso) => Number(String(iso).slice(8, 10));
export const shortDate = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

// เดือนที่จบแล้วต้องมีวัตถุดิบ ค่าแรง และค่าดำเนินการที่บันทึกจริง (ค่าตั้งต้นที่ระบบเติมให้ไม่นับ)
// เดือนปัจจุบันตรวจเฉพาะวัตถุดิบ เพราะค่าแรง/ค่าไฟลงตอนสิ้นเดือน
// materialDates = null เมื่อไม่รู้วันที่ (RPC ของ /analytics) → ข้ามการตรวจว่าค้างกี่วัน
export function profitGaps({ monthInput, todayISO, hasSales, hasMaterials, materialDates = null, opexRows = [], missingDays = 0 }) {
  if (!hasSales) return [];
  const isCurrent = monthInput === todayISO.slice(0, 7);
  const gaps = [];
  if (missingDays > 0) gaps.push({ key: 'sales', text: `ยอดขายขาด ${missingDays} วัน` });

  if (!hasMaterials) {
    if (!isCurrent || day(todayISO) > MATERIAL_STALE_DAYS) gaps.push({ key: 'materials', text: 'ยังไม่ได้ลงค่าวัตถุดิบ' });
  } else if (materialDates?.length) {
    const last = materialDates.map((d) => String(d).slice(0, 10)).sort().at(-1);
    const end = isCurrent ? day(todayISO) : daysInMonth(monthInput);
    if (end - day(last) > MATERIAL_STALE_DAYS) gaps.push({ key: 'materials', text: `ค่าวัตถุดิบลงถึงวันที่ ${shortDate(last)}` });
  }

  if (!isCurrent) {
    const saved = (category) => opexRows.some((r) => r.item_key && r.category === category);
    if (!saved(OPEX_STAFF.category)) gaps.push({ key: 'staff', text: 'ยังไม่ได้บันทึกค่าแรง' });
    if (!saved(OPEX_OPERATING.category)) gaps.push({ key: 'operating', text: 'ยังไม่ได้บันทึกค่าดำเนินการ' });
  }
  return gaps;
}

// lastDate = วันที่ซื้อวัตถุดิบล่าสุดที่ลงไว้ → { days, last } เมื่อเงียบเกิน 7 วัน (null = ยังไม่ต้องเตือน หรือร้านยังไม่เคยลง)
export function materialsOverdue(lastDate, todayISO) {
  if (!lastDate) return null;
  const last = String(lastDate).slice(0, 10);
  const days = Math.round((Date.parse(`${todayISO}T00:00:00Z`) - Date.parse(`${last}T00:00:00Z`)) / 86400000);
  return days > MATERIAL_REMIND_DAYS ? { days, last } : null;
}

// วันที่ซื้อวัตถุดิบล่าสุด ไม่นับรายการที่ลงวันที่ล่วงหน้า
export async function lastMaterialDate(supabase, todayISO) {
  const { data } = await supabase.from('expenses').select('date')
    .eq('category', MATERIAL_CATEGORY).is('item_key', null).lte('date', todayISO)
    .order('date', { ascending: false }).limit(1);
  return data?.[0]?.date || null;
}

// สำหรับหน้าที่มีผล get_monthly_summary เต็ม (ภาพรวม / สรุป / PDF / Excel)
export function monthGaps(monthInput, todayISO, sales = [], expenses = []) {
  const dates = sales.map((s) => String(s.date).slice(0, 10));
  const materials = expenses.filter((e) => !e.item_key && e.category === MATERIAL_CATEGORY);
  return profitGaps({
    monthInput,
    todayISO,
    hasSales: dates.length > 0,
    hasMaterials: materials.length > 0,
    materialDates: materials.map((e) => e.date).filter(Boolean),
    opexRows: expenses,
    missingDays: missingSalesDays(monthInput, dates, cutoffDay(monthInput, todayISO, dates)).length,
  });
}

// วันที่ลืมกรอกใน 14 วันล่าสุด ไม่รวมวันนี้ ข้ามเดือนได้ และไม่นับก่อนวันแรกที่มีข้อมูล
// ต้องให้ผลตรงกับ sql/add_missing_sales_days.sql
export function recentMissingDays(todayISO, salesDates) {
  const dates = (salesDates || []).map((d) => String(d).slice(0, 10)).sort();
  if (!dates.length) return [];
  const have = new Set(dates);
  const out = [];
  const today = Date.parse(`${todayISO}T00:00:00Z`);
  for (let i = LOOKBACK_DAYS; i >= 1; i -= 1) {
    const iso = new Date(today - i * 86400000).toISOString().slice(0, 10);
    if (iso > dates[0] && !have.has(iso)) out.push(iso);
  }
  return out;
}

export function needsTodayReminder(hasToday, now = new Date()) {
  return !hasToday && new Date(now.getTime() + 7 * 3600000).getUTCHours() >= REMIND_HOUR;
}

// ยอดที่น่าจะกรอกผิดช่อง — เตือนให้ยืนยัน ไม่ได้ห้าม เพราะวันที่ผิดปกติจริงก็มีได้
// ช่วงบาทต่อแก้วมาจากร้านเดิม (ปกติ 48–65) ร้านอื่นตรวจเฉพาะยอดที่ซ้ำกับช่องเงิน
export function salesWarnings(v, priceRange = IS_ORIGINAL_SHOP) {
  const n = (k) => Number(v[k]) || 0;
  const fmt = (x) => x.toLocaleString('th-TH', { maximumFractionDigits: 2 });
  const cups = n('total_cups');
  const { gross } = computeSalesReconciliation(v);
  const out = [];

  const money = [
    ['K-Shop + เงินสด', n('kshop_amount') + n('cash_amount')],
    ['K-Shop', n('kshop_amount')],
    ['เงินสด', n('cash_amount')],
    ['ยอดรวมทุกช่องทาง', gross],
  ];
  const same = cups >= 200 ? money.find(([, amount]) => amount === cups) : null;
  if (same) out.push(`จำนวนแก้ว ${fmt(cups)} เท่ากับยอด ${same[0]} พอดี อาจกรอกเงินในช่องแก้ว`);
  else if (gross > 0 && cups === 0) out.push('มียอดขายแต่จำนวนแก้วเป็น 0');
  else if (priceRange && cups >= 20 && gross === 0) out.push(`มี ${fmt(cups)} แก้ว แต่ยอดขายเป็น 0`);
  else if (priceRange && gross >= 500 && (gross / cups < 25 || gross / cups > 150)) {
    out.push(`เฉลี่ย ${fmt(Math.round(gross / cups))} บาทต่อแก้ว ปกติอยู่ราว 50–65 บาท ตรวจจำนวนแก้วและยอดเงิน`);
  }
  if (n('free_cups') > cups) out.push('แก้วฟรีมากกว่าจำนวนแก้วรวม');
  if (n('pastry_revenue') > gross) out.push('รายได้ขนมมากกว่ายอดขายรวม');
  if (n('pastry_pieces') > 0 && n('pastry_revenue') > 0 && n('pastry_pieces') > n('pastry_revenue')) {
    out.push('จำนวนขนมมากกว่ารายได้ขนม อาจสลับช่องกัน');
  }
  return out;
}
