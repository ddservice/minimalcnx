'use client';

import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import Icon from '../../../components/icon';
import Kpi from '../../../components/kpi';
import DataTable from '../../../components/data-table';
import DateField from '../../../components/date-field';
import NumberInput from '../../../components/number-input';
import { fmtMoney, thaiDate } from '../../../lib/format';
import { COST_GROUPS, summarizeStartupCosts } from '../../../lib/startup-costs';
import { saveStartupCostAction, deleteStartupCostAction } from './actions';

const empty = (grp = 'setup') => ({
  grp, item_name: '', detail: '', vendor: '', paid_by: '', quantity: '', unit_price: '', total_amount: '',
  purchased_on: '', settled: false, note: '', link: '',
});
const toForm = (r) => Object.fromEntries(Object.entries(empty()).map(([k, v]) =>
  [k, typeof v === 'boolean' ? !!r[k] : r[k] == null ? '' : String(r[k])]));

export default function CostsClient({ rows }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(empty());
  const [query, setQuery] = useState('');
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const formRef = useRef(null);

  const sum = summarizeStartupCosts(rows);
  const needle = query.trim().toLowerCase();
  const shown = needle
    ? rows.filter((r) => [r.item_name, r.detail, r.vendor, r.paid_by, r.note].some((v) => String(v || '').toLowerCase().includes(needle)))
    : rows;
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  function openForm(row, grp) {
    setEditingId(row?.id || null);
    setForm(row ? toForm(row) : empty(grp));
    setMsg(null);
    setOpen(true);
    setTimeout(() => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 0);
  }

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

  const onSubmit = (e) => {
    e.preventDefault();
    run(() => saveStartupCostAction(editingId, form), () => { setOpen(false); setEditingId(null); });
  };
  const onDelete = (r) => {
    if (window.confirm(`ลบ "${r.item_name}" ยอด ${fmtMoney(r.total_amount)} บาท ออกจากต้นทุนเปิดร้าน?`)) {
      run(() => deleteStartupCostAction(r.id), () => { if (editingId === r.id) { setOpen(false); setEditingId(null); } });
    }
  };

  const columns = [
    { key: 'item_name', label: 'รายการ', render: (r) => (
      <div style={{ minWidth: 0 }}>
        <div style={{ fontWeight: 600 }}>{r.item_name}</div>
        <div className="muted" style={{ fontSize: 'var(--fs-sm)' }}>
          {[r.detail, r.vendor, r.purchased_on && thaiDate(r.purchased_on), r.note].filter(Boolean).join(', ')}
          {r.link && <> <a href={r.link} target="_blank" rel="noopener noreferrer">ลิงก์สินค้า</a></>}
        </div>
      </div>
    ) },
    { key: 'paid_by', label: 'คนสั่งหรือจ่าย', render: (r) => r.paid_by || '-' },
    { key: 'quantity', label: 'จำนวน', align: 'right', render: (r) => (r.quantity == null ? '-' : Number(r.quantity).toLocaleString('th-TH')) },
    { key: 'unit_price', label: 'ต่อชิ้น', align: 'right', render: (r) => (r.unit_price == null ? '-' : fmtMoney(r.unit_price)) },
    { key: 'total_amount', label: 'รวม (บาท)', align: 'right', render: (r) => <strong>{Number(r.total_amount) ? fmtMoney(r.total_amount) : '-'}</strong> },
    { key: 'settled', label: 'เคลียร์เงิน', render: (r) => (r.settled ? 'แล้ว' : <span className="muted">ไม่ระบุ</span>) },
    { key: 'act', label: '', align: 'right', render: (r) => (
      <span style={{ display: 'inline-flex', gap: 6 }}>
        <button type="button" className="btn btn-ghost" style={small} disabled={busy} onClick={() => openForm(r)}>แก้ไข</button>
        <button type="button" className="btn btn-ghost" style={small} disabled={busy} onClick={() => onDelete(r)} aria-label={`ลบ ${r.item_name}`}><Icon name="ti-trash" /></button>
      </span>
    ) },
  ];

  return (
    <>
      <p className="muted" style={{ fontSize: 'var(--fs-sm)', marginTop: -6, marginBottom: 14 }}>
        <Icon name="ti-lock" /> เห็นได้เฉพาะ Super Admin ยอดหน้านี้เป็นเงินลงทุนเปิดร้าน ไม่รวมในกำไรรายเดือน
      </p>

      <div className="kpis">
        <Kpi label="ลงทุนเปิดร้านรวม" value={fmtMoney(sum.total)} sub={`${rows.length} รายการ`} />
        {COST_GROUPS.map((g) => <Kpi key={g.value} label={g.label} value={fmtMoney(sum[g.value])} sub={`${sum.count[g.value]} รายการ`} />)}
        <Kpi label="เฉลี่ยหาร 3 คน" value={fmtMoney(sum.total / 3)} sub="ยอดรวมหาร 3 ตามชีตเดิม" />
      </div>

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', margin: '14px 0' }}>
        <input className="input" style={{ flex: '1 1 220px', maxWidth: 360 }} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ค้นหารายการ ร้าน หรือคนจ่าย" aria-label="ค้นหา" />
        <button type="button" className="btn btn-coffee" disabled={busy} onClick={() => openForm(null)}><Icon name="ti-plus" /> เพิ่มรายการ</button>
        {msg && <span role="status" style={{ fontSize: 'var(--fs-md)', color: msg.ok ? 'var(--success)' : 'var(--danger)' }}>{msg.text}</span>}
      </div>

      {open && (
        <form ref={formRef} onSubmit={onSubmit} className="card">
          <div className="card-head"><h2>{editingId ? 'แก้ไขรายการ' : 'เพิ่มรายการ'}</h2></div>
          <div className="card-body">
            <div style={grid}>
              <label style={lbl}>กลุ่ม
                <select className="input" value={form.grp} onChange={(e) => set('grp', e.target.value)}>
                  {COST_GROUPS.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
                </select>
              </label>
              <label style={lbl}>ชื่อรายการ *
                <input className="input" required maxLength={200} value={form.item_name} onChange={(e) => set('item_name', e.target.value)} />
              </label>
              <label style={lbl}>รุ่นหรือรายละเอียด
                <input className="input" maxLength={200} value={form.detail} onChange={(e) => set('detail', e.target.value)} />
              </label>
              <label style={lbl}>ร้านที่ซื้อ
                <input className="input" maxLength={100} value={form.vendor} onChange={(e) => set('vendor', e.target.value)} />
              </label>
              <label style={lbl}>จำนวน
                <NumberInput className="input" value={form.quantity} onChange={(v) => set('quantity', v)} />
              </label>
              <label style={lbl}>ราคาต่อชิ้น (บาท)
                <NumberInput className="input" value={form.unit_price} onChange={(v) => set('unit_price', v)} />
              </label>
              <label style={lbl}>ยอดรวมที่จ่าย (บาท)
                <NumberInput className="input" value={form.total_amount} onChange={(v) => set('total_amount', v)} placeholder="เว้นว่าง = จำนวน × ราคา" />
              </label>
              <label style={lbl}>คนสั่งหรือจ่าย
                <input className="input" maxLength={100} value={form.paid_by} onChange={(e) => set('paid_by', e.target.value)} />
              </label>
              <div>
                <span style={lbl}>วันที่ซื้อ</span>
                <DateField value={form.purchased_on} onChange={(v) => set('purchased_on', v)} placeholder="ไม่ระบุ" />
              </div>
              <label style={lbl}>ลิงก์สินค้า
                <input className="input" type="url" maxLength={500} value={form.link} onChange={(e) => set('link', e.target.value)} placeholder="https://" />
              </label>
              <label style={{ ...lbl, gridColumn: '1 / -1' }}>หมายเหตุ
                <input className="input" maxLength={1000} value={form.note} onChange={(e) => set('note', e.target.value)} />
              </label>
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 'var(--fs-base)' }}>
                <input type="checkbox" checked={form.settled} onChange={(e) => set('settled', e.target.checked)} /> เคลียร์เงินกันแล้ว
              </label>
            </div>
            <div style={{ marginTop: 12, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button type="submit" className="btn btn-coffee" disabled={busy || isPending}>{busy ? 'กำลังบันทึก...' : 'บันทึก'}</button>
              <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => { setOpen(false); setEditingId(null); setMsg(null); }}>ยกเลิก</button>
            </div>
          </div>
        </form>
      )}

      {COST_GROUPS.map((g) => {
        const list = shown.filter((r) => r.grp === g.value);
        return (
          <div className="card" key={g.value}>
            <div className="card-head" style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
              <h2>{g.label}</h2>
              <strong>{fmtMoney(summarizeStartupCosts(list).total)} บาท</strong>
            </div>
            <div className="card-body">
              <DataTable columns={columns} rows={list} rowKey={(r) => r.id} emptyText={needle ? 'ไม่พบรายการที่ค้นหา' : 'ยังไม่มีรายการ'} />
            </div>
          </div>
        );
      })}
    </>
  );
}

const grid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 };
const lbl = { display: 'block', fontSize: 'var(--fs-sm)', color: 'var(--muted)' };
const small = { padding: '5px 12px', fontSize: 'var(--fs-sm)' };
