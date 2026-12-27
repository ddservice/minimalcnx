import BarChart from '../../components/bar-chart';
import { thaiMonth, thaiMonthShort } from '../../lib/format';

// กำไร/ขาดทุนรายเดือน — ขาดทุนสีแดง เดือนที่ข้อมูลยังไม่ครบสีจาง เดือนที่ไม่มีข้อมูลเว้นช่องไว้
export default function ProfitChart({ data }) {
  const items = (data || []).map((d) => ({
    key: d.label,
    name: thaiMonth(d.label),
    tick: thaiMonthShort(d.label, false),
    value: d.hasData ? d.profit : null,
    muted: d.hasData && !d.complete,
    note: d.hasData && !d.complete ? (d.gaps.length ? 'ข้อมูลยังไม่ครบ' : 'เดือนยังไม่จบ') : '',
  }));
  return <BarChart tone="profit" title="กำไรรายเดือน" items={items} summary={items.some((d) => d.muted) ? 'สีจาง = ข้อมูลยังไม่ครบ' : ''} />;
}
