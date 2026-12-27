// ราคาต้นทุนขึ้นลง — ใช้ "ราคาที่จ่ายจริงต่อหน่วย" (total_amount ÷ quantity) ไม่ใช่ unit_price
// เพราะบางเดือนกรอกราคารวม VAT บางเดือนกรอกราคาก่อน VAT แล้วติ๊ก VAT: unit_price ต่างกัน 7% ทั้งที่จ่ายเท่าเดิม

const VAT = 1.07;
const SAME = 0.005;          // ต่างไม่เกิน 0.5% = ราคาเดิม (เศษจากการปัด)
const UNIT_BREAK = 3;        // ต่างเกิน 3 เท่า = น่าจะเปลี่ยนหน่วยนับ ไม่ใช่ราคาขึ้นลง
export const WARN_PCT = 5;   // เตือนตอนกรอกเมื่อต่างจากครั้งก่อนตั้งแต่ 5%

const near = (a, b, tol = SAME) => Math.abs(a - b) <= Math.abs(b) * tol;
const vatGap = (a, b) => near(a * VAT, b, 0.001) || near(b * VAT, a, 0.001);

export const itemKey = (name) => String(name || '').trim().replace(/\s+/g, ' ');
export const pctDiff = (now, before) => (before ? ((now - before) / before) * 100 : 0);

export function paidUnitPrice(row) {
  const qty = Number(row?.quantity);
  const total = Number(row?.total_amount);
  if (!(qty > 0) || !(total > 0)) return null;
  return Math.round((total / qty) * 100) / 100;
}

// ฐานข้อมูลไม่ได้เก็บว่าติ๊ก VAT ไว้ไหม ดูจากยอดรวมแทน (สูตรเดียวกับ lineTotal ตอนบันทึก)
export function hasVat(row) {
  const net = Number(row?.unit_price) * Number(row?.quantity);
  const total = Number(row?.total_amount);
  if (!(net > 0) || !(total > 0)) return false;
  return Math.abs(total - net * VAT) < 0.011 && Math.abs(total - net) > 0.011;
}

// rows ของสินค้าเดียว → จุดบนกราฟ + สรุปขึ้นลงเทียบต้นช่วง
// flag: 'vat' = ต่างจากราคาปกติเท่า VAT 7% พอดี · 'spike' = ราคาเพี้ยนครั้งเดียวแล้วกลับมาเท่าเดิม
// since: เทียบเฉพาะตั้งแต่วันนี้ แต่ยังใช้การซื้อก่อนหน้าตัดสินว่าราคาไหนผิดปกติ
export function summarizeItem(rows, since) {
  const points = rows
    .map((r) => ({ id: r.id, date: r.date, price: paidUnitPrice(r), quantity: Number(r.quantity), unit: r.unit || '', supplier: r.subcategory || '', at: r.logged_at || '' }))
    .filter((p) => p.date && p.price != null)
    .sort((a, b) => a.date.localeCompare(b.date) || a.at.localeCompare(b.at));
  if (!points.length) return null;

  // รวมจุดที่จ่ายเท่ากัน (หรือต่างแค่ VAT) ที่ติดกันเป็นระดับเดียว
  const sameLevel = (x, y) => near(x, y) || vatGap(x, y);
  let levels = [];
  points.forEach((p) => {
    const last = levels[levels.length - 1];
    if (last && sameLevel(p.price, last.price)) last.points.push(p);
    else levels.push({ price: p.price, points: [p] });
  });

  // เพี้ยนครั้งเดียวแล้วกลับมาเท่าเดิม → ไม่นับเป็นการขึ้นลง
  for (let i = 1; i < levels.length - 1; i++) {
    const [before, odd, after] = [levels[i - 1], levels[i], levels[i + 1]];
    if (odd.points.length === 1 && sameLevel(before.price, after.price)) {
      odd.points[0].flag = 'spike';
      odd.points[0].usual = before.price;
      before.points.push(...after.points);
      levels.splice(i, 2);
      i = Math.max(0, i - 2);
    }
  }

  // ราคาปกติของแต่ละระดับ = ราคาที่จ่ายบ่อยสุด (เท่ากันให้ยึดครั้งหลัง) ที่ต่างไปคือลืมติ๊ก/ติ๊ก VAT เกิน
  levels.forEach((l) => {
    const count = (price) => l.points.filter((p) => near(p.price, price)).length;
    l.price = l.points.reduce((best, p) => (count(p.price) >= count(best) ? p.price : best), l.points[0].price);
    l.points.forEach((p) => { if (!near(p.price, l.price)) { p.flag = 'vat'; p.usual = l.price; } });
  });

  // ราคาตั้งต้น = ราคาก่อนเข้าช่วงที่ดู (ถ้าเคยซื้อ) ไม่ใช่ครั้งแรกในช่วง ซึ่งอาจเป็นครั้งที่ลงราคาผิดพอดี
  const inRange = (p) => !since || p.date >= since;
  if (!points.some(inRange)) return null;
  const prior = points.filter((p) => !inRange(p) && !p.flag).pop();
  const from = prior ? levels.findIndex((l) => l.points.includes(prior)) : 0;

  // เปลี่ยนหน่วยนับ → เทียบเฉพาะช่วงหน่วยล่าสุด
  let start = from;
  for (let i = from + 1; i < levels.length; i++) {
    const r = levels[i].price / levels[i - 1].price;
    if (r >= UNIT_BREAK || r <= 1 / UNIT_BREAK) start = i;
  }
  const unitChanged = start > from;
  levels = levels.slice(start);

  const first = levels[0];
  const last = levels[levels.length - 1];
  const shown = unitChanged ? points.slice(points.indexOf(first.points[0])) : points.filter((p) => p === prior || inRange(p));
  const change = pctDiff(last.price, first.price);
  const latest = points[points.length - 1];
  return {
    points: shown,
    first: first.price,
    last: last.price,
    change,
    since: levels.length > 1 ? last.points[0].date : null,
    status: shown.length < 2 ? 'once' : Math.abs(change) < SAME * 100 ? 'same' : change > 0 ? 'up' : 'down',
    unitChanged,
    unit: latest.unit,
    supplier: latest.supplier,
    lastDate: latest.date,
  };
}

export function costPriceBoard(expenses, since) {
  const groups = new Map();
  (expenses || []).forEach((r) => {
    const key = itemKey(r.item_name);
    if (!key || r.item_key || r.bakery_invoice_id) return; // บิลขนมเป็นยอดทั้งบิล ไม่ใช่ราคาสินค้า
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  });
  return [...groups]
    .map(([name, rows]) => {
      const s = summarizeItem(rows, since);
      return s && { name, spend: rows.reduce((a, r) => a + (!since || r.date >= since ? Number(r.total_amount || 0) : 0), 0), ...s };
    })
    .filter(Boolean)
    .sort((a, b) => b.spend - a.spend);
}

// เตือนตอนกรอก — เทียบราคาที่จะจ่ายจริงกับครั้งก่อน; คืน null เมื่อไม่มีอะไรน่าสงสัย
// last: { price, date } ราคาจ่ายจริงครั้งก่อน · others: [{ name, price }] สินค้าอื่นของผู้ขายเดียวกัน
export function priceWarning({ paid, last, others = [] }) {
  if (!(paid > 0) || !(last?.price > 0)) return null;
  if (near(paid, last.price)) return null;
  if (vatGap(paid, last.price)) return { type: paid < last.price ? 'vat-missing' : 'vat-extra' };
  const change = pctDiff(paid, last.price);
  if (Math.abs(change) < WARN_PCT) return null;
  const twin = others.find((o) => near(paid, o.price, 0.001) || vatGap(paid, o.price));
  const ratio = paid / last.price;
  return {
    type: ratio >= UNIT_BREAK || ratio <= 1 / UNIT_BREAK ? 'unit' : change > 0 ? 'up' : 'down',
    change,
    twin: twin?.name || null,
  };
}
