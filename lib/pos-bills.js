// วิเคราะห์ไฟล์ "รายละเอียดบิล" จาก Wongnai POS และเทียบกับยอดที่บันทึกใน sales_daily
// ฟังก์ชันล้วน ทำงานในเบราว์เซอร์ — อ่านเฉพาะคอลัมน์ใน COLUMNS
// คอลัมน์ชื่อลูกค้า เบอร์โทร และ "โต๊ะ" (มีชื่อลูกค้า LINE MAN ปน) ต้องไม่ถูกอ่านออกมา

const COLUMNS = {
  date: 'วันที่ชำระเงิน',
  time: 'เวลาที่ชำระเงิน',
  bill: 'หมายเลขใบเสร็จ / ID',
  menu: 'ชื่อเมนู',
  qty: 'จำนวน',
  gross: 'ยอดก่อนลด',
  net: 'ราคาสุทธิ',
  channel: 'ช่องทาง',
  pay: 'ประเภทการชำระเงิน',
  note: 'หมายเหตุ',
  category: 'หมวดสินค้า',
};
const DRINKS = new Set(['COFFEE', 'TEA', 'HOT', 'MATCHA', 'NON COFFEE']);
const DAY = 86400000;

const num = (v) => Number(v) || 0;
const text = (v) => String(v ?? '').trim();
const addDays = (iso, n) => new Date(Date.parse(iso) + n * DAY).toISOString().slice(0, 10);
export const weekday = (iso) => (new Date(iso).getUTCDay() + 6) % 7; // 0 = จันทร์

function isoDate(v) {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text(v));
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null;
}

function datesBetween(from, to) {
  const out = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

// rows: อาร์เรย์ของแถว แถวแรกที่มีหัวคอลัมน์ครบคือหัวตาราง
export function parseBills(rows) {
  let at = {};
  const head = rows.findIndex((r) => {
    const names = (r || []).map(text);
    at = Object.fromEntries(Object.entries(COLUMNS).map(([k, label]) => [k, names.indexOf(label)]));
    return Object.values(at).every((i) => i >= 0);
  });
  if (head < 0) throw new Error('ไฟล์นี้ไม่ใช่รายงาน "รายละเอียดบิล" ของ Wongnai');

  const lines = [];
  const undated = [];
  for (const r of rows.slice(head + 1)) {
    const date = isoDate(r?.[at.date]);
    if (!date) continue; // แถว "รวม" ท้ายไฟล์
    if (/void/i.test(text(r[at.note])) || /void/i.test(text(r[at.pay]))) continue;
    const category = text(r[at.category]);
    const qty = num(r[at.qty]);
    const line = {
      date,
      hour: Number(text(r[at.time]).slice(0, 2)),
      bill: text(r[at.bill]),
      menu: text(r[at.menu]).split(/\s+-\s/)[0].trim().replace(/\s+/g, ' '),
      category,
      qty,
      cups: DRINKS.has(category) ? qty : category === 'DUO SET' ? qty * 2 : 0,
      net: num(r[at.net]),
      lineman: /line/i.test(text(r[at.channel])),
      cash: /^cash$/i.test(text(r[at.pay])),
    };
    (date < '2000' ? undated : lines).push(line);
  }
  if (!lines.length) throw new Error('ไม่พบรายการขายในไฟล์นี้');

  const days = [...new Set(lines.map((l) => l.date))].sort();
  const from = days[0];
  const to = days.at(-1);
  // Wongnai บางวันส่งวันที่ของบิลหน้าร้านออกมาเป็น 01/01/1970
  // ถ้าในช่วงนั้นมีวันเดียวที่ยอดหน้าร้านหายไปเกินครึ่งของวันปกติ ก็คือวันนั้น
  const front = datesBetween(from, to).map((date) => [date, 0]);
  const slot = new Map(front.map((f) => [f[0], f]));
  for (const l of lines) if (!l.lineman) slot.get(l.date)[1] += l.net;
  const usual = front.map((f) => f[1]).sort((a, b) => a - b)[Math.floor(front.length / 2)];
  const gaps = front.filter((f) => f[1] < usual / 2).map((f) => f[0]);
  const fixedDate = undated.length && gaps.length === 1 ? gaps[0] : null;
  if (fixedDate) for (const l of undated) lines.push({ ...l, date: fixedDate });

  return {
    lines, from, to, fixedDate,
    undated: fixedDate ? null : undated.length ? { rows: undated.length, net: undated.reduce((a, l) => a + l.net, 0) } : null,
  };
}

const emptyDay = () => ({ front: 0, cash: 0, kshop: 0, lineman: 0, cups: 0, pieces: 0 });

export function billDays(lines) {
  const days = new Map();
  for (const l of lines) {
    if (!days.has(l.date)) days.set(l.date, emptyDay());
    const d = days.get(l.date);
    if (l.lineman) d.lineman += l.net;
    else {
      d.front += l.net;
      d[l.cash ? 'cash' : 'kshop'] += l.net;
    }
    d.cups += l.cups;
    if (l.category === 'BAKERY') d.pieces += l.qty;
  }
  return days;
}

const same = (a, b) => a > 0 && Math.abs(a - b) <= 0.5;
const alike = (rec, day) => ['cash', 'kshop', 'lineman', 'pieces'].filter((k) => same(rec[k], day[k])).length;

// แก้วฟรีถูกคีย์ใน POS เต็มราคาแต่ไม่ได้รับเงิน ยอดบิลหน้าร้านจึงสูงกว่ายอดที่บันทึกตามจำนวนแก้วฟรี
// ต่างไม่เกิน NEAR บาทถือว่าตรง (ราคาแต่ละแก้วไม่เท่ากัน) ถ้าแก้วฟรีเยอะเผื่อเพิ่มเป็น 20 บาท + 8 บาทต่อแก้ว
export const NEAR = 100;
export function checkDays({ lines, from, to }, sales) {
  const bills = billDays(lines);
  const drinks = lines.filter((l) => l.cups && !l.lineman && l.net > 0);
  const cupPrice = drinks.reduce((a, l) => a + l.net, 0) / (drinks.reduce((a, l) => a + l.cups, 0) || 1) || 50;
  const records = new Map((sales || []).map((s) => {
    const cash = num(s.cash_amount);
    const kshop = num(s.kshop_amount);
    return [text(s.date).slice(0, 10), { cash, kshop, front: cash + kshop, lineman: num(s.lineman_before_gp), pieces: num(s.pastry_pieces), free: num(s.free_cups) }];
  }));

  const days = datesBetween(from, to).map((date) => {
    const bill = bills.get(date) || null;
    const rec = records.get(date) || null;
    const row = { date, bill, rec, gap: bill && rec ? bill.front - rec.front : null, issues: [] };
    const add = (kind, value) => row.issues.push({ kind, value });
    if (!bill && !rec) return row;
    if (!rec) { add('missing', bill.front + bill.lineman); return row; }

    const own = bill ? alike(rec, bill) : 0;
    if (own === 0) {
      const other = datesBetween(addDays(date, -7), addDays(date, 7)).find((d) => d !== date && bills.has(d) && alike(rec, bills.get(d)) >= 2);
      if (other) { add('wrongday', other); return row; }
    }
    if (!bill) { add('nobill', rec.front + rec.lineman); return row; }

    const left = row.gap - rec.free * cupPrice;
    if (rec.free === 0 && left >= 40) add('free', Math.max(1, Math.round(row.gap / cupPrice)));
    else if (Math.abs(left) > Math.max(NEAR, 20 + 8 * rec.free)) add(left > 0 ? 'short' : 'over', Math.abs(left));
    if (Math.abs(bill.lineman - rec.lineman) > 0.5) add('lineman', bill.lineman - rec.lineman);
    return row;
  });

  // วันติดกันที่วันหนึ่งขาด อีกวันเกินพอ ๆ กัน = ยอดหรือแก้วฟรีบางส่วนไปลงอีกวัน
  const off = (r) => r?.issues.find((i) => i.kind === 'short' || i.kind === 'over');
  for (let i = 1; i < days.length; i++) {
    const [a, b] = [off(days[i - 1]), off(days[i])];
    if (!a || !b || a.kind === b.kind || Math.abs(a.value - b.value) > NEAR) continue;
    const baht = (a.value + b.value) / 2;
    Object.assign(a, { kind: 'shift', value: { date: days[i].date, baht } });
    Object.assign(b, { kind: 'shift', value: { date: days[i - 1].date, baht } });
  }
  return days;
}

// channel: 'all' | 'front' | 'lineman'
export function analyseBills({ lines: all, from, to }, channel = 'all') {
  const lines = channel === 'all' ? all : all.filter((l) => l.lineman === (channel === 'lineman'));
  const openDays = [...new Set(all.map((l) => l.date))];
  const nDays = openDays.length;
  const perWeekday = Array(7).fill(0);
  for (const d of openDays) perWeekday[weekday(d)]++;

  const bills = new Map();
  const menus = new Map();
  const hours = new Map();
  const heat = new Map();
  const weekdays = Array.from({ length: 7 }, () => ({ net: 0, cups: 0, bills: 0 }));
  let net = 0;
  let cups = 0;

  for (const l of lines) {
    const w = weekday(l.date);
    const id = `${l.date}|${l.bill}`;
    if (!hours.has(l.hour)) hours.set(l.hour, { net: 0, cups: 0, bills: 0 });
    if (!bills.has(id)) {
      bills.set(id, { net: 0, cups: 0, bakery: false });
      hours.get(l.hour).bills++;
      weekdays[w].bills++;
    }
    const b = bills.get(id);
    b.net += l.net; b.cups += l.cups; b.bakery ||= l.category === 'BAKERY';
    hours.get(l.hour).net += l.net; hours.get(l.hour).cups += l.cups;
    weekdays[w].net += l.net; weekdays[w].cups += l.cups;
    heat.set(`${w}|${l.hour}`, (heat.get(`${w}|${l.hour}`) || 0) + l.cups);
    net += l.net; cups += l.cups;
    if (l.net > 0 && (l.cups || l.category === 'BAKERY')) { // ไม่นับท็อปปิ้ง น้ำดื่ม และของแถม
      const key = `${l.category}|${l.menu}`;
      const m = menus.get(key) || { key, menu: l.menu, category: l.category, qty: 0, net: 0, first: l.date, last: l.date };
      m.qty += l.qty; m.net += l.net;
      if (l.date < m.first) m.first = l.date;
      if (l.date > m.last) m.last = l.date;
      menus.set(key, m);
    }
  }

  const list = [...bills.values()];
  const withCups = list.filter((b) => b.cups > 0);
  const share = (n, of) => (of ? (n / of) * 100 : 0);
  const hourList = [...hours.keys()].sort((a, b) => a - b);
  return {
    days: nDays, net, cups, bills: list.length,
    perBill: list.length ? net / list.length : 0,
    oneCup: share(withCups.filter((b) => b.cups === 1).length, withCups.length),
    withBakery: share(list.filter((b) => b.bakery).length, list.length),
    hours: hourList.map((hour) => ({ hour, net: hours.get(hour).net / nDays, cups: hours.get(hour).cups / nDays, bills: hours.get(hour).bills / nDays })),
    weekdays: weekdays.map((d, w) => ({ w, days: perWeekday[w], net: perWeekday[w] ? d.net / perWeekday[w] : null, cups: perWeekday[w] ? d.cups / perWeekday[w] : 0, perBill: d.bills ? d.net / d.bills : 0 })),
    heat: hourList.map((hour) => ({ hour, cells: perWeekday.map((n, w) => (n ? (heat.get(`${w}|${hour}`) || 0) / n : null)) })),
    menus: [...menus.values()].map((m) => {
      // เมนูใหม่นับเฉพาะตั้งแต่วันที่เริ่มขาย ไม่งั้นจะดูขายน้อยเกินจริง
      const weeks = Math.max(1, (Date.parse(to) - Date.parse(m.first < from ? from : m.first) + DAY) / DAY / 7);
      return { ...m, share: share(m.net, net), perWeek: m.qty / weeks };
    }).sort((a, b) => b.net - a.net),
  };
}
