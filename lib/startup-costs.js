// ต้นทุนเปิดร้าน (/admin/costs) — ฟังก์ชันล้วน ใช้ทั้ง client และ server
// สิทธิ์จริงอยู่ที่ RLS: sql/add_startup_costs.sql (admin เท่านั้น)
import { validBusinessDate } from './sales-policy.js';

export const COST_GROUPS = [
  { value: 'setup', label: 'ก่อสร้าง ตกแต่ง อุปกรณ์' },
  { value: 'supplies', label: 'ของใช้ในร้าน' },
];

const MAX = 9_999_999_999;
const text = (v, max) => String(v ?? '').trim().slice(0, max) || null;

// '' = ไม่ระบุ (null), ตัวเลขผิดรูป = undefined
function num(v, decimals) {
  const s = String(v ?? '').replace(/,/g, '').trim();
  if (!s) return null;
  if (!/^\d+(\.\d*)?$|^\.\d+$/.test(s)) return undefined;
  const n = Number(s);
  if (!Number.isFinite(n) || n > MAX) return undefined;
  const k = 10 ** decimals;
  return Math.round((n + Number.EPSILON) * k) / k;
}

/** ตรวจและจัดข้อมูลจากฟอร์ม → { row } หรือ { error } */
export function parseStartupCost(input) {
  const grp = String(input?.grp || '');
  if (!COST_GROUPS.some((g) => g.value === grp)) return { error: 'กลุ่มไม่ถูกต้อง' };
  const item_name = text(input?.item_name, 200);
  if (!item_name) return { error: 'กรุณาระบุชื่อรายการ' };
  const quantity = num(input?.quantity, 3);
  const unit_price = num(input?.unit_price, 2);
  const total = num(input?.total_amount, 2);
  if (quantity === undefined || unit_price === undefined || total === undefined) return { error: 'ตัวเลขไม่ถูกต้อง' };
  const purchased_on = input?.purchased_on || null;
  if (purchased_on && !validBusinessDate(purchased_on)) return { error: 'วันที่ซื้อไม่ถูกต้อง' };
  const link = text(input?.link, 500);
  if (link && !/^https:\/\//.test(link)) return { error: 'ลิงก์ต้องขึ้นต้นด้วย https://' };
  // ยอดรวมไม่บังคับ = จำนวน × ราคา เพราะบิลจริงมีค่าส่ง/ส่วนลด; เว้นว่างไว้จึงค่อยคูณให้
  const total_amount = total ?? (quantity != null && unit_price != null ? Math.round(quantity * unit_price * 100) / 100 : 0);
  if (total_amount > MAX) return { error: 'ตัวเลขไม่ถูกต้อง' };
  return {
    row: {
      grp, item_name, quantity, unit_price, total_amount, purchased_on, link,
      detail: text(input?.detail, 200), vendor: text(input?.vendor, 100), paid_by: text(input?.paid_by, 100),
      settled: input?.settled === true, note: text(input?.note, 1000),
    },
  };
}

/** ยอดรวมทั้งหมด แยกกลุ่ม และจำนวนรายการที่ยังไม่มียอด (คิดเป็นสตางค์ กันเศษทศนิยม) */
export function summarizeStartupCosts(rows = []) {
  const cents = { setup: 0, supplies: 0 };
  const count = { setup: 0, supplies: 0 };
  let blank = 0;
  for (const r of rows) {
    const c = Math.round(Number(r.total_amount || 0) * 100);
    cents[r.grp] = (cents[r.grp] || 0) + c;
    count[r.grp] = (count[r.grp] || 0) + 1;
    if (!c) blank += 1;
  }
  return {
    total: (cents.setup + cents.supplies) / 100,
    setup: cents.setup / 100,
    supplies: cents.supplies / 100,
    count,
    blank,
  };
}
