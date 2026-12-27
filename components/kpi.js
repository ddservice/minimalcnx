// ช่องตัวเลขสรุป 1 ช่อง ใช้ใน <div className="kpis"> หรือ .fin
// tone: 'income' | 'expense' | 'good' (กำไร) | 'bad' (ขาดทุน/ผิดปกติ) | 'warn' (ข้อมูลยังไม่ครบ) — ค่าอื่นไม่ต้องใส่สี
// delta: { text, tone: 'good'|'bad'|'flat' } — บรรทัดเทียบช่วงก่อนหน้า (ไม่ส่ง = ไม่แสดง)
export default function Kpi({ label, value, sub, tone, delta, className = '' }) {
  return (
    <div className={`kpi ${className}`.trim()}>
      <div className="kpi-label">{label}</div>
      <div className={`kpi-val${tone ? ` ${tone}` : ''}`}>{value}</div>
      {sub ? <div className="kpi-sub">{sub}</div> : null}
      {delta ? <div className={`kpi-delta ${delta.tone}`}>{delta.text}</div> : null}
    </div>
  );
}
