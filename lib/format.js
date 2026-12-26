// ฟอร์แมตเงินแบบไทย ใช้ร่วมทั้งแอป
export const fmtMoney = (n) =>
  Number(n || 0).toLocaleString('th-TH', { maximumFractionDigits: 2 });

// ตัด leading zero อัตโนมัติระหว่างพิมพ์ ("0123" -> "123") แต่คงค่า "0" เดี่ยวๆ และ "0.5" ไว้ตามปกติ
// (ไม่งั้นพิมพ์เลขทศนิยมไม่ได้) และตัดอักษร/สัญลักษณ์ที่ไม่ใช่ตัวเลข — กัน e/+/- ที่ input type=number
// ของเบราว์เซอร์ยอมให้พิมพ์ได้ (เช่น "1e5" จะกลายเป็นเลขมหาศาลโดยไม่ตั้งใจ) และเหลือจุดทศนิยมได้แค่จุดเดียว
export function sanitizeNumberString(raw) {
  let s = String(raw ?? '').replace(/[^\d.]/g, '');
  const dot = s.indexOf('.');
  if (dot !== -1) s = s.slice(0, dot + 1) + s.slice(dot + 1).replace(/\./g, '');
  return s.replace(/^0+(?=\d)/, '');
}

// จัดกลุ่มหลักพันสำหรับ "แสดงผล" ในช่องกรอกเท่านั้น (ตอนที่ยังไม่ได้โฟกัสช่องนั้น) — ต่างจาก fmtMoney ตรงที่
// ไม่ปัดเศษและคงทศนิยมตามที่ผู้ใช้พิมพ์ไว้เป๊ะๆ ("12000.5" -> "12,000.5") ค่าที่เก็บใน state ยังเป็นเลขล้วนเสมอ
export function groupNumberString(raw) {
  const s = String(raw ?? '').replace(/\.$/, '');
  if (!s) return '';
  const [int, dec] = s.split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return dec != null ? `${grouped}.${dec}` : grouped;
}

// กันตัวเลขในช่องที่ควรเป็นชื่อคน (ชื่อ/นามสกุล/ชื่อบัญชี) — ไม่ใช้กับเลขบัตร ปชช./เลขบัญชีที่เป็นตัวเลขจริง
export function stripDigits(raw) {
  return String(raw ?? '').replace(/[0-9]/g, '');
}

// ตัดอักษรออกจากช่องที่ต้องเป็นตัวเลขล้วนแต่ "ห้ามตัด leading zero" (เลขบัตร ปชช./เลขบัญชี — เลข 0 ข้างหน้า
// มีความหมาย ไม่ใช่ตัวเลขจำนวนเงินที่ตัดทิ้งได้)
export function digitsOnly(raw) {
  return String(raw ?? '').replace(/\D/g, '');
}

// วันที่/เดือนแบบไทย พ.ศ. — เขียนเองแทน toLocaleDateString เพื่อให้ฝั่งเซิร์ฟเวอร์กับเบราว์เซอร์ได้ข้อความตรงกันเสมอ
// (ICU คนละรุ่นให้ผลต่างกันได้ → hydration error) ใช้เพื่อแสดงผลเท่านั้น ค่าที่เก็บยังเป็น YYYY-MM-DD / MM/YYYY
const TH_MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
const TH_MONTHS_SHORT = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

function parseMonth(raw) {
  const s = String(raw ?? '');
  const iso = s.match(/^(\d{4})-(\d{2})/);
  const label = s.match(/^(\d{2})\/(\d{4})$/);
  const y = Number(iso ? iso[1] : label?.[2]);
  const m = Number(iso ? iso[2] : label?.[1]);
  return y && m >= 1 && m <= 12 ? { y, m } : null;
}

/** '2026-12' หรือ '12/2026' → 'ธันวาคม 2569' */
export function thaiMonth(raw) {
  const d = parseMonth(raw);
  return d ? `${TH_MONTHS[d.m - 1]} ${d.y + 543}` : '';
}

/** '2026-12' หรือ '12/2026' → 'ธ.ค. 69' (ไม่เอาปี: 'ธ.ค.') */
export function thaiMonthShort(raw, withYear = true) {
  const d = parseMonth(raw);
  if (!d) return '';
  return withYear ? `${TH_MONTHS_SHORT[d.m - 1]} ${String(d.y + 543).slice(-2)}` : TH_MONTHS_SHORT[d.m - 1];
}

/** '2026-12-05' → '5 ธ.ค. 2569' (ไม่เอาปี: '5 ธ.ค.') */
export function thaiDate(raw, withYear = true) {
  const m = String(raw ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m || !TH_MONTHS_SHORT[Number(m[2]) - 1]) return '';
  return `${Number(m[3])} ${TH_MONTHS_SHORT[Number(m[2]) - 1]}${withYear ? ` ${Number(m[1]) + 543}` : ''}`;
}

/** เวลาไทยของขณะหนึ่ง → '26 ธ.ค. 2569 14:41 น.' ไม่ขึ้นกับเขตเวลาของเครื่อง (เลื่อน +7 แล้วอ่านเป็น UTC เท่านั้น) */
export function thaiDateTime(at = new Date()) {
  const iso = new Date(at.getTime() + 7 * 60 * 60 * 1000).toISOString();
  return `${thaiDate(iso)} ${iso.slice(11, 16)} น.`;
}
