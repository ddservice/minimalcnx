// ประวัติจ่ายเงินแยกตามคน — ช่องพนักงานเปลี่ยนคนได้ เงินของคนเก่าห้ามไปออกชื่อคนใหม่
import test from 'node:test';
import assert from 'node:assert/strict';
import { aliasResolver, employeeNo, entryKey, findPerson, groupHistory, lastPaidBefore, mergeEmpDetails, personKey, splitName } from '../lib/employee-history.js';
import { summarizeEmployeeYear, whtForMonth, whtTerms } from '../lib/wht.js';

const row = (month, label, gross, x = {}) => ({ month, label, gross, netTransfer: gross, companyCost: gross, commTax: 0, ssoEmp: 0, ...x });
const HIST = {
  emp1: [row('10/2026', 'นายหนึ่ง ใจดี', 18671), row('07/2026', 'นายหนึ่ง ใจดี', 14500), row('09/2026', 'นายหนึ่ง ใจดี', 17584)],
  emp2: [row('10/2026', 'นางสาวสาม  มาใหม่', 12000), row('08/2026', 'น.ส.สอง ลาออก', 14745, { ssoEmp: 600 }), row('09/2026', 'นางสาวสอง ลาออก', 5600, { ssoEmp: 280 })],
  emp3: [row('10/2026', 'นายสี่ ล่าสุด', 6000), row('09/2026', 'นางสาวสาม มาใหม่', 2800), row('07/2026', 'นางสาวสาม มาใหม่', 0), row('06/2026', 'พนักงานคนที่ 3', 0)],
};
const DETAILS = {
  emp1: { fullname: 'นายหนึ่ง', lastname: 'ใจดี', id_card: '1' },
  emp2: { fullname: 'นางสาวสาม ', lastname: 'มาใหม่', id_card: '3' },
  emp3: { fullname: 'นายสี่', lastname: 'ล่าสุด', id_card: '4' },
};
const by = (groups, name) => groups.find((g) => g.key === personKey(name));

test('คีย์ชื่อ: คำนำหน้าและช่องว่างไม่ทำให้เป็นคนละคน ชื่อช่องทั่วไปไม่ใช่คน', () => {
  assert.equal(personKey('น.ส.สอง  ลาออก'), personKey('นางสาวสอง ลาออก'));
  assert.notEqual(personKey('นายสอง ลาออก'), personKey('นายสาม ลาออก'));
  ['', null, 'พนักงานคนที่ 3', 'emp2'].forEach((x) => assert.equal(personKey(x), ''));
  assert.deepEqual(splitName('นางสาวสอง ลาออก'), { fullname: 'นางสาวสอง', lastname: 'ลาออก' });
});

test('รวมประวัติรายคนข้ามช่อง: เปลี่ยนคนในช่องแล้วยอดไม่ปนกัน', () => {
  const g = groupHistory(HIST, DETAILS);
  assert.equal(g.length, 4);
  const sum = (n) => summarizeEmployeeYear(by(g, n).rows, '2026');
  assert.deepEqual(sum('สาม มาใหม่'), { months: ['09/2026', '10/2026'], income: 14800, tax: 0, sso: 0 });
  assert.deepEqual(sum('สอง ลาออก'), { months: ['08/2026', '09/2026'], income: 20345, tax: 0, sso: 880 });
  assert.equal(sum('สี่ ล่าสุด').income, 6000);
  assert.deepEqual(by(g, 'หนึ่ง ใจดี').rows.map((r) => r.month), ['10/2026', '09/2026', '07/2026']);
  const total = (rows) => rows.reduce((a, r) => a + r.gross, 0);
  assert.equal(g.reduce((a, x) => a + total(x.rows), 0), Object.values(HIST).reduce((a, r) => a + total(r), 0));
});

test('คนเดียวกันเดือนเดียวกันอยู่สองช่อง นับครั้งเดียวจากรายการล่าสุด', () => {
  const g = groupHistory({ emp1: [row('01/2026', 'นายก ข', 100, { savedAt: '2026-01-01' })], emp2: [row('01/2026', 'นายก ข', 200, { savedAt: '2026-01-02' })] }, {});
  assert.deepEqual(g.map((x) => x.rows.map((r) => r.gross)), [[200]]);
});

test('จ่ายเงินโดยยังไม่ใส่ชื่อจริง ผูกกับช่อง ไม่ยกให้คนที่มาทีหลัง', () => {
  const g = groupHistory({ emp3: [row('05/2026', 'พนักงานคนที่ 3', 500), row('06/2026', 'นายสี่ ล่าสุด', 700)] }, DETAILS);
  assert.equal(by(g, 'สี่ ล่าสุด').rows.length, 1);
  assert.ok(g.some((x) => x.key === 'slot:emp3'));
  assert.equal(entryKey({ label: '' }, 'emp3'), 'slot:emp3');
});

test('ค่าตั้งต้นของเดือนใหม่มาจากเดือนก่อนหน้าที่บันทึกจริง ไม่ใช่เดือนที่เปิดดูล่าสุด', () => {
  const rows = [{ month: '12/2025', salary: 12000 }, { month: '09/2026', salary: 13000 }, { month: '10/2026', salary: 14000 }, { month: '01/2027', salary: 15000 }];
  assert.equal(lastPaidBefore(rows, '12/2026').salary, 14000);
  assert.equal(lastPaidBefore(rows, '01/2026').salary, 12000);
  assert.equal(lastPaidBefore(rows, '02/2027').salary, 15000);
  assert.equal(lastPaidBefore(rows, '11/2025').salary, 15000);
  assert.equal(lastPaidBefore([], '11/2025'), null);
});

test('ลำดับพนักงานบน 50 ทวิ ไม่ซ้ำกัน เรียงตามเดือนแรกที่จ่าย', () => {
  const g = groupHistory(HIST, DETAILS);
  assert.deepEqual(['หนึ่ง ใจดี', 'สอง ลาออก', 'สาม มาใหม่', 'สี่ ล่าสุด'].map((n) => employeeNo(g, personKey(n), '2026')), [1, 2, 3, 4]);
});

test('เปลี่ยนคนในช่อง: ข้อมูลคนเก่าถูกเก็บไว้ ไม่หาย และกลับมาทำงานได้', () => {
  const next = mergeEmpDetails(DETAILS, { slots: { ...DETAILS, emp3: { fullname: 'นายห้า', lastname: 'คนใหม่', id_card: '5' } } });
  assert.equal(findPerson(next, personKey('นายสี่ ล่าสุด')).id_card, '4');
  assert.equal(next.emp3.id_card, '5');
  const back = mergeEmpDetails(next, { slots: { emp1: next.emp1, emp2: next.emp2, emp3: { fullname: 'นายสี่', lastname: 'ล่าสุด' } } });
  assert.equal(back.emp3.id_card, '4');
  assert.deepEqual(Object.keys(back.former), [personKey('นายห้า คนใหม่')]);
});

test('แก้ตัวสะกดชื่อของคนเดิม (เลขบัตรเดียวกัน) ประวัติเก่ายังตามมา', () => {
  const next = mergeEmpDetails(DETAILS, { slots: { ...DETAILS, emp1: { ...DETAILS.emp1, lastname: 'ใจดีย์' } } });
  assert.equal(next.former, undefined);
  assert.equal(aliasResolver(next)(personKey('นายหนึ่ง ใจดี')), personKey('นายหนึ่ง ใจดีย์'));
  assert.equal(by(groupHistory(HIST, next), 'นายหนึ่ง ใจดีย์').rows.length, 3);
});

test('พิมพ์ชื่อคนใหม่ทับโดยลืมแก้เลขบัตร ไม่ถือเป็นคนเดียวกัน', () => {
  const next = mergeEmpDetails(DETAILS, { slots: { ...DETAILS, emp1: { ...DETAILS.emp1, fullname: 'นายห้า', lastname: 'คนใหม่' } } });
  assert.equal(aliasResolver(next)(personKey('นายหนึ่ง ใจดี')), personKey('นายหนึ่ง ใจดี'));
  assert.ok(next.former[personKey('นายหนึ่ง ใจดี')]);
});

test('บันทึกขณะดูเดือนเก่า: ช่องปัจจุบันคงเดิม ข้อมูลลงคนเก่า', () => {
  const key = personKey('นางสาวสอง ลาออก');
  const next = mergeEmpDetails(DETAILS, { slots: { emp1: DETAILS.emp1, emp3: DETAILS.emp3 }, keep: ['emp2'], former: { [key]: { fullname: 'นางสาวสอง', lastname: 'ลาออก', id_card: '2' } } });
  assert.equal(next.emp2.id_card, '3');
  assert.equal(next.former[key].id_card, '2');
  const only = mergeEmpDetails(next, { former: { [key]: { ...next.former[key], address: 'บ้าน' } } });
  assert.equal(only.former[key].address, 'บ้าน');
  assert.equal(only.emp1.id_card, '1');
});

test('คนที่ย้ายช่องไม่ถูกย้ายไปเป็นพนักงานเดิม', () => {
  const next = mergeEmpDetails(DETAILS, { slots: { emp1: DETAILS.emp2, emp2: DETAILS.emp3 } });
  assert.deepEqual(Object.keys(next.former), [personKey('นายหนึ่ง ใจดี')]);
});

test('ภาษีในรายงานใช้เงื่อนไขเดียวกับ 50 ทวิ รวมเงื่อนไขเฉพาะเดือน', () => {
  const terms = whtTerms({ rent: { pnd: '4', cond: '1', conds: { '01/2026': '3' }, taxid: 'x' }, staff_sub: { cond: '2' } });
  assert.ok(!JSON.stringify(terms).includes('taxid'));
  assert.deepEqual(whtForMonth('rent', 5000, terms, '10/2026'), { paid: 5000, tax: 250, cond: '1', pnd: '4' });
  assert.deepEqual(whtForMonth('rent', 5000, terms, '01/2026'), { paid: 5250, tax: 262.5, cond: '3', pnd: '4' });
  assert.deepEqual(whtForMonth('staff_sub', 1000, terms, '10/2026'), { paid: 1030.93, tax: 30.93, cond: '2', pnd: '4' });
  assert.equal(whtForMonth('rent', 5000, undefined, '10/2026').tax, 250);
});
