'use client';
import { useState } from 'react';
import Link from 'next/link';
import DataTable from '../../../components/data-table';
import Kpi from '../../../components/kpi';
import { fmtMoney, thaiDate } from '../../../lib/format';
import { NEAR } from '../../../lib/pos-bills';

const baht = (n) => fmtMoney(Math.round(n));

// ลำดับ = ความสำคัญของปุ่มกรอง
const KINDS = {
  wrongday: { label: 'ลงผิดวัน', say: (v) => `ยอดที่บันทึกตรงกับบิลวันที่ ${thaiDate(v)}` },
  shift: { label: 'ยอดสลับวัน', say: (v) => `น่าจะมียอดหรือแก้วฟรีราว ${baht(v.baht)} บาท สลับกับวันที่ ${thaiDate(v.date)}` },
  missing: { label: 'ยังไม่บันทึก', say: (v) => `มีบิล ${baht(v)} บาท แต่ยังไม่บันทึกยอด` },
  nobill: { label: 'ไม่มีบิล', say: () => 'มียอดที่บันทึก แต่ไม่มีบิลในไฟล์' },
  over: { label: 'บันทึกเกินบิล', say: (v) => `ที่บันทึกสูงกว่าบิลประมาณ ${baht(v)} บาท หลังคิดแก้วฟรีแล้ว` },
  short: { label: 'บันทึกขาด', say: (v) => `ที่บันทึกต่ำกว่าบิลประมาณ ${baht(v)} บาท หลังหักแก้วฟรีแล้ว` },
  lineman: { label: 'LINE MAN ไม่ตรง', say: (v) => `LINE MAN ${v > 0 ? 'ขาด' : 'เกิน'} ${baht(Math.abs(v))} บาท` },
  free: { label: 'แก้วฟรียังไม่ลง', say: (v) => `น่าจะมีแก้วฟรีประมาณ ${v} แก้วที่ยังไม่ได้ลง` },
};
const SERIOUS = new Set(['wrongday', 'shift', 'missing', 'over', 'short', 'nobill', 'lineman']);

export default function DayCheck({ days, canOpenSales }) {
  const [filter, setFilter] = useState('issues');
  const listed = days.filter((d) => d.bill || d.rec);
  const count = {};
  for (const d of listed) for (const i of d.issues) count[i.kind] = (count[i.kind] || 0) + 1;
  const bad = listed.filter((d) => d.issues.length);
  const rows = filter === 'all' ? listed : filter === 'issues' ? bad : listed.filter((d) => d.issues.some((i) => i.kind === filter));
  const tabs = [['issues', 'ที่ต้องดู', bad.length], ...Object.keys(KINDS).filter((k) => count[k]).map((k) => [k, KINDS[k].label, count[k]]), ['all', 'ทุกวัน', listed.length]];
  const estFree = listed.reduce((a, d) => a + d.issues.reduce((b, i) => b + (i.kind === 'free' ? i.value : 0), 0), 0);

  return (
    <>
      <div className="kpis">
        <Kpi label="ตรงกัน" value={listed.length - bad.length} sub={`จาก ${listed.length} วัน`} tone="good" />
        <Kpi label="ต้องดู" value={bad.length} sub="วัน" tone={bad.length ? 'warn' : undefined} />
        <Kpi label="แก้วฟรีที่น่าจะยังไม่ลง" value={estFree} sub="แก้ว โดยประมาณ" />
      </div>
      <div className="card">
        <div className="card-head"><h2>เทียบบิลกับยอดที่บันทึก</h2></div>
        <div className="card-body">
          <div className="price-tabs bills-tabs">
            {tabs.map(([k, label, n]) => (
              <button key={k} type="button" className={`link-btn${filter === k ? ' on' : ''}`} aria-pressed={filter === k} onClick={() => setFilter(k)}>{label} {n}</button>
            ))}
          </div>
          <DataTable
            rowKey={(r) => r.date}
            emptyText="ไม่มีวันที่ต้องดู ยอดที่บันทึกตรงกับบิลทุกวัน"
            columns={[
              { key: 'date', label: 'วันที่', render: (r) => (canOpenSales ? <Link className="bills-date" href={`/sales?date=${r.date}`}>{thaiDate(r.date)}</Link> : thaiDate(r.date)) },
              { key: 'bill', label: 'บิลหน้าร้าน', align: 'right', render: (r) => (r.bill ? fmtMoney(r.bill.front) : '-') },
              { key: 'rec', label: 'ที่บันทึก', align: 'right', render: (r) => (r.rec ? fmtMoney(r.rec.front) : '-') },
              { key: 'free', label: 'แก้วฟรี', align: 'right', render: (r) => (r.rec ? r.rec.free : '-') },
              { key: 'result', label: 'ผลตรวจ', render: (r) => (
                <span className="bills-result">
                  {r.issues.length
                    ? r.issues.map((i) => <span key={i.kind} className={SERIOUS.has(i.kind) ? 'bad' : 'warn'}>{KINDS[i.kind].say(i.value)}</span>)
                    : <span className="good">ตรงกัน</span>}
                </span>
              ) },
            ]}
            rows={rows}
          />
          <p className="muted bills-note">แก้วฟรีถูกคีย์ใน POS เต็มราคา บิลหน้าร้านจึงควรสูงกว่ายอดที่บันทึกตามจำนวนแก้วฟรี ต่างไม่เกิน {NEAR} บาทนับว่าตรงกัน ไฟล์นี้ไม่มียอด Shopee และ Grab</p>
        </div>
      </div>
    </>
  );
}
