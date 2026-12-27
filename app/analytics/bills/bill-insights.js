'use client';
import { useState } from 'react';
import BarChart from '../../../components/bar-chart';
import DataTable from '../../../components/data-table';
import Kpi from '../../../components/kpi';
import { fmtMoney, thaiDate } from '../../../lib/format';

const DAYS = ['จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์', 'อาทิตย์'];
const SHORT = ['จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.', 'อา.'];
const CHANNELS = [['all', 'ทั้งหมด'], ['front', 'หน้าร้าน'], ['lineman', 'LINE MAN']];
const CATEGORY = { COFFEE: 'กาแฟ', HOT: 'เมนูร้อน', TEA: 'ชา', MATCHA: 'มัทฉะ', 'NON COFFEE': 'ไม่มีกาแฟ', 'DUO SET': 'ชุด Duo', BAKERY: 'ขนม' };
const SLOW = 2; // ขายน้อยกว่านี้ต่อสัปดาห์ = เมนูขายน้อย
const one = (n) => n.toLocaleString('th-TH', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const whole = (n) => fmtMoney(Math.round(n));
const time = (h) => `${String(h).padStart(2, '0')}.00`;

export default function BillInsights({ byChannel }) {
  const [channel, setChannel] = useState('all');
  const [view, setView] = useState('top');
  const [all, setAll] = useState(false);
  const a = byChannel[channel];
  const slow = a.menus.filter((m) => m.perWeek < SLOW).sort((x, y) => x.perWeek - y.perWeek);
  const menus = view === 'top' ? a.menus : slow;
  const rows = all ? menus : menus.slice(0, 15);
  const peak = Math.max(...a.heat.flatMap((r) => r.cells.map((c) => c || 0)), 1);
  const bestHour = [...a.hours].sort((x, y) => y.cups - x.cups)[0];
  const pick = (v) => { setView(v); setAll(false); };

  return (
    <>
      <div className="price-tabs bills-tabs">
        {CHANNELS.map(([k, label]) => (
          <button key={k} type="button" className={`link-btn${channel === k ? ' on' : ''}`} aria-pressed={channel === k} onClick={() => { setChannel(k); setAll(false); }}>{label}</button>
        ))}
      </div>

      {!a.bills ? <p className="muted">ไม่มีบิลช่องทางนี้ในไฟล์</p> : (
        <>
          <div className="kpis">
            <Kpi label="ยอดในบิล (บาท)" value={fmtMoney(a.net)} sub={`วันละ ${whole(a.net / a.days)} บาท`} tone="income" />
            <Kpi label="ยอดต่อบิล (บาท)" value={one(a.perBill)} sub={`${fmtMoney(a.bills)} บิล`} />
            <Kpi label="บิลที่ซื้อแก้วเดียว" value={`${one(a.oneCup)}%`} sub="ของบิลที่มีเครื่องดื่ม" />
            <Kpi label="บิลที่มีขนม" value={`${one(a.withBakery)}%`} sub="ของบิลทั้งหมด" />
          </div>

          <div className="card">
            <div className="card-head"><h2>แก้วเฉลี่ยต่อชั่วโมง แยกตามวัน</h2>{bestHour && <span className="bars-read">ขายมากสุดช่วง {time(bestHour.hour)} น. เฉลี่ย {one(bestHour.cups)} แก้ว</span>}</div>
            <div className="card-body">
              <table className="heat">
                <thead><tr><th scope="col">เวลา</th>{SHORT.map((d, i) => <th key={d} scope="col" abbr={DAYS[i]}>{d}</th>)}</tr></thead>
                <tbody>
                  {a.heat.map((r) => (
                    <tr key={r.hour}>
                      <th scope="row">{time(r.hour)}</th>
                      {r.cells.map((c, i) => {
                        const p = Math.round(((c || 0) / peak) * 100);
                        return <td key={i} className={p > 82 ? 'deep' : undefined} style={{ '--p': `${p}%` }}>{c == null ? '-' : one(c)}</td>;
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="muted bills-note">ช่องเข้มคือช่วงที่ขายมาก ใช้ดูว่าควรจัดคนเพิ่มช่วงไหน</p>
            </div>
          </div>

          <BarChart title="ยอดเฉลี่ยตามวันในสัปดาห์" summary="บาทต่อวัน"
            items={a.weekdays.map((d) => ({ key: d.w, name: `วัน${DAYS[d.w]}`, tick: SHORT[d.w], value: d.net == null ? null : Math.round(d.net), note: `${one(d.cups)} แก้ว บิลละ ${one(d.perBill)} บาท` }))} />
          <BarChart title="ยอดเฉลี่ยตามช่วงเวลา" summary="บาทต่อวัน"
            items={a.hours.map((h) => ({ key: h.hour, name: `${time(h.hour)} น.`, tick: h.hour, value: Math.round(h.net), note: `${one(h.cups)} แก้ว ${one(h.bills)} บิล` }))} />

          <div className="card">
            <div className="card-head"><h2>เมนู</h2></div>
            <div className="card-body">
              <div className="price-tabs bills-tabs">
                <button type="button" className={`link-btn${view === 'top' ? ' on' : ''}`} aria-pressed={view === 'top'} onClick={() => pick('top')}>ขายดี</button>
                <button type="button" className={`link-btn${view === 'slow' ? ' on' : ''}`} aria-pressed={view === 'slow'} onClick={() => pick('slow')}>ขายน้อย {slow.length}</button>
              </div>
              <DataTable
                compact
                rowKey={(r) => r.key}
                emptyText="ไม่มีเมนูที่ขายน้อย"
                columns={[
                  { key: 'menu', label: 'เมนู', render: (r) => <span>{r.menu} <small className="muted">{CATEGORY[r.category] || r.category}</small></span> },
                  { key: 'qty', label: 'จำนวน', align: 'right', render: (r) => fmtMoney(r.qty) },
                  { key: 'perWeek', label: 'ต่อสัปดาห์', align: 'right', render: (r) => one(r.perWeek) },
                  { key: 'net', label: 'ยอดขาย (บาท)', align: 'right', render: (r) => fmtMoney(r.net) },
                  view === 'top'
                    ? { key: 'share', label: 'สัดส่วน', align: 'right', render: (r) => `${one(r.share)}%` }
                    : { key: 'last', label: 'ขายล่าสุด', align: 'right', render: (r) => thaiDate(r.last) },
                ]}
                rows={rows}
              />
              {menus.length > 15 && <button type="button" className="link-btn bills-more" onClick={() => setAll(!all)}>{all ? 'ย่อรายการ' : `ดูทั้งหมด ${menus.length} เมนู`}</button>}
              {view === 'slow' && <p className="muted bills-note">ขายน้อยกว่า {SLOW} ชิ้นต่อสัปดาห์ นับจากวันแรกที่เริ่มขายในไฟล์</p>}
            </div>
          </div>
        </>
      )}
    </>
  );
}
