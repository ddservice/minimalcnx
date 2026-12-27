'use client';
import Link from 'next/link';
import { useState } from 'react';
import DataTable from '../../../components/data-table';
import { fmtMoney, thaiDate } from '../../../lib/format';
import PriceLine from './price-line';

const TABS = [
  { key: 'up', label: 'ขึ้น' },
  { key: 'down', label: 'ลง' },
  { key: 'same', label: 'คงที่' },
  { key: 'all', label: 'ทั้งหมด' },
];
const pct = (n) => `${Math.abs(n).toLocaleString('th-TH', { maximumFractionDigits: 1 })}%`;

export default function PriceBoard({ items, months, canOpenExpenses }) {
  const count = (key) => (key === 'all' ? items : items.filter((i) => i.status === key)).length;
  const [tab, setTab] = useState(TABS.find((t) => count(t.key))?.key || 'all');
  const [q, setQ] = useState('');
  const needle = q.trim().toLowerCase();
  // items เรียงตามยอดซื้อมาแล้ว ของที่กระทบเงินมากสุดจึงอยู่บนเสมอ · ค้นหา = หาจากทุกสินค้า ไม่จำกัดแท็บ
  const inTab = (key) => items.filter((i) => key === 'all' || i.status === key);
  const list = needle
    ? items.filter((i) => i.name.toLowerCase().includes(needle) || i.supplier.toLowerCase().includes(needle))
    : inTab(tab);
  const [open, setOpen] = useState(() => list[0]?.name ?? null);
  const checks = items
    .flatMap((i) => i.points.filter((p) => p.flag).map((p) => ({ ...p, name: i.name })))
    .sort((a, b) => b.date.localeCompare(a.date));

  if (!items.length) {
    return <div className="card"><div className="card-body"><p className="muted" style={{ margin: 0 }}>ยังไม่มีรายจ่ายวัตถุดิบหรือขนมใน {months} เดือนนี้</p></div></div>;
  }

  return (
    <>
      <div className="price-tools">
        <div className="price-tabs" role="group" aria-label="กรองตามราคา">
          {TABS.map((t) => (
            <button key={t.key} type="button" aria-pressed={!needle && tab === t.key} className={`link-btn${!needle && tab === t.key ? ' on' : ''}`}
              onClick={() => { setTab(t.key); setQ(''); setOpen(inTab(t.key)[0]?.name ?? null); }}>{t.label} {count(t.key)}</button>
          ))}
        </div>
        <input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาสินค้าหรือผู้ขาย" aria-label="ค้นหาสินค้าหรือผู้ขาย" />
      </div>

      <div className="card">
        {list.length ? list.map((i) => (
          <div key={i.name} className="price-item">
            <button type="button" className="price-row" aria-expanded={open === i.name} onClick={() => setOpen(open === i.name ? null : i.name)}>
              <span><strong>{i.name}</strong></span>
              <span><strong>{fmtMoney(i.last)}</strong></span>
              <span><small>{i.supplier || 'ไม่ระบุผู้ขาย'} ซื้อล่าสุด {thaiDate(i.lastDate, false)}</small></span>
              <Change item={i} />
            </button>
            {open === i.name && <Detail item={i} />}
          </div>
        )) : <div className="card-body"><p className="muted" style={{ margin: 0 }}>{needle ? 'ไม่พบสินค้าที่ค้นหา' : 'ไม่มีสินค้าในกลุ่มนี้'}</p></div>}
      </div>

      {checks.length > 0 && (
        <div className="card">
          <div className="card-head"><h2>ราคาที่ควรตรวจกับบิล ({checks.length})</h2></div>
          <div className="card-body">
            <DataTable
              rowKey={(r) => r.id}
              rows={checks}
              columns={[
                { key: 'date', label: 'วันที่', render: (r) => canOpenExpenses ? <Link className="price-date" href={`/expenses?date=${r.date}`}>{thaiDate(r.date)}</Link> : thaiDate(r.date) },
                { key: 'name', label: 'รายการ' },
                { key: 'price', label: 'ที่ลงไว้', align: 'right', render: (r) => fmtMoney(r.price) },
                { key: 'usual', label: 'ราคาปกติ', align: 'right', render: (r) => fmtMoney(r.usual) },
                { key: 'flag', label: 'ข้อสังเกต', render: (r) => r.flag === 'spike' ? 'ต่างครั้งเดียวแล้วกลับมาเท่าเดิม' : r.price < r.usual ? 'ต่างเท่า VAT 7% อาจลืมติ๊ก VAT' : 'ต่างเท่า VAT 7% อาจรวม VAT เกิน' },
              ]}
            />
          </div>
        </div>
      )}

      <p className="muted" style={{ fontSize: 'var(--fs-sm)' }}>ราคาที่จ่ายจริงต่อหน่วย รวม VAT ถ้ามี เทียบการซื้อครั้งแรกกับครั้งล่าสุดใน {months} เดือนนี้</p>
    </>
  );
}

function Change({ item }) {
  if (item.status === 'up') return <span className="price-up">▲ ขึ้น {pct(item.change)}</span>;
  if (item.status === 'down') return <span className="price-down">▼ ลง {pct(item.change)}</span>;
  return <span><small>{item.status === 'once' ? (item.unitChanged ? 'หน่วยนับเปลี่ยน' : 'ซื้อครั้งเดียว') : 'คงที่'}</small></span>;
}

function Detail({ item }) {
  const note = [
    item.since && `จาก ${fmtMoney(item.first)} เป็น ${fmtMoney(item.last)} บาท ราคาล่าสุดเริ่ม ${thaiDate(item.since)}`,
    item.unitChanged && 'หน่วยนับหรือขนาดน่าจะเปลี่ยน จึงเทียบเฉพาะช่วงล่าสุด',
  ].filter(Boolean).join(' · ');
  return (
    <div className="price-detail">
      {note && <p>{note}</p>}
      <PriceLine name={item.name} points={item.points} />
      <details>
        <summary>รายการซื้อ {item.points.length} ครั้ง</summary>
        <DataTable
          rowKey={(r) => r.id}
          rows={[...item.points].reverse()}
          columns={[
            { key: 'date', label: 'วันที่', render: (r) => thaiDate(r.date) },
            { key: 'supplier', label: 'ผู้ขาย' },
            { key: 'quantity', label: 'จำนวน', align: 'right', render: (r) => `${r.quantity.toLocaleString('th-TH')} ${r.unit}` },
            { key: 'price', label: 'ราคาต่อหน่วย', align: 'right', render: (r) => fmtMoney(r.price) },
          ]}
        />
      </details>
    </div>
  );
}
