'use client';
import { useState } from 'react';
import { fmtMoney } from '../lib/format';

// กราฟแท่งชุดเดียว รองรับค่าติดลบ — แตะ/ชี้แท่งแล้วอ่านค่าที่หัวกราฟ (ไม่มี tooltip ลอยบังแท่งบนมือถือ)
// tone: 'income' (น้ำเงิน) | 'profit' (เขียว/แดง)
// items: [{ key, name, tick, value (null = ไม่มีข้อมูล), muted, note }]
export default function BarChart({ title, items, summary, tone = 'income' }) {
  const [active, setActive] = useState(null);
  if (!items?.length) return null;

  const values = items.map((d) => Number(d.value) || 0);
  const max = Math.max(...values, 0);
  const min = Math.min(...values, 0);
  const span = max - min || 1;
  const sel = items.find((d) => d.key === active);
  const read = sel
    ? `${sel.name}  ${sel.value == null ? 'ไม่มีข้อมูล' : `${fmtMoney(sel.value)} บาท`}${sel.note ? ` (${sel.note})` : ''}`
    : summary;

  return (
    <div className="card">
      <div className="card-head"><h2>{title}</h2><span className="bars-read" aria-live="polite">{read}</span></div>
      <div className="card-body">
        <div className={`bars ${tone}`} role="img" aria-label={`กราฟ${title}`} onPointerLeave={() => setActive(null)}>
          {items.map((d) => {
            const v = Number(d.value) || 0;
            const bar = <div className={`bars-bar${v < 0 ? ' bad' : d.muted ? ' muted' : ''}`} style={{ height: `${v >= 0 ? (max ? (v / max) * 100 : 0) : (v / min) * 100}%` }} />;
            return (
              <div key={d.key} className={`bars-col${active === d.key ? ' on' : ''}`}
                onPointerEnter={() => setActive(d.key)} onPointerDown={() => setActive(d.key)}>
                <div className="bars-up" style={{ height: `${(max / span) * 100}%` }}>{v >= 0 && bar}</div>
                {min < 0 && <div className="bars-down" style={{ height: `${(-min / span) * 100}%` }}>{v < 0 && bar}</div>}
              </div>
            );
          })}
        </div>
        <div className="bars-ticks" aria-hidden="true">{items.map((d) => <span key={d.key}>{d.tick}</span>)}</div>
      </div>
    </div>
  );
}
