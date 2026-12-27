'use client';
import { useMemo, useRef, useState } from 'react';
import DataAlert from '../../../components/data-alert';
import { parseBills, checkDays, analyseBills } from '../../../lib/pos-bills';
import { thaiDate } from '../../../lib/format';
import { loadRecordedSales } from './actions';
import DayCheck from './day-check';
import BillInsights from './bill-insights';

async function readGrid(file) {
  if (!/\.xlsx$/i.test(file.name)) throw new Error('ใช้ไฟล์ .xlsx ที่ดาวน์โหลดจาก Wongnai');
  if (file.size > 40 * 1024 * 1024) throw new Error('ไฟล์ใหญ่เกิน 40 MB แยกช่วงวันที่ให้สั้นลง');
  const ExcelJS = await import('exceljs');
  const wb = new (ExcelJS.default || ExcelJS).Workbook();
  try { await wb.xlsx.load(await file.arrayBuffer()); } catch { throw new Error('เปิดไฟล์ไม่ได้ ลองดาวน์โหลดจาก Wongnai ใหม่'); }
  const grid = [];
  wb.worksheets[0]?.eachRow((row) => grid.push((row.values || []).slice(1)));
  return grid;
}

export default function BillsClient({ canOpenSales }) {
  const [state, setState] = useState({});
  const [tab, setTab] = useState('days');
  const [busy, setBusy] = useState(false);
  const input = useRef(null);

  async function onFile(e) {
    const file = e.target.files?.[0];
    e.target.value = ''; // เลือกไฟล์เดิมซ้ำได้
    if (!file || busy) return;
    setBusy(true);
    try {
      const parsed = parseBills(await readGrid(file));
      const res = await loadRecordedSales(parsed.from, parsed.to);
      setState({ parsed, days: res.status === 'ok' ? checkDays(parsed, res.sales) : null, warn: res.status === 'ok' ? null : res.message });
    } catch (err) {
      setState({ error: err?.message || 'อ่านไฟล์ไม่ได้' });
    } finally { setBusy(false); }
  }

  const { parsed, days, warn, error } = state;
  const bad = useMemo(() => (days || []).filter((d) => d.issues.length).length, [days]);
  const byChannel = useMemo(() => parsed && Object.fromEntries(['all', 'front', 'lineman'].map((c) => [c, analyseBills(parsed, c)])), [parsed]);

  return (
    <>
      <div className="card bills-file">
        <div className="card-body">
          <div>
            <strong>{parsed ? `บิล ${thaiDate(parsed.from)} ถึง ${thaiDate(parsed.to)}` : 'เลือกไฟล์รายละเอียดบิลจาก Wongnai'}</strong>
            <p className="muted">อ่านไฟล์ในเครื่องนี้เท่านั้น ไม่เก็บไฟล์และไม่อ่านชื่อหรือเบอร์ลูกค้า</p>
          </div>
          <button type="button" className={parsed ? 'link-btn' : 'btn btn-coffee'} disabled={busy} onClick={() => input.current?.click()}>
            {busy ? 'กำลังอ่านไฟล์' : parsed ? 'เปลี่ยนไฟล์' : 'เลือกไฟล์'}
          </button>
          <input ref={input} type="file" accept=".xlsx" hidden aria-label="ไฟล์รายละเอียดบิล" onChange={onFile} />
        </div>
      </div>

      {error && <DataAlert title={error} role="alert" />}
      {warn && <DataAlert title={warn} role="alert"><p>ดูการวิเคราะห์ได้ แต่ยังตรวจยอดรายวันไม่ได้</p></DataAlert>}
      {parsed?.fixedDate && <DataAlert title={`บิลบางส่วนในไฟล์ไม่มีวันที่ จึงนับเป็นวันที่ ${thaiDate(parsed.fixedDate)}`}><p>เป็นวันเดียวในช่วงนี้ที่ยอดหน้าร้านหายไปเกินครึ่ง</p></DataAlert>}
      {parsed?.undated && <DataAlert title={`มี ${parsed.undated.rows} รายการที่ไฟล์ไม่ระบุวันที่ รวม ${parsed.undated.net.toLocaleString('th-TH')} บาท`}><p>ระบุวันให้ไม่ได้ จึงไม่รวมในหน้านี้</p></DataAlert>}

      {parsed && (
        <>
          <div className="price-tabs bills-tabs">
            <button type="button" className={`link-btn${tab === 'days' ? ' on' : ''}`} aria-pressed={tab === 'days'} onClick={() => setTab('days')}>ตรวจยอดรายวัน{days ? ` (${bad})` : ''}</button>
            <button type="button" className={`link-btn${tab === 'sales' ? ' on' : ''}`} aria-pressed={tab === 'sales'} onClick={() => setTab('sales')}>เมนูและช่วงเวลา</button>
          </div>
          {tab === 'days'
            ? days && <DayCheck days={days} canOpenSales={canOpenSales} />
            : <BillInsights byChannel={byChannel} />}
        </>
      )}
    </>
  );
}
