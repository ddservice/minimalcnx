// ประวัติจ่ายเงินแยกตาม "คน" — ฐานข้อมูลเก็บตามช่อง (emp1, emp2, ...) แต่ช่องเปลี่ยนคนได้
// ทุกรายการมีชื่อคนรับเงินของเดือนนั้น (label) อยู่แล้ว จึงจับคู่จากชื่อ ไม่ต้องย้ายข้อมูลเดิม
//
// business_config.emp_details = { emp1: {...}, emp2: {...}, former: { [personKey]: {...} } }
//   former  = ข้อมูลส่วนตัวของคนที่ไม่อยู่ในช่องปัจจุบันแล้ว
//   aliases = ชื่อเดิมของคนเดียวกัน (แก้ตัวสะกด/เปลี่ยนนามสกุล)

export const EMP_DETAIL_FIELDS = ['fullname', 'lastname', 'title', 'id_card', 'address', 'bank_name', 'account_no', 'account_holder'];

const SLOT = /^emp\d+$/;

/** 'น.ส.ปลายฝัน  ศรีสุวงค์' และ 'นางสาวปลายฝัน ศรีสุวงค์' → คีย์เดียวกัน; ชื่อช่องทั่วไป/ว่าง → '' */
export function personKey(name) {
  const s = String(name ?? '').replace(/\s+/g, '');
  if (!s || SLOT.test(s) || /^พนักงานคนที่\d+$/.test(s)) return '';
  return s.replace(/^(นางสาว|น\.ส\.|นส\.|นาย|นาง)/, '') || s;
}

export const fullNameOf = (d) => [d?.fullname, d?.lastname].map((x) => String(x || '').trim()).filter(Boolean).join(' ');

/** แยกชื่อ-นามสกุลจากชื่อเต็ม (คำนำหน้าติดอยู่กับชื่อ) */
export function splitName(name) {
  const parts = String(name || '').trim().split(/\s+/);
  return parts.length > 1 ? { fullname: parts.slice(0, -1).join(' '), lastname: parts[parts.length - 1] } : { fullname: parts[0] || '', lastname: '' };
}

const detailKey = (d) => personKey(fullNameOf(d) || d?.label);
const slotsOf = (details) => Object.entries(details || {}).filter(([k, d]) => SLOT.test(k) && d);

/** คืนฟังก์ชันแปลงชื่อเดิมของคนเดียวกันให้เป็นคีย์ปัจจุบัน */
export function aliasResolver(details) {
  const map = new Map();
  Object.entries(details?.former || {}).forEach(([k, d]) => {
    [detailKey(d), ...(d?.aliases || [])].filter(Boolean).forEach((a) => map.set(a, k));
  });
  slotsOf(details).forEach(([, d]) => {
    const k = detailKey(d);
    if (k) { (d.aliases || []).forEach((a) => map.set(a, k)); map.delete(k); }
  });
  return (key) => map.get(key) || key;
}

/** ข้อมูลส่วนตัวของคนตามคีย์ — ช่องปัจจุบันก่อน แล้วค่อยพนักงานเดิม */
export function findPerson(details, key) {
  if (!key) return null;
  const hit = slotsOf(details).find(([, d]) => detailKey(d) === key);
  return hit ? hit[1] : details?.former?.[key] || null;
}

const monthNo = (m) => { const [mm, yy] = String(m || '').split('/').map(Number); return (yy || 0) * 12 + (mm || 0); };
const paidSomething = (r) => ['gross', 'netTransfer', 'companyCost'].some((k) => Number(r?.[k]) > 0);

/** คีย์ของคนที่รับเงินในรายการนั้น — ไม่มีชื่อจริงให้ผูกกับช่อง */
export const entryKey = (entry, slot) => personKey(entry?.label) || `slot:${slot}`;

/**
 * รวมประวัติทุกช่องเป็นรายคน → [{ key, label, rows }] rows เรียงเดือนล่าสุดก่อน
 * ข้ามเดือนที่ไม่ได้จ่าย (ยอด 0) · คนเดียวกันเดือนเดียวกันซ้ำสองช่อง (ย้ายช่องแล้วบันทึกใหม่) ใช้รายการที่บันทึกล่าสุด
 */
export function groupHistory(hist, details) {
  const canon = aliasResolver(details);
  const groups = new Map();
  Object.keys(hist || {}).filter((k) => SLOT.test(k)).sort((a, b) => Number(a.slice(3)) - Number(b.slice(3))).forEach((slot) => {
    (Array.isArray(hist[slot]) ? hist[slot] : []).filter(paidSomething).forEach((r) => {
      const key = canon(entryKey(r, slot));
      if (!groups.has(key)) groups.set(key, new Map());
      const months = groups.get(key);
      const old = months.get(r.month);
      if (!old || String(r.savedAt || '') > String(old.savedAt || '')) months.set(r.month, r);
    });
  });
  return [...groups].map(([key, months]) => {
    const rows = [...months.values()].sort((a, b) => monthNo(b.month) - monthNo(a.month));
    return { key, label: fullNameOf(findPerson(details, key)) || rows[0].label || key, rows };
  });
}

/** รายการที่ใช้เป็นค่าตั้งต้นของเดือนที่ยังไม่บันทึก = เดือนล่าสุดก่อนเดือนนั้น (ไม่มีเลย → เดือนล่าสุดที่มี) */
export function lastPaidBefore(rows, month) {
  const list = [...(rows || [])].sort((a, b) => monthNo(b.month) - monthNo(a.month));
  return list.find((r) => monthNo(r.month) < monthNo(month)) || list[0] || null;
}

/** ลำดับพนักงานในปีนั้น (ใช้เป็นเลขที่/ลำดับที่บน 50 ทวิ) — เรียงตามเดือนแรกที่ได้รับเงิน จึงไม่ซ้ำและไม่เปลี่ยนเมื่อย้ายช่อง */
export function employeeNo(groups, key, year) {
  const list = groups
    .map((g, i) => ({ key: g.key, i, first: Math.min(...g.rows.filter((r) => String(r.month).endsWith(`/${year}`)).map((r) => monthNo(r.month))) }))
    .filter((g) => Number.isFinite(g.first))
    .sort((a, b) => a.first - b.first || a.i - b.i);
  return list.findIndex((g) => g.key === key) + 1;
}

const clean = (d) => {
  const o = { label: String(d?.label || '') };
  EMP_DETAIL_FIELDS.forEach((f) => { o[f] = String(d?.[f] ?? ''); });
  if (d?.aliases?.length) o.aliases = d.aliases;
  return o;
};
const same = (a, b, f) => !!String(a?.[f] || '').trim() && String(a[f]).trim() === String(b?.[f] || '').trim();
// เลขบัตรเดียวกันอย่างเดียวไม่พอ — พิมพ์ชื่อคนใหม่ทับโดยลืมแก้เลขบัตร จะพาเงินของคนเก่าไปเป็นของคนใหม่
const samePerson = (a, b) => detailKey(a) === detailKey(b)
  || (same(a, b, 'id_card') && (same(a, b, 'fullname') || same(a, b, 'lastname')));
function addAliases(target, ...keys) {
  const own = detailKey(target);
  const all = [...new Set([...(target.aliases || []), ...keys])].filter((k) => k && k !== own);
  if (all.length) target.aliases = all; else delete target.aliases;
}

/**
 * รวมข้อมูลพนักงานที่ส่งมากับของเดิม โดยไม่ทิ้งข้อมูลของคนที่ออกจากช่องไปแล้ว
 * input = { slots?: { emp1: {...} }, keep?: ['emp2'], former?: { [personKey]: {...} } }
 *   ไม่ส่ง slots = คงทุกช่องไว้ · keep = ช่องที่คงของเดิม (เปิดดูเดือนเก่าที่ช่องนั้นเป็นคนอื่น)
 */
export function mergeEmpDetails(current, input = {}) {
  const cur = current || {};
  const former = Object.fromEntries(Object.entries(cur.former || {}).map(([k, d]) => [k, clean(d)]));
  const slots = {};
  const oldSlots = slotsOf(cur);
  if (!input.slots) oldSlots.forEach(([k, d]) => { slots[k] = clean(d); });
  else {
    Object.entries(input.slots).forEach(([k, d]) => { if (SLOT.test(k)) { slots[k] = clean(d); delete slots[k].aliases; } });
    (input.keep || []).forEach((k) => { if (SLOT.test(k) && cur[k]) slots[k] = clean(cur[k]); });
    oldSlots.forEach(([, d]) => {
      const key = detailKey(d);
      if (!key) return;
      const now = Object.values(slots).find((n) => detailKey(n) && samePerson(n, d));
      if (now) addAliases(now, key, ...(d.aliases || []));
      else former[key] = clean(d);
    });
    // คนเดิมกลับมาทำงาน → ย้ายออกจากรายชื่อเดิม และเติมช่องที่ยังว่าง
    Object.values(slots).filter(detailKey).forEach((n) => {
      Object.entries(former).filter(([, d]) => samePerson(n, d)).forEach(([k, d]) => {
        EMP_DETAIL_FIELDS.forEach((f) => { if (!n[f]) n[f] = d[f]; });
        addAliases(n, k, ...(d.aliases || []));
        delete former[k];
      });
    });
  }
  Object.entries(input.former || {}).forEach(([key, d]) => {
    if (!key || key.startsWith('slot:')) return;
    const slot = Object.values(slots).find((n) => detailKey(n) === key);
    const target = slot || former[key] || {};
    const next = { ...clean({ ...d, aliases: undefined }), ...(target.aliases ? { aliases: target.aliases } : {}) };
    if (slot) { Object.assign(slot, next); addAliases(slot, key); } else former[key] = next;
  });
  return Object.keys(former).length ? { ...slots, former } : slots;
}
