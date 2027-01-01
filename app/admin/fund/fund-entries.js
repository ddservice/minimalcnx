'use client';

import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import Icon from '../../../components/icon';
import DataTable from '../../../components/data-table';
import DateField from '../../../components/date-field';
import NumberInput from '../../../components/number-input';
import { fmtMoney, thaiDate, stripDigits } from '../../../lib/format';
import { FUND_KINDS, kindLabel } from '../../../lib/partner-fund';
import { saveFundEntryAction, deleteFundEntryAction } from './actions';

const HINT = {
  balance: 'ยอดในบัญชีร้านรวมเงินสด หลังหักเงินที่จ่ายออกในวันนั้นแล้ว นับสิ้นเดือนจะเทียบได้ตรงที่สุด',
  payout: 'เงินที่แบ่งให้หุ้นส่วนนอกเหนือจากเงินเดือน',
  capital_return: 'เงินร้านที่คืนให้คนออกค่าเปิดร้าน',
  topup: 'เงินที่หุ้นส่วนใส่เข้าร้านหลังเปิดร้าน',
  reserve: 'ใช้แทนยอดที่ระบบคำนวณ รายการล่าสุดมีผล',
};

export default function FundEntries({ rows, today }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const thisYear = Number(today.slice(0, 4));
  const empty = { kind: 'balance', entry_date: today, amount: '', profit_year: String(thisYear - 1), partner: '', note: '' };
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(empty);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const formRef = useRef(null);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const moves = ['payout', 'capital_return', 'topup'].includes(form.kind);

  function openForm(r) {
    setEditingId(r?.id || null);
    setForm(r ? { kind: r.kind, entry_date: String(r.entry_date).slice(0, 10), amount: String(r.amount), profit_year: String(r.profit_year || thisYear - 1), partner: r.partner || '', note: r.note || '' } : empty);
    setMsg(null);
    setOpen(true);
    setTimeout(() => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 0);
  }
  const close = () => { setOpen(false); setEditingId(null); };

  async function run(action, onOk) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setMsg(null);
    try {
      const res = await action();
      setMsg({ text: res.message, ok: res.status === 'ok' });
      if (res.status === 'ok') {
        onOk?.();
        startTransition(() => router.refresh());
      }
    } catch {
      setMsg({ text: 'เชื่อมต่อไม่สำเร็จ กรุณาลองใหม่ ข้อมูลที่กรอกยังอยู่', ok: false });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }
  const onSubmit = (e) => { e.preventDefault(); run(() => saveFundEntryAction(editingId, form), close); };
  const onDelete = (r) => {
    if (window.confirm(`ลบ "${kindLabel(r.kind)}" วันที่ ${thaiDate(r.entry_date)} ยอด ${fmtMoney(r.amount)} บาท?`)) {
      run(() => deleteFundEntryAction(r.id), () => { if (editingId === r.id) close(); });
    }
  };

  const columns = [
    { key: 'entry_date', label: 'วันที่', render: (r) => thaiDate(r.entry_date) },
    { key: 'kind', label: 'รายการ', render: (r) => (
      <div>
        <div style={{ fontWeight: 600 }}>{kindLabel(r.kind)}{r.profit_year ? ` ปี ${r.profit_year + 543}` : ''}</div>
        <div className="muted" style={{ fontSize: 'var(--fs-sm)' }}>{[r.partner, r.note].filter(Boolean).join(', ')}</div>
      </div>
    ) },
    { key: 'amount', label: 'จำนวน (บาท)', align: 'right', render: (r) => <strong>{fmtMoney(r.amount)}</strong> },
    { key: 'act', label: '', align: 'right', render: (r) => (
      <span style={{ display: 'inline-flex', gap: 6 }}>
        <button type="button" className="btn btn-ghost" style={small} disabled={busy} onClick={() => openForm(r)}>แก้ไข</button>
        <button type="button" className="btn btn-ghost" style={small} disabled={busy} onClick={() => onDelete(r)} aria-label={`ลบ${kindLabel(r.kind)} ${thaiDate(r.entry_date)}`}><Icon name="ti-trash" /></button>
      </span>
    ) },
  ];

  return (
    <div className="card" id="fund-entries">
      <div className="card-head" style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <h2>ยอดเงินจริงและเงินเข้าออกของหุ้นส่วน</h2>
        {!open && <button type="button" className="btn btn-coffee" disabled={busy} onClick={() => openForm(null)}><Icon name="ti-plus" /> เพิ่มรายการ</button>}
      </div>
      <div className="card-body">
        {msg && <p role="status" style={{ margin: '0 0 12px', color: msg.ok ? 'var(--success)' : 'var(--danger)' }}>{msg.text}</p>}
        {open && (
          <form ref={formRef} onSubmit={onSubmit} style={{ marginBottom: 20, paddingBottom: 20, borderBottom: '1px solid var(--color-border)' }}>
            <div style={grid}>
              <label style={lbl}>ประเภท
                <select className="input" value={form.kind} onChange={(e) => set('kind', e.target.value)}>
                  {FUND_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
                </select>
              </label>
              <div>
                <span style={lbl}>วันที่</span>
                <DateField value={form.entry_date} onChange={(v) => set('entry_date', v)} max={today} />
              </div>
              <label style={lbl}>จำนวนเงิน (บาท)
                <NumberInput className="input" required value={form.amount} onChange={(v) => set('amount', v)} />
              </label>
              {form.kind === 'payout' && (
                <label style={lbl}>จากกำไรปี
                  <select className="input" value={form.profit_year} onChange={(e) => set('profit_year', e.target.value)}>
                    {[0, 1, 2, 3].map((i) => <option key={i} value={thisYear - i}>{thisYear - i + 543}</option>)}
                  </select>
                </label>
              )}
              {moves && (
                <label style={lbl}>หุ้นส่วน
                  <input className="input" maxLength={100} value={form.partner} onChange={(e) => set('partner', stripDigits(e.target.value))} placeholder="เว้นว่าง = รวมทุกคน" />
                </label>
              )}
              <label style={lbl}>หมายเหตุ
                <input className="input" maxLength={500} value={form.note} onChange={(e) => set('note', e.target.value)} />
              </label>
            </div>
            <p className="muted" style={{ fontSize: 'var(--fs-sm)', margin: '10px 0 0' }}>{HINT[form.kind]}</p>
            <div style={{ marginTop: 12, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button type="submit" className="btn btn-coffee" disabled={busy || isPending}>{busy ? 'กำลังบันทึก...' : 'บันทึก'}</button>
              <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => { close(); setMsg(null); }}>ยกเลิก</button>
            </div>
          </form>
        )}
        <DataTable columns={columns} rows={rows} rowKey={(r) => r.id} emptyText="ยังไม่มีรายการ เริ่มจากยอดเงินจริงในบัญชีร้านรวมเงินสด" />
      </div>
    </div>
  );
}

const grid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 };
const lbl = { display: 'block', fontSize: 'var(--fs-sm)', color: 'var(--muted)' };
const small = { padding: '5px 12px', fontSize: 'var(--fs-sm)' };
