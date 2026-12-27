'use client';
import Icon from '../../components/icon';

import { useState, useEffect, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { OPEX_OPERATING, OPEX_STAFF, OPEX_TAX, DEFAULT_EMPLOYEES, currentMonthInput } from '../../lib/opex';
import { computePayslip } from '../../lib/payslip';
import { APP_NAME } from '../../lib/brand';
import { summarizeEmployeeYear, whtForMonth } from '../../lib/wht';
import { EMP_DETAIL_FIELDS, aliasResolver, employeeNo, entryKey, findPerson, fullNameOf, groupHistory, lastPaidBefore, personKey, splitName } from '../../lib/employee-history';
import { form50Html } from '../../lib/form50-template';
import { stripDigits, digitsOnly, thaiMonth } from '../../lib/format';
import NumberInput from '../../components/number-input';
import { PRINT_THEME } from '../../lib/print-theme';
import DateField from '../../components/date-field';
import AccessBanner from '../../components/access-banner';
import { ACCESS_HINT } from '../../lib/perms';
import { saveOpexAction, saveEmpDetails } from './actions';


const fmt = (n) => Number(n || 0).toLocaleString('th-TH', { maximumFractionDigits: 2 });
const sumObj = (o) => Object.values(o).reduce((a, v) => a + (Number(v) || 0), 0);

const COMM_RATES = [['0', 'ไม่มี'], ['0.01', '1%'], ['0.015', '1.5%'], ['0.02', '2%'], ['0.025', '2.5%'], ['0.03', '3%']];
const payslip = computePayslip;
// ชื่อที่ใช้จริงของแถวพนักงาน — ชื่อ-นามสกุลที่กรอกมาก่อนป้ายชื่อเสมอ (รวมตอนเพิ่งพิมพ์แก้)
const nameOf = (e) => fullNameOf(e) || e.label || '';

// พิมพ์หนังสือรับรองเงินเดือน (เปิดหน้าต่างพิมพ์)
function printSlip(e, ps, monthLabel, bizInfo) {
  const biz = bizInfo || {};
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const f = (n) => Number(n || 0).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const today = new Date().toLocaleDateString('th-TH', { year: 'numeric', month: 'long', day: 'numeric' });
  const [mm, yy] = String(monthLabel || '').split('/');
  const salary = Number(e.salary) || 0, position = Number(e.position) || 0, diligence = Number(e.diligence) || 0;
  const fullName = [e.fullname, e.lastname].filter(Boolean).join(' ') || e.label;
  const hasBank = e.bank_name || e.account_no;
  const row = (label, val, cls = '') => `<tr class="${cls}"><td>${label}</td><td class="num">${val}</td></tr>`;
  const html = `<!DOCTYPE html><html lang="th"><head><meta charset="utf-8">
<title>หนังสือรับรองเงินเดือน ${esc(e.label)} ${mm || ''}/${yy || ''}</title>
<style>
  ${PRINT_THEME}
  *{margin:0;padding:0;box-sizing:border-box}
  @page{size:A4;margin:10mm}
  *{-webkit-print-color-adjust:exact;print-color-adjust:exact}
  body{font-family:'Sarabun','Segoe UI',sans-serif;font-size:13px;color:var(--p-ink);padding:24px 32px;max-width:680px;margin:0 auto;line-height:1.45}
  .head{display:flex;justify-content:space-between;align-items:flex-start;padding-bottom:12px;border-bottom:3px solid var(--p-ink);margin-bottom:16px}
  .bname{font-size:17px;font-weight:700}
  .bsub{font-size:11px;color:var(--p-muted);margin-top:2px}
  .meta{text-align:right;font-size:11px;color:var(--p-ink-2)}
  .meta b{display:block;font-size:12px;color:var(--p-ink)}
  .title{background:var(--p-ink);color:var(--p-paper);text-align:center;padding:6px;font-size:15px;font-weight:700;margin-bottom:12px}
  .emp{display:flex;justify-content:space-between;font-size:13px;margin-bottom:14px}
  table{width:100%;border-collapse:collapse;table-layout:fixed;margin-bottom:10px;break-inside:avoid}
  td{padding:5px 12px;border:1px solid var(--p-line-strong)}
  th{background:var(--p-fill-2);padding:5px 12px;border:1px solid var(--p-line-strong);text-align:left;font-size:12px;font-weight:700}
  .num{text-align:right;font-variant-numeric:tabular-nums}
  .sub td{background:var(--p-fill);font-weight:700;border-top:2px solid var(--p-line-strong)}
  .ded td{color:var(--p-bad)}
  .net td{background:var(--p-ink);color:var(--p-paper);font-weight:700;font-size:14px}
  .sign{display:flex;justify-content:space-between;margin-top:52px;font-size:12px;color:var(--p-ink-2);break-inside:avoid}
  .sign > div{text-align:center;width:42%;border-top:1px solid var(--p-ink-2);padding-top:6px}
  @media print{body{padding:0}}
</style></head><body>
  <div class="head">
    <div><div class="bname">${esc(biz.name || APP_NAME)}</div><div class="bsub">${esc(biz.tax_id ? 'เลขผู้เสียภาษี ' + biz.tax_id : '')}${biz.address ? '<br>' + esc(biz.address) : ''}</div></div>
    <div class="meta"><b>หนังสือรับรองเงินเดือน</b>งวด ${esc(thaiMonth(monthLabel))}<br>วันที่ ${esc(today)}</div>
  </div>
  <div class="title">หนังสือรับรองเงินเดือน</div>
  <table>
    <tr><th colspan="2">ข้อมูลพนักงาน</th></tr>
    <tr><td>ชื่อ-นามสกุล</td><td>${esc(fullName)}</td></tr>
    ${e.title ? `<tr><td>ตำแหน่ง</td><td>${esc(e.title)}</td></tr>` : ''}
    ${e.id_card ? `<tr><td>เลขบัตรประชาชน</td><td>${esc(e.id_card)}</td></tr>` : ''}
    <tr><td>งวดเดือน</td><td>${esc(thaiMonth(monthLabel))}</td></tr>
  </table>
  <table>
    <tr><th>รายรับ</th><th class="num">บาท</th></tr>
    ${row('เงินเดือน', f(salary))}
    ${row('ค่าประจำตำแหน่ง', f(position))}
    ${row('Commission', f(ps.commAmt))}
    ${row('เบี้ยขยัน', f(diligence))}
    ${row('รวมรายรับ (Gross)', f(ps.gross), 'sub')}
  </table>
  <table>
    <tr><th>รายการหัก</th><th class="num">บาท</th></tr>
    ${row(e.noSso ? 'ประกันสังคม (ยังไม่ขึ้นทะเบียน — ไม่หัก)' : 'ประกันสังคม (พนักงาน 5%)', '− ' + f(ps.ssoEmp), 'ded')}
    ${row('หัก ณ ที่จ่าย Commission 3%', '− ' + f(ps.commTax), 'ded')}
    ${ps.refund > 0 ? row('คืนเงินประกัน (ไม่ใช่ค่าจ้าง)', '+ ' + f(ps.refund)) : ''}
    ${row('โอนสุทธิให้พนักงาน', f(ps.netTransfer), 'net')}
  </table>
  <table>
    <tr><th>ส่วนของบริษัท</th><th class="num">บาท</th></tr>
    ${row(e.noSso ? 'ประกันสังคม (ยังไม่ขึ้นทะเบียน — ไม่สมทบ)' : 'ประกันสังคม (บริษัทสมทบ 5%)', f(ps.ssoCo))}
    ${row('รวมค่าใช้จ่ายบริษัท', f(ps.companyCost), 'sub')}
  </table>
  ${hasBank ? `<table>
    <tr><th colspan="2">ข้อมูลการโอนเงิน</th></tr>
    <tr><td>ธนาคาร</td><td>${esc(e.bank_name || '—')}</td></tr>
    <tr><td>เลขที่บัญชี</td><td>${esc(e.account_no || '—')}</td></tr>
    <tr><td>ชื่อบัญชี</td><td>${esc(e.account_holder || fullName)}</td></tr>
  </table>` : ''}
  <div class="sign"><div>ผู้จ่ายเงิน</div><div>ผู้รับเงิน</div></div>
</body></html>`;
  const w = window.open('', '_blank', 'width=760,height=920');
  if (!w) { alert('เบราว์เซอร์บล็อกป๊อปอัป — โปรดอนุญาตป๊อปอัปเพื่อพิมพ์หนังสือรับรองเงินเดือน'); return; }
  w.document.write(html);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 400);
}

// จำนวนเดือนที่ผ่านมาจากเดือนที่เลือก (สำหรับ gate ย้อนหลัง)
function monthsAgo(monthLabel) {
  const [mm, yy] = String(monthLabel || '').split('/').map(Number);
  if (!mm || !yy) return 0;
  const [curY, curM] = currentMonthInput().split('-').map(Number);
  return (curY - yy) * 12 + (curM - mm);
}

export default function OpexForm({ monthInput, monthLabel, existing, income = 0, bizInfo = {}, isAdmin = false, opexDefaults = {}, empPayHistory = {}, empDetails = {}, taxTerms, canEditEmpDetails = false, access = {}, hasSaved = false }) {
  const canCreate = !!access.create;
  const canEdit = !!access.edit;
  const readOnly = !canCreate || (hasSaved && !canEdit);
  const canSave = canCreate && (!hasSaved || canEdit);
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [msg, setMsg] = useState(null);

  // ค่าตั้งต้นจริง = ที่ admin ตั้งไว้ (settings) ทับค่าคงที่ในโค้ด ถ้ามี
  const defFor = (it) => (opexDefaults[it.key] != null ? opexDefaults[it.key] : it.def);

  const initFixed = (items, saved, useDefault) => {
    const o = {};
    items.forEach((it) => {
      const d = defFor(it);
      o[it.key] = saved[it.key] != null ? String(saved[it.key]) : (useDefault && d != null ? String(d) : '');
    });
    return o;
  };

  const [operating, setOperating] = useState(() => initFixed(OPEX_OPERATING.items, existing.operating, true));
  const [staff, setStaff] = useState(() => initFixed(OPEX_STAFF.fixed, existing.staff, true)); // เติมค่าตั้งต้น (36000/0 หรือค่าที่ admin ตั้ง)
  const [tax, setTax] = useState(() => {
    const t = initFixed(OPEX_TAX.items, existing.tax, false);
    // เติม VAT อัตโนมัติจากยอดขาย ถ้ายังไม่มีค่าที่บันทึกไว้ (เหมือน dashboard เดิม)
    if ((t.vat === '' || t.vat == null) && income > 0) t.vat = String(Math.round(income * 0.07 * 100) / 100);
    return t;
  });
  // ประวัติรวมเป็นรายคน (ช่อง emp1/emp2 เปลี่ยนคนได้ จึงห้ามอ่านประวัติตามช่องตรงๆ)
  const canon = aliasResolver(empDetails);
  const groups = groupHistory(empPayHistory, empDetails);
  const [employees, setEmployees] = useState(() => {
    let slips = [];
    if (typeof window !== 'undefined') {
      try { slips = JSON.parse(localStorage.getItem('mm69_emp_slip') || '[]'); } catch {}
    }
    // จำนวนพนักงานที่ "ควรมี" เสมอ = มากสุดของ DEFAULT_EMPLOYEES, จำนวนแถวที่บันทึกไว้เดือนนี้,
    // และเลขพนักงานสูงสุดที่เคยมีข้อมูลส่วนตัวบันทึกไว้ (emp_details อยู่ถาวรข้ามเดือน) — กันเดือนที่
    // "ลืมกรอก/ลืมกดบันทึก" ของพนักงานคนใดคนหนึ่งแล้วยอด 0 บาททำให้แถวนั้นไม่ถูกบันทึกเลย (upsert_opex_item
    // ข้ามรายการที่ amount เป็นค่าว่าง) จนช่องพนักงานคนนั้นหายไปจากฟอร์มทั้งที่ควรกรอกย้อนหลังได้
    const empDetailNums = Object.keys(empDetails || {})
      .map((k) => parseInt(k.slice(OPEX_STAFF.empPrefix.length), 10))
      .filter(Number.isFinite);
    const knownCount = Math.max(
      DEFAULT_EMPLOYEES.length,
      existing.employees?.length || 0,
      empDetailNums.length ? Math.max(...empDetailNums) : 0
    );
    const base = Array.from({ length: knownCount }, (_, i) => ({ label: existing.employees?.[i]?.label || '' }));
    return base.map((e, i) => {
      const def = DEFAULT_EMPLOYEES[i] || {};
      const key = `${OPEX_STAFF.empPrefix}${i + 1}`;
      const slotDetail = empDetails[key] || {}; // จาก database — ค่าหลัก ใช้ร่วมทุกเครื่อง
      // ถ้าเดือนนี้เคยบันทึกแล้ว ใช้ตัวเลขที่บันทึกไว้ของเดือนนั้น (emp_pay_history) ก่อน localStorage —
      // ไม่งั้นเปิดเดือนเก่าบนเครื่องอื่นจะเห็นค่าของเดือนล่าสุด แล้วกดบันทึกทับเดือนเก่าโดยไม่รู้ตัว
      const empHist = empPayHistory[key] || [];
      const monthHist = empHist.find((r) => r.month === monthLabel);
      // เดือนเก่าที่ช่องนี้ยังเป็นอีกคน → แสดง/บันทึกเป็นคนของเดือนนั้น ไม่ใช่คนปัจจุบันของช่อง
      const slotKey = canon(personKey(fullNameOf(slotDetail)));
      const paidKey = monthHist ? canon(entryKey(monthHist, key)) : '';
      const pastKey = paidKey && !paidKey.startsWith('slot:') && slotKey && paidKey !== slotKey ? paidKey : '';
      const dbDetail = pastKey ? (findPerson(empDetails, pastKey) || splitName(monthHist.label)) : slotDetail;
      const who = pastKey || slotKey;
      // เดือนที่ยังไม่บันทึก: ตั้งต้นจากเดือนก่อนหน้าที่บันทึกจริงของคนนั้น ไม่ใช่จากเดือนที่เพิ่งเปิดดูในเครื่องนี้
      // (localStorage ถูกเขียนทับทุกครั้งที่เปิดเดือนใดก็ตาม) — ใช้ค่าในเครื่องเฉพาะคนที่ยังไม่มีประวัติเลย
      const local = slips[i] || {};
      const last = lastPaidBefore(groups.find((g) => g.key === (who || `slot:${key}`))?.rows, monthLabel);
      const slip = last
        ? { salary: String(last.salary ?? ''), position: String(last.position ?? ''), commRate: String(last.commRate ?? 0), diligence: String(last.diligence ?? '') }
        : !who || canon(personKey(local.label)) === who ? local : {};
      const detail = {};
      EMP_DETAIL_FIELDS.forEach((f) => {
        // DB มาก่อนเสมอ; localStorage เป็นแค่ fallback ช่วงเปลี่ยนผ่าน (เผื่อมีของเก่าค้างอยู่ในเครื่องนี้)
        detail[f] = dbDetail[f] ?? slip[f] ?? '';
      });
      return {
        // เติมเงินเดือน/ตำแหน่งตั้งต้นจากข้อมูลเดิม (ดู slip ด้านบน)
        salary: monthHist ? String(monthHist.salary ?? '') : slip.salary ?? def.salary ?? '',
        position: monthHist ? String(monthHist.position ?? '') : slip.position ?? def.position ?? '',
        commRate: monthHist ? String(monthHist.commRate ?? 0) : slip.commRate ?? '0',
        diligence: monthHist ? String(monthHist.diligence ?? '') : slip.diligence ?? '',
        // สถานะประกันสังคมเป็นของตัวพนักงาน → เดือนใหม่ยกมาจากเดือนล่าสุดที่บันทึกไว้
        noSso: monthHist ? !!monthHist.noSso : !!(last?.noSso ?? slip.noSso),
        // คืนเงินประกันเป็นรายการครั้งเดียวของเดือนนั้น — ห้ามยกไปเดือนอื่น และไม่เก็บใน localStorage
        refund: monthHist?.refund ? String(monthHist.refund) : '',
        // รายละเอียดสำหรับหนังสือรับรองเงินเดือน — เก็บที่ฐานข้อมูลเป็นหลัก (business_config.emp_details)
        ...detail,
        pastKey,
        showSlip: false,
        showHistory: false,
        detailSaved: false,
        // ถ้ามีชื่อ-นามสกุลจริงบันทึกไว้แล้ว (จากส่วน "ข้อมูลส่วนตัว" ด้านล่าง) ให้ใช้ชื่อจริงแสดงแทน
        // ป้ายกำกับทั่วไปเสมอ — ตัดปัญหาต้องพิมพ์ชื่อซ้ำ 2 ที่ (แหล่งข้อมูลจริงคือฟิลด์ fullname/lastname)
        label: [detail.fullname, detail.lastname].filter(Boolean).join(' ')
          || e.label || dbDetail.label || slip.label || def.label || `พนักงานคนที่ ${i + 1}`,
      };
    });
  });
  const [detailMsg, setDetailMsg] = useState(null);

  // จำค่าเงินเดือน/ตำแหน่ง/คอมฯ ไว้ในเครื่อง (ไม่ใช่ข้อมูลอ่อนไหว, ไม่ต้องรอกดบันทึก)
  // ข้อมูลส่วนตัว/ธนาคาร ไม่เก็บที่นี่แล้ว — ต้องกด "บันทึกข้อมูลพนักงาน" เพื่อเก็บลง DB โดยเฉพาะ
  useEffect(() => {
    const slim = employees.map((e) => ({ label: nameOf(e), salary: e.salary, position: e.position, commRate: e.commRate, diligence: e.diligence, noSso: !!e.noSso }));
    try { localStorage.setItem('mm69_emp_slip', JSON.stringify(slim)); } catch {}
  }, [employees]);

  // บันทึกข้อมูลส่วนตัว/ธนาคารของพนักงานทุกคนลง DB (ส่งทั้งชุดเพื่อไม่ทับข้อมูลคนอื่น)
  async function onSaveEmpDetails() {
    setDetailMsg(null);
    const payload = { slots: {}, keep: [], former: {} };
    employees.forEach((e, i) => {
      const key = `${OPEX_STAFF.empPrefix}${i + 1}`;
      const d = { label: nameOf(e) };
      EMP_DETAIL_FIELDS.forEach((f) => { d[f] = e[f] || ''; });
      if (e.pastKey) { payload.keep.push(key); payload.former[e.pastKey] = d; }
      else payload.slots[key] = d;
    });
    const res = await saveEmpDetails(payload);
    setDetailMsg({ text: res.message, type: res.status === 'ok' ? 'ok' : 'err' });
    if (res.status === 'ok') startTransition(() => router.refresh());
  }

  // ต้นทุนบริษัทต่อคน (เงินเดือน+ค่าตำแหน่ง+คอมฯ+เบี้ยขยัน+สปส.บริษัท) — ยอด OPEX ของพนักงานคำนวณสด
  // จากตรงนี้เสมอ ไม่ใช้ e.amount ที่เคยให้กรอกเองแล้ว (เสี่ยงลืมกด/ไม่ตรงกับที่คำนวณจริง)
  const empPs = employees.map((e) => payslip(e, income));
  const rowKeys = employees.map((e, i) => canon(personKey(nameOf(e))) || `slot:${OPEX_STAFF.empPrefix}${i + 1}`);
  const others = groups.filter((g) => !rowKeys.includes(g.key));
  const empTotal = empPs.reduce((a, p) => a + p.companyCost, 0);
  const grand = sumObj(operating) + sumObj(staff) + sumObj(tax) + empTotal;

  // ── ยอดนำส่งหน่วยงาน (สำหรับสำนักงานบัญชี) ──
  const remitSSO = empPs.reduce((a, p) => a + p.ssoEmp + p.ssoCo, 0);      // สปส. (พนักงาน+บริษัท)
  // เงื่อนไขเดียวกับใบ 50 ทวิ ของเดือนนั้น (หัก ณ ที่จ่าย / ร้านออกให้) — คิดถึงสตางค์
  const rentTax = whtForMonth('rent', operating.rent, taxTerms, monthLabel);
  const subTax = whtForMonth('staff_sub', staff.staff_sub, taxTerms, monthLabel);
  const rentWht = rentTax.tax;
  const staffSubWht = subTax.tax;
  const commWht = empPs.reduce((a, p) => a + p.commTax, 0);                 // คอมมิชชั่น 3%
  const remitWHT = rentWht + staffSubWht + commWht;                        // ภ.ง.ด. รวม
  const vatAmt = Number(tax.vat) || 0;                                     // ภ.พ.30

  function onMonthChange(v) {
    if (/^\d{4}-\d{2}$/.test(v)) {
      startTransition(() => {
        router.push(`/opex?month=${v}`);
      });
    }
  }

  const setEmp = (i, k, v) => setEmployees(employees.map((e, idx) => (idx === i ? { ...e, [k]: v } : e)));
  const addEmp = () => setEmployees([...employees, { label: `พนักงานคนที่ ${employees.length + 1}` }]);
  const removeEmp = (i) => setEmployees(employees.length > 1 ? employees.filter((_, idx) => idx !== i) : employees);

  async function onSubmit(e) {
    e.preventDefault();
    setMsg(null);
    // amount ส่งเป็นต้นทุนบริษัทที่คำนวณสดเสมอ (ไม่ใช่ค่าที่เคยให้กรอกเองแยกต่างหาก)
    const employeesPayload = employees.map((emp, i) => ({ ...emp, label: nameOf(emp), amount: empPs[i].companyCost }));
    const res = await saveOpexAction({ month_label: monthLabel, operating, staff, tax, employees: employeesPayload });
    setMsg({ text: res.message, type: res.status === 'ok' ? 'ok' : 'err' });
    if (res.status === 'ok') startTransition(() => router.refresh());
  }

  return (
    <form onSubmit={onSubmit}>
      {readOnly && (
        <AccessBanner
          level={access.level || 'view'}
          extra={hasSaved && canCreate && !canEdit ? ACCESS_HINT.create : undefined}
        />
      )}
      <div style={card}>
        <label style={lbl}>เดือน</label>
        <div style={{ maxWidth: 200 }}><DateField type="month" value={monthInput} loading={isPending} onChange={onMonthChange} /></div>
      </div>

      <fieldset disabled={readOnly} style={{ border: 0, padding: 0, margin: 0, minInlineSize: 0 }}>

      {/* หมวด 1: ค่าใช้จ่ายดำเนินการ */}
      <Section title="ค่าใช้จ่ายดำเนินการ" total={sumObj(operating)}>
        {OPEX_OPERATING.items.map((it) => {
          const onChange = (v) => setOperating({ ...operating, [it.key]: v });
          if (it.key === 'rent') {
            const rv = Number(operating.rent) || 0;
            return (
              <div key={it.key}>
                <Row label={it.label} value={operating[it.key]} onChange={onChange} placeholder={defFor(it)} />
                {rv > 0 && (
                  <div style={whtBox}>
                    <div style={{ ...whtRow, background: 'var(--color-surface-2)' }}>
                      <span><Icon name="ti-wallet" /> {rentTax.cond === '1' ? 'จ่ายเจ้าของ (95%)' : 'จ่ายเจ้าของ (ร้านออกภาษีให้)'}</span>
                      <strong>{fmt(rentTax.paid - rentTax.tax)} ฿</strong>
                    </div>
                    <div style={{ ...whtRow, background: 'var(--color-surface-2)' }}>
                      <span><Icon name="ti-receipt-tax" /> หัก ณ ที่จ่าย 5% (นำส่งสรรพากร)</span>
                      <strong>{fmt(rentTax.tax)} ฿</strong>
                    </div>
                  </div>
                )}
              </div>
            );
          }
          return <Row key={it.key} label={it.label} value={operating[it.key]} onChange={onChange} placeholder={defFor(it)} />;
        })}
      </Section>

      {/* หมวด 2: ค่าแรงพนักงาน */}
      <Section title="ค่าแรงพนักงาน" total={sumObj(staff) + empTotal}>
        {OPEX_STAFF.fixed.map((it) => {
          const onCh = (v) => setStaff({ ...staff, [it.key]: v });
          if (it.key === 'staff_sub') {
            const sv = Number(staff.staff_sub) || 0;
            return (
              <div key={it.key}>
                <Row label={it.label} value={staff[it.key]} onChange={onCh} />
                {/* หักจากผู้รับ หรือร้านออกภาษีให้ — ตามเงื่อนไขที่ตั้งไว้ในส่วน 50 ทวิ ด้านล่าง */}
                {sv > 0 && (
                  <div style={whtBox}>
                    <div style={{ ...whtRow, background: 'var(--color-surface-2)' }}><span><Icon name="ti-wallet" /> ยอดโอนจริง{subTax.cond === '1' ? '' : ' (ออกภาษีให้ ไม่หักจากยอดนี้)'}</span><strong>{fmt(subTax.paid - subTax.tax)} ฿</strong></div>
                    <div style={{ ...whtRow, background: 'var(--color-surface-2)' }}><span><Icon name="ti-receipt-tax" /> หัก ณ ที่จ่าย 3% ({subTax.cond === '1' ? 'นำส่งสรรพากร' : 'บริษัทออกให้ นำส่งสรรพากรเพิ่ม'})</span><strong>{fmt(subTax.tax)} ฿</strong></div>
                  </div>
                )}
              </div>
            );
          }
          return <Row key={it.key} label={it.label} value={staff[it.key]} onChange={onCh} />;
        })}
        <div style={{ borderTop: '1px dashed var(--border)', margin: '8px 0', paddingTop: 8 }}>
          <div style={{ fontSize: 'var(--fs-sm)', color: 'var(--muted)', marginBottom: 6 }}>พนักงาน</div>
          {employees.map((e, i) => {
            const ps = payslip(e, income);
            const realName = !!fullNameOf(e);
            const hist = groups.find((g) => g.key === rowKeys[i])?.rows || [];
            return (
              <div key={i} style={{ marginBottom: 10 }}>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  <input
                    value={nameOf(e)}
                    onChange={(ev) => setEmp(i, 'label', ev.target.value)}
                    placeholder="ชื่อ/ตำแหน่ง"
                    disabled={realName}
                    title={realName ? 'ดึงมาจากชื่อ-นามสกุลใน "ข้อมูลส่วนตัว" ด้านล่าง — แก้ไขที่นั่น' : undefined}
                    style={realName ? { ...inp, flex: '1 1 140px', background: 'var(--beige)', color: 'var(--muted)', cursor: 'not-allowed' } : { ...inp, flex: '1 1 140px' }}
                  />
                  {/* ต้นทุนบริษัท (เงินเดือน+ค่าตำแหน่ง+คอมฯ+เบี้ยขยัน+สปส.บริษัท) คำนวณสดจากค่าใน
                      "คำนวณเงินเดือน" ด้านล่างเสมอ ไม่ต้องกดปุ่มแยกอีกต่อไป — แก้เงินเดือน/เบี้ยขยัน
                      ที่นั่นแล้วยอดนี้จะอัปเดตตามทันที */}
                  <div
                    title="ต้นทุนบริษัทรวม — คำนวณอัตโนมัติจากเงินเดือน/ค่าตำแหน่ง/คอมมิชชั่น/เบี้ยขยัน/สปส. ที่กรอกใน &quot;คำนวณเงินเดือน&quot; ด้านล่าง"
                    style={{ ...inp, flex: '0 1 140px', background: 'var(--beige)', color: 'var(--coffee)', fontWeight: 700, textAlign: 'right', cursor: 'default' }}
                  >
                    {fmt(ps.companyCost)}
                  </div>
                  <span style={{ fontSize: 'var(--fs-base)', color: 'var(--muted)' }}>฿</span>
                  <button type="button" onClick={() => setEmp(i, 'showSlip', !e.showSlip)} style={btnSlip}>
                    <Icon name="ti-calculator" /> คำนวณเงินเดือน
                  </button>
                  <button type="button" onClick={() => setEmp(i, 'showHistory', !e.showHistory)} style={btnSlip}>
                    <Icon name="ti-history" /> ประวัติ{hist.length ? ` (${hist.length})` : ''}
                  </button>
                  {employees.length > 1 && (
                    <button type="button" onClick={() => removeEmp(i)} style={btnRemove}>ลบ</button>
                  )}
                </div>

                {(e.noSso || ps.refund > 0) && (
                  <div style={{ fontSize: 'var(--fs-sm)', color: 'var(--muted)', marginTop: 4 }}>
                    {e.noSso && <span>ไม่หักประกันสังคม</span>}
                    {e.noSso && ps.refund > 0 && ' · '}
                    {ps.refund > 0 && <span>โอนจริง {fmt(ps.netTransfer)} ฿ (รวมคืนเงินประกัน {fmt(ps.refund)} ฿ — ไม่นับเป็นรายจ่าย)</span>}
                  </div>
                )}

                {e.showSlip && (
                  <div style={slipBox}>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 8, marginBottom: 10 }}>
                      <SlipField label="เงินเดือน" value={e.salary} onChange={(v) => setEmp(i, 'salary', v)} />
                      <SlipField label="ค่าประจำตำแหน่ง" value={e.position} onChange={(v) => setEmp(i, 'position', v)} />
                      <div>
                        <label style={lbl}>Commission (% ยอดขาย)</label>
                        <select value={e.commRate} onChange={(ev) => setEmp(i, 'commRate', ev.target.value)} style={inp}>
                          {COMM_RATES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                        </select>
                      </div>
                      <SlipField label="เบี้ยขยัน" value={e.diligence} onChange={(v) => setEmp(i, 'diligence', v)} />
                      <SlipField label="คืนเงินประกัน (ไม่ใช่ค่าแรง)" value={e.refund} onChange={(v) => setEmp(i, 'refund', v)} />
                    </div>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 'var(--fs-base)', cursor: 'pointer', marginBottom: 10 }}>
                      <input type="checkbox" checked={!!e.noSso} onChange={(ev) => setEmp(i, 'noSso', ev.target.checked)} />
                      ไม่หักประกันสังคม (ยังไม่ได้ขึ้นทะเบียน)
                    </label>

                    {/* รายละเอียดพนักงานสำหรับหนังสือรับรองเงินเดือน — เก็บลงฐานข้อมูลกลาง (ใช้ได้ทุกเครื่อง) */}
                    <div style={detailWrap}>
                      <div style={detailHead}><Icon name="ti-id-badge-2" /> ข้อมูลส่วนตัว</div>
                      <div style={detailGrid}>
                        <SlipField text noDigits disabled={!canEditEmpDetails} label="ชื่อ" value={e.fullname} onChange={(v) => setEmp(i, 'fullname', v)} />
                        <SlipField text noDigits disabled={!canEditEmpDetails} label="นามสกุล" value={e.lastname} onChange={(v) => setEmp(i, 'lastname', v)} />
                        <SlipField text disabled={!canEditEmpDetails} label="ตำแหน่ง" value={e.title} onChange={(v) => setEmp(i, 'title', v)} />
                        <SlipField text onlyDigits disabled={!canEditEmpDetails} label="เลขบัตรประชาชน" value={e.id_card} onChange={(v) => setEmp(i, 'id_card', v)} />
                      </div>
                      <div style={{ marginTop: 10 }}>
                        <SlipField text disabled={!canEditEmpDetails} label="ที่อยู่ (ใช้บนหนังสือรับรอง 50 ทวิ)" value={e.address} onChange={(v) => setEmp(i, 'address', v)} />
                      </div>

                      <div style={{ ...detailHead, marginTop: 12 }}><Icon name="ti-building-bank" /> บัญชีธนาคาร (สำหรับโอนเงินเดือน)</div>
                      <div style={detailGrid}>
                        <SlipField text disabled={!canEditEmpDetails} label="ธนาคาร" value={e.bank_name} onChange={(v) => setEmp(i, 'bank_name', v)} />
                        <SlipField text onlyDigits disabled={!canEditEmpDetails} label="เลขที่บัญชี" value={e.account_no} onChange={(v) => setEmp(i, 'account_no', v)} />
                        <SlipField text noDigits disabled={!canEditEmpDetails} label="ชื่อบัญชี (ถ้าต่างจากชื่อ-สกุล)" value={e.account_holder} onChange={(v) => setEmp(i, 'account_holder', v)} />
                      </div>

                      {canEditEmpDetails ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginTop: 12 }}>
                          <button type="button" onClick={onSaveEmpDetails} style={btnSaveDetail}>
                            <Icon name="ti-device-floppy" /> บันทึกข้อมูลพนักงาน
                          </button>
                          <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--muted)' }}>
                            <Icon name="ti-cloud-check" /> เก็บลงระบบกลาง ใช้ร่วมกันได้ทุกเครื่อง
                          </span>
                        </div>
                      ) : (
                        <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--muted)', marginTop: 12 }}>
                          <Icon name="ti-lock" /> เฉพาะ Admin หรือ Co-Admin แก้ไขข้อมูลพนักงานได้
                        </div>
                      )}
                      {detailMsg && (
                        <div style={{ fontSize: 'var(--fs-sm)', marginTop: 6, color: detailMsg.type === 'ok' ? 'var(--success)' : 'var(--danger)' }}>{detailMsg.text}</div>
                      )}
                    </div>

                    <div style={slipCalc}>
                      <SlipRow label={`รวม Gross (คอมฯ ${fmt(ps.commAmt)})`} value={fmt(ps.gross)} />
                      <SlipRow label={e.noSso ? 'หัก ประกันสังคม (ไม่หัก — ยังไม่ขึ้นทะเบียน)' : 'หัก ประกันสังคม (พนักงาน 5%)'} value={`− ${fmt(ps.ssoEmp)}`} />
                      <SlipRow label="หัก Commission tax 3%" value={`− ${fmt(ps.commTax)}`} />
                      {ps.refund > 0 && <SlipRow label="+ คืนเงินประกัน (ไม่นับเป็นรายจ่าย)" value={`+ ${fmt(ps.refund)}`} color="var(--muted)" />}
                      <SlipRow label="โอนให้พนักงาน" value={fmt(ps.netTransfer)} strong />
                      <SlipRow label="+ ประกันสังคม (บริษัท 5%)" value={`+ ${fmt(ps.ssoCo)}`} color="var(--muted)" />
                      <SlipRow label="รวมค่าใช้จ่ายบริษัท" value={fmt(ps.companyCost)} strong />
                    </div>
                    <p className="muted" style={{ fontSize: 'var(--fs-xs)', marginTop: 6 }}>
                      <Icon name="ti-refresh" /> ยอดรวมค่าใช้จ่ายบริษัทด้านบนจะถูกใช้เป็นยอดค่าดำเนินการของพนักงานคนนี้โดยอัตโนมัติเมื่อบันทึก
                    </p>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                      <button type="button" onClick={() => {
                        if (monthsAgo(monthLabel) > 6 && !isAdmin) {
                          setMsg({ text: 'พิมพ์หนังสือรับรองย้อนหลังเกิน 6 เดือน ต้องเป็น admin เท่านั้น', type: 'err' });
                          return;
                        }
                        printSlip({ ...e, label: nameOf(e) }, ps, monthLabel, bizInfo);
                      }} style={btnSlip}>
                        <Icon name="ti-printer" /> พิมพ์หนังสือรับรองเงินเดือน
                      </button>
                    </div>
                    {income <= 0 && <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--muted)', marginTop: 6 }}>* คอมมิชชั่นคำนวณจากยอดขายเดือนนี้ (ยังไม่มีข้อมูลขาย)</div>}
                  </div>
                )}

                {e.showHistory && (
                  <PayHistory
                    hist={hist}
                    empNoOf={(year) => employeeNo(groups, rowKeys[i], year)}
                    employee={{ ...e, label: nameOf(e) }}
                    bizInfo={bizInfo}
                    isAdmin={isAdmin}
                    onMsg={setMsg}
                  />
                )}
              </div>
            );
          })}
          <button type="button" onClick={addEmp} style={btnAdd}>+ เพิ่มพนักงาน</button>
          {others.length > 0 && (
            <div style={{ borderTop: '1px solid var(--border)', marginTop: 12, paddingTop: 10 }}>
              <div style={{ fontSize: 'var(--fs-sm)', color: 'var(--muted)', marginBottom: 6 }}>พนักงานคนอื่นที่เคยได้รับเงิน (ไม่อยู่ในรายชื่อเดือนนี้)</div>
              {others.map((g) => (
                <OtherEmployee
                  key={g.key}
                  group={g}
                  detail={findPerson(empDetails, g.key)}
                  empNoOf={(year) => employeeNo(groups, g.key, year)}
                  bizInfo={bizInfo}
                  isAdmin={isAdmin}
                  canEdit={canEditEmpDetails}
                  onMsg={setMsg}
                />
              ))}
            </div>
          )}
        </div>
      </Section>

      {/* หมวด 3: ภาษีและอื่นๆ */}
      <Section title="ภาษีและอื่นๆ" total={sumObj(tax)}>
        {OPEX_TAX.items.map((it) => (
          <div key={it.key}>
            <Row label={it.label} value={tax[it.key]} onChange={(v) => setTax({ ...tax, [it.key]: v })} />
            {it.key === 'vat' && income > 0 && (
              <div style={hintBox}>
                <span>VAT จากยอดขาย ({fmt(income)} × 7%) = <strong>{fmt(Math.round(income * 0.07 * 100) / 100)} ฿</strong></span>
                <button type="button" style={btnMini} onClick={() => setTax({ ...tax, vat: String(Math.round(income * 0.07 * 100) / 100) })}>
                  ใช้ค่านี้
                </button>
              </div>
            )}
          </div>
        ))}
      </Section>

      {/* สรุปยอดนำส่งหน่วยงาน (สำหรับสำนักงานบัญชี) */}
      {(remitSSO > 0 || remitWHT > 0 || vatAmt > 0) && (
        <div style={{ ...card, borderColor: 'var(--taupe)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
            <Icon name="ti-file-invoice" style={{ color: 'var(--taupe-dark)' }} />
            <h2 style={{ margin: 0, fontSize: 'var(--fs-lg)' }}>สรุปยอดนำส่งหน่วยงาน (สำหรับสำนักงานบัญชี)</h2>
          </div>
          <div style={slipCalc}>
            <SlipRow label="ประกันสังคม (สปส.1-10) — พนักงาน + บริษัท" value={fmt(remitSSO)} strong />
            <SlipRow label={`ภาษีหัก ณ ที่จ่าย (ภ.ง.ด.) รวม`} value={fmt(remitWHT)} strong />
            <SlipRow label="• ค่าเช่า 5%" value={fmt(rentWht)} color="var(--muted)" />
            <SlipRow label="• พนักงานแทน 3%" value={fmt(staffSubWht)} color="var(--muted)" />
            <SlipRow label="• คอมมิชชั่น 3%" value={fmt(commWht)} color="var(--muted)" />
            <SlipRow label="ภาษีมูลค่าเพิ่ม (ภ.พ.30)" value={fmt(vatAmt)} strong />
          </div>
          <p style={{ fontSize: 'var(--fs-xs)', color: 'var(--muted)', marginTop: 8 }}>
            * นำส่งประกันสังคมภายในวันที่ 15 · ภาษีหัก ณ ที่จ่าย (ภ.ง.ด.) ภายในวันที่ 7 ของเดือนถัดไป
          </p>
        </div>
      )}

      {/* รวม + บันทึก */}
      <div style={{ ...card, background: 'var(--color-tint)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <div style={{ fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>ยอดรวมค่าดำเนินการทั้งหมด</div>
          <div style={{ fontSize: 26, fontWeight: 700, color: 'var(--money-expense)' }}>{fmt(grand)} ฿</div>
        </div>
        {canSave && (
          <button type="submit" style={btnSave} disabled={isPending}>
            {isPending ? 'กำลังบันทึก...' : 'บันทึกค่าดำเนินการ'}
          </button>
        )}
      </div>

      {canSave && (
      <p style={{ fontSize: 'var(--fs-sm)', color: 'var(--muted)', marginTop: 4 }}>
        เว้นว่าง = ไม่บันทึกช่องนั้น · บันทึกซ้ำเดือนเดิม = อัปเดตทับ
      </p>
      )}

      {msg && (
        <div style={{ marginTop: 8, color: msg.type === 'ok' ? 'var(--color-success)' : 'var(--color-danger)', fontSize: 'var(--fs-md)' }}>{msg.text}</div>
      )}
      </fieldset>
    </form>
  );
}

function Section({ title, total, children }) {
  return (
    <div style={card}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <h2 style={{ margin: 0, fontSize: 'var(--fs-lg)' }}>{title}</h2>
        <span style={{ fontSize: 'var(--fs-base)', color: 'var(--muted)' }}>รวม <strong style={{ color: 'var(--money-expense)' }}>{fmt(total)} ฿</strong></span>
      </div>
      {children}
    </div>
  );
}

function Row({ label, value, onChange, placeholder }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10, flexWrap: 'wrap' }}>
      <label style={{ flex: '1 1 160px', fontSize: 'var(--fs-md)' }}>{label}</label>
      <NumberInput value={value} onChange={onChange} placeholder={placeholder != null ? String(placeholder) : '0'} style={{ ...inp, flex: '0 1 160px' }} />
      <span style={{ fontSize: 'var(--fs-base)', color: 'var(--muted)', width: 12 }}>฿</span>
    </div>
  );
}

// noDigits: กันตัวเลขในช่องชื่อคนจริงๆ (ชื่อ/นามสกุล/ชื่อบัญชี)
// digitsOnly: กันตัวอักษรในช่องที่เป็นตัวเลขล้วนแต่ห้ามตัด leading zero (เลขบัตร ปชช./เลขบัญชี)
function SlipField({ label, value, onChange, text, disabled, noDigits, onlyDigits }) {
  const clean = (v) => {
    if (noDigits) return stripDigits(v);
    if (onlyDigits) return digitsOnly(v);
    return v;
  };
  const style = disabled ? { ...inp, background: 'var(--beige)', color: 'var(--muted)', cursor: 'not-allowed' } : inp;
  return (
    <div>
      <label style={lbl}>{label}</label>
      {text ? (
        <input
          type="text"
          inputMode={onlyDigits ? 'numeric' : undefined}
          value={value}
          onChange={(e) => onChange(clean(e.target.value))}
          placeholder=""
          disabled={disabled}
          style={style}
        />
      ) : (
        <NumberInput value={value} onChange={onChange} placeholder="0" disabled={disabled} style={style} />
      )}
    </div>
  );
}

function SlipRow({ label, value, color, strong }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: strong ? '7px 0' : '2px 0', borderTop: strong ? '1px solid var(--border)' : 'none', fontWeight: strong ? 700 : 400 }}>
      <span style={{ color: color || (strong ? 'var(--coffee)' : 'var(--muted)') }}>{label}</span>
      <strong style={{ color: color || (strong ? 'var(--coffee)' : 'var(--text)'), fontWeight: strong ? 700 : 600 }}>{value} ฿</strong>
    </div>
  );
}

// คนที่มีประวัติจ่ายเงินแต่ไม่อยู่ในแถวของเดือนนี้ (ลาออก/ย้าย) — ยังต้องพิมพ์สลิปย้อนหลังและ 50 ทวิ ได้
function OtherEmployee({ group, detail, empNoOf, bizInfo, isAdmin, canEdit, onMsg }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const named = !group.key.startsWith('slot:');
  const [d, setD] = useState(() => {
    const base = detail || (named ? splitName(group.label) : {});
    return Object.fromEntries(EMP_DETAIL_FIELDS.map((f) => [f, base[f] || '']));
  });
  const set = (k, v) => setD((s) => ({ ...s, [k]: v }));
  async function onSave() {
    setBusy(true);
    try {
      const res = await saveEmpDetails({ former: { [group.key]: { ...d, label: fullNameOf(d) || group.label } } });
      onMsg({ text: res.message, type: res.status === 'ok' ? 'ok' : 'err' });
      if (res.status === 'ok') router.refresh();
    } finally { setBusy(false); }
  }
  return (
    <div style={{ marginBottom: 8 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <span style={{ flex: '1 1 140px' }}>{group.label}</span>
        <button type="button" onClick={() => setOpen(!open)} style={btnSlip}><Icon name="ti-history" /> ประวัติ ({group.rows.length})</button>
      </div>
      {open && named && (
        <div style={{ ...detailWrap, marginTop: 8 }}>
          <div style={detailGrid}>
            <SlipField text disabled={!canEdit} label="ตำแหน่ง" value={d.title} onChange={(v) => set('title', v)} />
            <SlipField text onlyDigits disabled={!canEdit} label="เลขบัตรประชาชน" value={d.id_card} onChange={(v) => set('id_card', v)} />
            <SlipField text disabled={!canEdit} label="ธนาคาร" value={d.bank_name} onChange={(v) => set('bank_name', v)} />
            <SlipField text onlyDigits disabled={!canEdit} label="เลขที่บัญชี" value={d.account_no} onChange={(v) => set('account_no', v)} />
          </div>
          <div style={{ marginTop: 10 }}>
            <SlipField text disabled={!canEdit} label="ที่อยู่ (ใช้บนหนังสือรับรอง 50 ทวิ)" value={d.address} onChange={(v) => set('address', v)} />
          </div>
          {canEdit && <button type="button" onClick={onSave} disabled={busy} style={{ ...btnSaveDetail, marginTop: 12 }}><Icon name="ti-device-floppy" /> บันทึกข้อมูลพนักงาน</button>}
        </div>
      )}
      {open && <PayHistory hist={group.rows} empNoOf={empNoOf} employee={{ ...d, label: group.label }} bizInfo={bizInfo} isAdmin={isAdmin} onMsg={onMsg} />}
    </div>
  );
}

// ประวัติการจ่ายเงินพนักงาน — บันทึกอัตโนมัติทุกครั้งที่กดบันทึกค่าดำเนินการ (upsert ตามเดือน)
function PayHistory({ hist, employee, bizInfo, isAdmin, onMsg, empNoOf }) {
  if (!hist.length) {
    return (
      <div style={{ ...slipBox, textAlign: 'center', color: 'var(--muted)', fontSize: 'var(--fs-sm)' }}>
        ยังไม่มีประวัติการจ่ายเงิน — บันทึกค่าดำเนินการอย่างน้อย 1 เดือนก่อน
      </div>
    );
  }
  const totalNet = hist.reduce((s, r) => s + (r.netTransfer || 0), 0);
  const totalCost = hist.reduce((s, r) => s + (r.companyCost || 0), 0);
  const avgNet = totalNet / hist.length;

  function onReprint(r) {
    if (monthsAgo(r.month) > 6 && !isAdmin) {
      onMsg({ text: 'พิมพ์หนังสือรับรองย้อนหลังเกิน 6 เดือน ต้องเป็น admin เท่านั้น', type: 'err' });
      return;
    }
    // ใช้รายละเอียดตัวบุคคลปัจจุบัน (ชื่อ/ธนาคาร) + ตัวเลขเงินเดือน/สรุปจากประวัติเดือนนั้น
    printSlip(
      { ...employee, label: r.label, salary: r.salary, position: r.position, diligence: r.diligence, noSso: !!r.noSso },
      r,
      r.month,
      bizInfo
    );
  }

  // 50 ทวิ ประจำปีของพนักงาน — เงินได้ 40(1) รวมทั้งปี ลงข้อ 1 ของแบบ (ฟอร์มเดียวกับค่าเช่า)
  const years = [...new Set(hist.map((r) => String(r.month || '').split('/')[1]).filter(Boolean))].sort().reverse();
  function onPrintYear(year) {
    const biz = bizInfo || {};
    const name = [employee.fullname, employee.lastname].filter(Boolean).join(' ').trim();
    const missing = [];
    if (!String(biz.name || '').trim()) missing.push('ชื่อผู้จ่ายเงิน (ตั้งค่าร้าน)');
    if (String(biz.tax_id || '').replace(/\D/g, '').length !== 13) missing.push('เลขผู้เสียภาษี 13 หลักของร้าน (ตั้งค่าร้าน)');
    if (!String(biz.address || '').trim()) missing.push('ที่อยู่ร้าน (ตั้งค่าร้าน)');
    if (!name) missing.push('ชื่อ-นามสกุลพนักงาน');
    if (String(employee.id_card || '').length !== 13) missing.push('เลขบัตรประชาชน 13 หลักของพนักงาน');
    if (!String(employee.address || '').trim()) missing.push('ที่อยู่พนักงาน');
    if (missing.length) { onMsg({ text: `ยังพิมพ์ 50 ทวิ ของ ${employee.label} ไม่ได้ — ขาด: ${missing.join(' · ')} (กรอกในข้อมูลส่วนตัว แล้วกดบันทึกข้อมูลพนักงาน)`, type: 'err' }); return; }
    const sum = summarizeEmployeeYear(hist, year);
    const empNo = empNoOf(year);
    const be = String(Number(year) + 543);
    const today = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const html = form50Html({
      title: `50 ทวิ ${name} ปี ${be}`,
      docs: [{
        bookNo: be,
        docNo: `1ก/${String(empNo).padStart(2, '0')}`,
        payer: { name: biz.name, taxId: biz.tax_id, address: biz.address },
        payee: { name, taxId: employee.id_card, address: employee.address },
        pnd: '1', seq: String(empNo),
        row: 1, dateText: be, paid: sum.income, tax: sum.tax, sso: sum.sso, cond: '1',
        issueDateText: new Date(`${today}T00:00:00`).toLocaleDateString('th-TH', { year: 'numeric', month: 'long', day: 'numeric' }),
      }],
    });
    const w = window.open('', '_blank', 'width=820,height=960');
    if (!w) { onMsg({ text: 'เบราว์เซอร์บล็อกป๊อปอัป — โปรดอนุญาต', type: 'err' }); return; }
    w.document.write(html); w.document.close(); w.focus();
    setTimeout(() => w.print(), 400);
  }

  return (
    <div style={slipBox}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10, fontSize: 'var(--fs-sm)' }}>
        {years.map((y) => {
          const sum = summarizeEmployeeYear(hist, y);
          return (
            <button key={y} type="button" onClick={() => onPrintYear(y)} style={btnMini} title={`เงินได้ ${fmt(sum.income)} · ภาษีที่หัก ${fmt(sum.tax)} · ประกันสังคม ${fmt(sum.sso)}`}>
              <Icon name="ti-file-invoice" /> พิมพ์ 50 ทวิ ปี {Number(y) + 543} ({sum.months.length} เดือน)
            </button>
          );
        })}
        <span style={{ color: 'var(--muted)' }}>รวมจากเดือนที่บันทึกในระบบเท่านั้น — เทียบกับ ภ.ง.ด.1ก ก่อนส่งให้พนักงาน</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: 8, marginBottom: 10, fontSize: 'var(--fs-sm)' }}>
        <div><div className="muted" style={{ color: 'var(--muted)' }}>จำนวนเดือน</div><strong>{hist.length} เดือน</strong></div>
        <div><div className="muted" style={{ color: 'var(--muted)' }}>รวมโอนพนักงาน</div><strong>{fmt(totalNet)} ฿</strong></div>
        <div><div className="muted" style={{ color: 'var(--muted)' }}>เฉลี่ย/เดือน</div><strong>{fmt(avgNet)} ฿</strong></div>
        <div><div className="muted" style={{ color: 'var(--muted)' }}>รวมต้นทุนบริษัท</div><strong>{fmt(totalCost)} ฿</strong></div>
      </div>
      <div style={{ display: 'grid', gap: 6 }}>
        {hist.map((r) => (
          <div key={`${r.month}-${r.savedAt || ''}`} style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', borderTop: '1px solid var(--border)', paddingTop: 6, fontSize: 'var(--fs-sm)' }}>
            <strong style={{ minWidth: 60 }}>{thaiMonth(r.month)}</strong>
            <span style={{ color: 'var(--muted)' }}>โอน {fmt(r.netTransfer)} ฿ · ต้นทุน {fmt(r.companyCost)} ฿</span>
            <button type="button" onClick={() => onReprint(r)} style={{ ...btnMini, marginLeft: 'auto' }}>
              <Icon name="ti-printer" /> พิมพ์ซ้ำ
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

const card = { border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', padding: 16, background: 'var(--surface)', marginBottom: 12 };
const lbl = { display: 'block', fontSize: 'var(--fs-sm)', color: 'var(--muted)', marginBottom: 4 };
const inp = { width: '100%', padding: '10px 12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', fontSize: 'var(--fs-md)' };
const btnRemove = { border: 0, background: 'var(--color-danger-bg)', color: 'var(--danger)', borderRadius: 'var(--radius-md)', padding: '6px 12px', fontSize: 'var(--fs-sm)', cursor: 'pointer' };
const btnAdd = { border: '1px dashed var(--border)', background: 'var(--surface)', color: 'var(--coffee)', borderRadius: 'var(--radius-md)', padding: '8px', width: '100%', fontSize: 'var(--fs-base)', cursor: 'pointer', fontWeight: 600 };
const btnSave = { border: 0, borderRadius: 'var(--radius-md)', padding: '12px 22px', fontSize: 'var(--fs-lg)', fontWeight: 700, background: 'var(--coffee)', color: 'var(--color-on-primary)', cursor: 'pointer' };
const whtBox = { border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', overflow: 'hidden', margin: '-2px 0 12px', fontSize: 'var(--fs-sm)' };
const whtRow = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '7px 11px', fontWeight: 600 };
const hintBox = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', background: 'var(--beige)', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', padding: '8px 11px', margin: '-2px 0 12px', fontSize: 'var(--fs-sm)', color: 'var(--muted)' };
const btnMini = { border: '1px solid var(--taupe)', background: 'var(--surface)', color: 'var(--taupe-dark)', borderRadius: 'var(--radius-md)', padding: '5px 12px', fontSize: 'var(--fs-sm)', cursor: 'pointer', fontWeight: 600 };
const btnSlip = { border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--taupe-dark)', borderRadius: 'var(--radius-md)', padding: '6px 10px', fontSize: 'var(--fs-sm)', cursor: 'pointer', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4 };
const slipBox = { border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', background: 'var(--beige)', padding: 12, marginTop: 8 };
const slipCalc = { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', padding: '10px 12px', fontSize: 'var(--fs-base)' };
const detailWrap = { border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', background: 'var(--surface)', padding: 12, marginBottom: 10 };
const detailHead = { display: 'flex', alignItems: 'center', gap: 6, fontSize: 'var(--fs-sm)', fontWeight: 700, color: 'var(--taupe-dark)', textTransform: 'uppercase', letterSpacing: '0.03em', marginBottom: 8 };
const detailGrid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 };
const btnSaveDetail = { border: 0, background: 'var(--coffee)', color: 'var(--color-on-primary)', borderRadius: 'var(--radius-md)', padding: '9px 16px', fontSize: 'var(--fs-base)', cursor: 'pointer', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6 };
