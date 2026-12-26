import { fmtMoney } from '../../lib/format';

// สัดส่วนรายจ่าย — categorical 4 หมวด (stacked bar) สีจาก --chart-1..4
// สีใกล้กันในบางจอ จึงมีชื่อหมวด + % กำกับเสมอ
// อ่านข้อมูลอย่างเดียว ไม่แก้ DB
const SEGMENTS = [
  { key: 'mat', label: 'วัตถุดิบ', color: 'var(--chart-1)' },
  { key: 'bak', label: 'ขนม', color: 'var(--chart-2)' },
  { key: 'misc', label: 'จิปาถะ', color: 'var(--chart-3)' },
  { key: 'opex', label: 'ค่าดำเนินการ', color: 'var(--chart-4)' },
];

export default function ExpenseChart({ mat, bak, misc, opex }) {
  const vals = { mat, bak, misc, opex };
  const total = SEGMENTS.reduce((a, s) => a + Number(vals[s.key] || 0), 0);
  if (total <= 0) return null;

  const parts = SEGMENTS.map((s) => {
    const v = Number(vals[s.key] || 0);
    return { ...s, v, pct: (v / total) * 100 };
  }).filter((p) => p.v > 0);

  return (
    <div className="card">
      <div className="card-head"><h2>สัดส่วนรายจ่าย</h2></div>
      <div className="card-body">

      {/* stacked bar — gap 2px ระหว่าง segment, */}
      <div style={{ display: 'flex', gap: 2, height: 20 }}>
        {parts.map((p) => (
          <div key={p.key} style={{ width: `${p.pct}%`, background: p.color }} title={`${p.label} — ${fmtMoney(p.v)} ฿ (${p.pct.toFixed(1)}%)`} />
        ))}
      </div>

      {/* legend + direct labels (identity = swatch, ตัวเลข = ink token) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '6px 32px', marginTop: 12 }}>
        {parts.map((p) => (
          <div key={p.key} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 'var(--fs-base)' }}>
            <span style={{ width: 12, height: 12, background: p.color, flexShrink: 0 }} />
            <span style={{ color: 'var(--text)' }}>{p.label}</span>
            <span style={{ marginLeft: 'auto', color: 'var(--muted)', fontVariantNumeric: 'tabular-nums' }}>
              {fmtMoney(p.v)} ฿ · {p.pct.toFixed(1)}%
            </span>
          </div>
        ))}
      </div>
      </div>
    </div>
  );
}
