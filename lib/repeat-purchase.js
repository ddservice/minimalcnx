// "ซื้อเหมือนครั้งก่อน" — ดึงรายการของวันซื้อล่าสุดแยกตามผู้ขาย มาเติมในฟอร์มรายจ่าย (ครอบโดย tests/repeat-purchase.test.mjs)
import { hasVat } from './cost-prices.js';

// rows: รายจ่ายที่เคยบันทึก · date: วันที่กำลังกรอก
// เอาเฉพาะวันซื้อก่อนหน้า date เพราะ imm ลงย้อนหลัง: กรอกของ 5 ธ.ค. ต้องไม่ได้ของวันที่ 20 ธ.ค. มาเทียบ
export function lastPurchases(rows, category, date) {
  const bySupplier = new Map();
  (rows || []).forEach((r) => {
    const name = String(r.item_name || '').trim();
    const supplier = String(r.subcategory || '').trim();
    // ค่าดำเนินการและบิลขนมทั้งใบไม่ใช่รายการซื้อที่กรอกในฟอร์มนี้
    if (!name || !supplier || r.category !== category || r.item_key || r.bakery_invoice_id) return;
    if (!r.date || r.date >= date || !(Number(r.unit_price) > 0)) return;
    const round = bySupplier.get(supplier);
    if (!round || r.date > round.date) bySupplier.set(supplier, { supplier, date: r.date, rows: [r] });
    else if (r.date === round.date) round.rows.push(r);
  });
  return [...bySupplier.values()]
    .sort((a, b) => b.date.localeCompare(a.date) || a.supplier.localeCompare(b.supplier, 'th'))
    .map((round) => ({
      ...round,
      rows: round.rows
        .sort((a, b) => String(a.logged_at || '').localeCompare(String(b.logged_at || '')))
        .map((r) => ({
          item_name: String(r.item_name).trim(),
          supplier: round.supplier,
          quantity: String(Number(r.quantity) || 1),
          unit: r.unit || '',
          unit_price: String(Number(r.unit_price)),
          vat: hasVat(r),
          payment_method: r.payment_method || 'บัญชี หจก.',
          copied: true,
        })),
    }));
}

// เติมเข้าฟอร์ม: ทิ้งแถวว่าง เก็บแถวที่พิมพ์ไว้ และไม่เติมของที่อยู่ในฟอร์มแล้ว (กดปุ่มเดิมซ้ำ)
export function addPurchase(formRows, round) {
  const kept = formRows.filter((r) => String(r.item_name || '').trim() || r.unit_price);
  const key = (r) => `${r.supplier}|${String(r.item_name).trim()}`;
  const have = new Set(kept.map(key));
  return [...kept, ...round.rows.filter((r) => !have.has(key(r)))];
}
