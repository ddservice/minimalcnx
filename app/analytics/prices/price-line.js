'use client';
import { useState } from 'react';
import { fmtMoney, thaiDate } from '../../../lib/format';

const day = (iso) => Date.parse(iso) / 864e5;

// กราฟราคาของสินค้าเดียว: ราคาคงที่จนกว่าจะซื้อครั้งถัดไป (เส้นขั้นบันได) จุด = ซื้อจริง 1 ครั้ง
// จุดขอบแดง = ราคาที่ควรตรวจกับบิล ไม่ลากเส้นผ่าน เพราะไม่ใช่ราคาขึ้นลงจริง
export default function PriceLine({ name, points }) {
  const [active, setActive] = useState(null);
  const prices = points.map((p) => p.price);
  const lo = Math.min(...prices);
  const hi = Math.max(...prices);
  // เผื่อบนล่างอย่างน้อย 5% ของราคา ราคาขยับนิดเดียวจะได้ไม่ดูเหมือนพุ่ง
  const pad = Math.max((hi - lo) * 0.15, hi * 0.05);
  const [min, max] = [Math.max(0, lo - pad), hi + pad];
  const t0 = day(points[0].date);
  const span = day(points[points.length - 1].date) - t0;
  const x = (p) => (span ? ((day(p.date) - t0) / span) * 100 : 50);
  const y = (v) => ((max - v) / (max - min)) * 100;

  const path = points.filter((p) => !p.flag)
    .map((p, i) => (i ? `H${x(p).toFixed(2)}V${y(p.price).toFixed(2)}` : `M${x(p).toFixed(2)} ${y(p.price).toFixed(2)}`)).join('');
  const ticks = hi - lo > hi * 0.005 ? [hi, lo] : [hi];
  const sel = points[active ?? points.length - 1];

  function pick(e) {
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * 100;
    const py = ((e.clientY - box.top) / box.height) * 100;
    // ใกล้แนวนอนก่อน แนวตั้งใช้ตัดสินเมื่อซื้อหลายครั้งในวันเดียว
    let best = 0;
    let bestD = Infinity;
    points.forEach((p, i) => {
      const d = Math.abs(x(p) - px) + Math.abs(y(p.price) - py) * 0.01;
      if (d < bestD) { best = i; bestD = d; }
    });
    setActive(best);
  }

  return (
    <div className="pline">
      <div className="pline-read" aria-live="polite">
        {thaiDate(sel.date)} <strong>{fmtMoney(sel.price)} บาท</strong>{sel.unit ? ` / ${sel.unit}` : ''}
        {sel.flag ? ` ควรตรวจกับบิล ปกติ ${fmtMoney(sel.usual)} บาท` : ''}
      </div>
      <div className="pline-y" aria-hidden="true">{ticks.map((v) => <span key={v} style={{ top: `${y(v)}%` }}>{fmtMoney(v)}</span>)}</div>
      <div className="pline-plot" role="img" aria-label={`กราฟราคา ${name}`} onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setActive(null)}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {ticks.map((v) => <line key={v} x1="0" x2="100" y1={y(v)} y2={y(v)} vectorEffect="non-scaling-stroke" />)}
          <path d={path} vectorEffect="non-scaling-stroke" />
        </svg>
        {points.map((p, i) => (
          <span key={p.id ?? i} className={`pline-dot${p.flag ? ' flag' : ''}${active === i ? ' on' : ''}`} style={{ left: `${x(p)}%`, top: `${y(p.price)}%` }} />
        ))}
      </div>
      <div className="pline-x" aria-hidden="true">
        <span>{thaiDate(points[0].date)}</span>
        {span > 0 && <span>{thaiDate(points[points.length - 1].date)}</span>}
      </div>
    </div>
  );
}
