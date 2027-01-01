'use client';

import { useState } from 'react';
import Icon from '../../../components/icon';
import DataTable from '../../../components/data-table';
import NumberInput from '../../../components/number-input';
import { fmtMoney, stripDigits } from '../../../lib/format';
import { saveShareAction, deleteShareAction } from './actions';
import { useSave } from './use-save';

const EMPTY = { name: '', capital: '', note: '' };

/** rows = ผลจาก splitByShare() → { id, name, capital, note, percent, amount } */
export default function FundShares({ rows, payout }) {
  const { run, busy, msg, setMsg } = useSave();
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const total = rows.reduce((a, r) => a + Math.round(r.capital * 100), 0) / 100;

  function openForm(r) {
    setEditingId(r?.id || null);
    setForm(r ? { name: r.name, capital: String(r.capital), note: r.note || '' } : EMPTY);
    setMsg(null);
    setOpen(true);
  }
  const close = () => { setOpen(false); setEditingId(null); };
  const onSubmit = (e) => { e.preventDefault(); run(() => saveShareAction(editingId, form), close); };
  const onDelete = (r) => {
    if (window.confirm(`ลบหุ้นส่วน "${r.name}" เงินลงหุ้น ${fmtMoney(r.capital)} บาท? สัดส่วนของคนที่เหลือจะเปลี่ยน`)) {
      run(() => deleteShareAction(r.id), () => { if (editingId === r.id) close(); });
    }
  };

  const columns = [
    { key: 'name', label: 'หุ้นส่วน', render: (r) => (
      <div>
        <div style={{ fontWeight: 600 }}>{r.name}</div>
        {r.note && <div className="muted" style={{ fontSize: 'var(--fs-sm)' }}>{r.note}</div>}
      </div>
    ) },
    { key: 'capital', label: 'เงินลงหุ้น (บาท)', align: 'right', render: (r) => fmtMoney(r.capital) },
    { key: 'percent', label: 'สัดส่วน', align: 'right', render: (r) => `${r.percent.toFixed(2).replace(/\.?0+$/, '')}%` },
    { key: 'amount', label: 'แบ่งกำไรได้ (บาท)', align: 'right', render: (r) => <strong>{payout == null ? '—' : fmtMoney(r.amount)}</strong> },
    { key: 'act', label: '', align: 'right', render: (r) => (
      <span style={{ display: 'inline-flex', gap: 6 }}>
        <button type="button" className="btn btn-ghost" style={small} disabled={busy} onClick={() => openForm(r)}>แก้ไข</button>
        <button type="button" className="btn btn-ghost" style={small} disabled={busy} onClick={() => onDelete(r)} aria-label={`ลบหุ้นส่วน ${r.name}`}><Icon name="ti-trash" /></button>
      </span>
    ) },
  ];

  return (
    <div className="card" id="fund-shares">
      <div className="card-head" style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <h2>หุ้นส่วนและสัดส่วน</h2>
        {!open && <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => openForm(null)}><Icon name="ti-plus" /> เพิ่มหุ้นส่วน</button>}
      </div>
      <div className="card-body">
        {msg && <p role="status" style={{ margin: '0 0 12px', color: msg.ok ? 'var(--success)' : 'var(--danger)' }}>{msg.text}</p>}
        {open && (
          <form onSubmit={onSubmit} style={{ marginBottom: 20, paddingBottom: 20, borderBottom: '1px solid var(--color-border)' }}>
            <div style={grid}>
              <label style={lbl}>ชื่อหุ้นส่วน
                <input className="input" required maxLength={100} value={form.name} onChange={(e) => set('name', stripDigits(e.target.value))} />
              </label>
              <label style={lbl}>เงินลงหุ้น (บาท)
                <NumberInput className="input" required value={form.capital} onChange={(v) => set('capital', v)} />
              </label>
              <label style={lbl}>หมายเหตุ
                <input className="input" maxLength={500} value={form.note} onChange={(e) => set('note', e.target.value)} placeholder="เช่น ชื่อตามทะเบียน" />
              </label>
            </div>
            <div style={{ marginTop: 12, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button type="submit" className="btn btn-coffee" disabled={busy}>{busy ? 'กำลังบันทึก...' : 'บันทึก'}</button>
              <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => { close(); setMsg(null); }}>ยกเลิก</button>
            </div>
          </form>
        )}
        <DataTable columns={columns} rows={rows} rowKey={(r) => r.id} emptyText="ยังไม่ได้ตั้งหุ้นส่วน เพิ่มชื่อและเงินลงหุ้นตามหนังสือรับรอง" />
        {rows.length > 0 && (
          <p className="muted" style={{ fontSize: 'var(--fs-sm)', margin: '12px 0 0' }}>
            เงินลงหุ้นรวม {fmtMoney(total)} บาท ถ้ามีการโอนหุ้น ให้แก้ชื่อในแถวเดิมหลังจดทะเบียนแล้ว
          </p>
        )}
      </div>
    </div>
  );
}

const grid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 };
const lbl = { display: 'block', fontSize: 'var(--fs-sm)', color: 'var(--muted)' };
const small = { padding: '5px 12px', fontSize: 'var(--fs-sm)' };
