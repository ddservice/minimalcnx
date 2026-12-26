import BarChart from '../../components/bar-chart';
import { fmtMoney, thaiDate } from '../../lib/format';

// ยอดขายสุทธิรายวัน — วันที่ยังไม่กรอกเว้นช่องไว้ ไม่ดึงแท่งมาชิดกันจนดูเหมือนข้อมูลครบ
export default function RevenueChart({ sales }) {
  const byDate = new Map((sales || []).map((s) => [String(s.date).slice(0, 10), Number(s.net_revenue || 0)]));
  if (!byDate.size) return null;

  const last = [...byDate.keys()].sort().at(-1);
  const items = Array.from({ length: Number(last.slice(8, 10)) }, (_, i) => {
    const day = i + 1;
    const date = `${last.slice(0, 8)}${String(day).padStart(2, '0')}`;
    return { key: date, name: thaiDate(date, false), tick: day === 1 || day % 5 === 0 ? day : '', value: byDate.has(date) ? byDate.get(date) : null };
  });
  const total = [...byDate.values()].reduce((a, v) => a + v, 0);
  return <BarChart title="ยอดขายสุทธิรายวัน" items={items} summary={`เฉลี่ยวันละ ${fmtMoney(Math.round(total / byDate.size))} บาท`} />;
}
