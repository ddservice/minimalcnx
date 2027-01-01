'use client';

import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { EXPENSE_CATEGORIES, PAYMENT_METHODS } from '../../lib/expense-categories';
import { SUPPLIERS_ITEMS } from '../../lib/suppliers';
import { BAKERY_DEFAULTS } from '../../lib/bakery';
import { BASIC_UNITS } from '../../lib/units';
import NumberInput from '../../components/number-input';
import DateField from '../../components/date-field';
import Icon from '../../components/icon';
import { priceWarning } from '../../lib/cost-prices';
import { thaiDate } from '../../lib/format';
import { addPurchase } from '../../lib/repeat-purchase';
import { saveExpensesAction } from './actions';

const MATERIAL_CATEGORY = 'ต้นทุนวัตถุดิบ';
const BAKERY_CATEGORY = 'ต้นทุนขนมหน้าร้าน';
const SUPPLIER_KEYS = Object.keys(SUPPLIERS_ITEMS);
const BAKERY_KEYS = Object.keys(BAKERY_DEFAULTS);

const fmt = (n) => Number(n || 0).toLocaleString('th-TH', { maximumFractionDigits: 2 });

const emptyRow = () => ({
  item_name: '',
  supplier: '',
  quantity: '1',
  unit: '',
  unit_price: '',
  vat: false,
  payment_method: 'บัญชี หจก.',
});

function rowTotal(r) {
  const price = Number(r.unit_price) || 0;
  const qty = Number(r.quantity) || 0;
  return Math.round((r.vat ? price * 1.07 : price) * qty * 100) / 100;
}

export default function ExpenseForm({ date, category, catalog = [], purchases = [], onCategory }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [msg, setMsg] = useState(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const isMaterial = category === MATERIAL_CATEGORY;
  const isBakery = category === BAKERY_CATEGORY;
  const [lastSupplier, setLastSupplier] = useState(''); // ค้างซัพพลายเออร์ล่าสุดให้แถวถัดไป
  const [rows, setRows] = useState([emptyRow()]);

  const grand = rows.reduce((a, r) => a + rowTotal(r), 0);

  const catMap = {};
  catalog.forEach((c) => { catMap[c.name] = c; });

  const setRow = (i, k, v) =>
    setRows(rows.map((r, idx) => (idx === i ? { ...r, [k]: v } : r)));
  const addRow = () => setRows([...rows, { ...emptyRow(), supplier: isMaterial ? lastSupplier : '' }]);
  const removeRow = (i) => setRows(rows.length > 1 ? rows.filter((_, idx) => idx !== i) : rows);

  function repeatPurchase(round) {
    setMsg(null);
    if (isMaterial && SUPPLIER_KEYS.includes(round.supplier)) setLastSupplier(round.supplier);
    setRows((cur) => addPurchase(cur, round));
  }
  const copied = rows.some((r) => r.copied);

  // เลือกซัพพลายเออร์ → เคลียร์รายการ (รายการเปลี่ยนตามเจ้า) + จำไว้ให้แถวถัดไป
  function onSupplier(i, sup) {
    setLastSupplier(sup);
    setRows(rows.map((r, idx) => (idx === i ? { ...r, supplier: sup, item_name: '' } : r)));
  }

  // เลือก/พิมพ์ชื่อที่เคยบันทึก → เติมผู้ขาย/หน่วย/ราคาล่าสุดให้ (เฉพาะช่องที่ยังว่าง)
  function onItemName(i, value) {
    const hit = catMap[value.trim()];
    setRows(rows.map((r, idx) => {
      if (idx !== i) return r;
      const next = { ...r, item_name: value };
      if (hit) {
        if (!r.supplier && hit.supplier) next.supplier = hit.supplier;
        if (!r.unit && hit.unit) next.unit = hit.unit;
        if ((r.unit_price === '' || r.unit_price == null) && hit.unit_price != null)
          next.unit_price = String(hit.unit_price);
      }
      // ราคาตั้งต้นของขนม (ถ้ายังไม่มีราคาจาก catalog)
      const bakDef = isBakery ? BAKERY_DEFAULTS[value.trim()] : null;
      if (bakDef != null && (next.unit_price === '' || next.unit_price == null))
        next.unit_price = String(bakDef);
      return next;
    }));
  }

  // เปลี่ยนวันที่ = โหลดข้อมูลวันใหม่ (คงหมวดเดิม); เปลี่ยนหมวด = ฝั่ง client ทันที
  function navDate(nextDate) {
    startTransition(() => {
      router.push(`/expenses?date=${nextDate}&category=${encodeURIComponent(category)}`);
    });
  }

  async function onSubmit(e) {
    e.preventDefault();
    // กันกดซ้ำระหว่างรอเซิร์ฟเวอร์ — ref กันได้ทันที ไม่ต้องรอ re-render (state อย่างเดียวช้าไปสำหรับดับเบิลแท็ป)
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setMsg(null);
    try {
      let res = await saveExpensesAction({ date, category, rows });
      if (res.status === 'confirm') {
        if (!window.confirm(res.message)) {
          setMsg({ text: 'ยกเลิกการบันทึก (ตรวจพบรายการซ้ำ)', type: 'err' });
          return;
        }
        res = await saveExpensesAction({ date, category, rows, force: true });
      }
      setMsg({ text: res.message, type: res.status === 'ok' ? 'ok' : 'err' });
      if (res.status === 'ok') {
        setRows([{ ...emptyRow(), supplier: isMaterial ? lastSupplier : '' }]);
        startTransition(() => router.refresh());
      }
    } catch {
      setMsg({ text: 'บันทึกไม่สำเร็จ — เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ตรวจรายการด้านล่างก่อนกดบันทึกอีกครั้ง', type: 'err' });
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit}>
      <datalist id="exp-catalog">
        {catalog.map((c) => <option key={c.name} value={c.name} />)}
      </datalist>
      <datalist id="exp-units">
        {BASIC_UNITS.map((u) => <option key={u} value={u} />)}
      </datalist>
      {isBakery && (
        <datalist id="exp-bakery">
          {BAKERY_KEYS.map((b) => <option key={b} value={b} />)}
        </datalist>
      )}

      {/* วันที่ + หมวด */}
      <div style={card}>
        <div style={grid}>
          <div>
            <label style={lbl}>วันที่</label>
            <DateField value={date} loading={isPending} onChange={(v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && navDate(v)} />
          </div>
          <div>
            <label style={lbl}>หมวดหมู่</label>
            <select value={category} onChange={(e) => onCategory(e.target.value)} style={inp}>
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {purchases.length > 0 && (
        <section style={card} aria-labelledby="repeat-heading">
          <h2 id="repeat-heading" className="repeat-title">ซื้อเหมือนครั้งก่อน</h2>
          <div className="repeat-list">
            {purchases.map((p) => (
              <button key={p.supplier} type="button" className="repeat-btn" onClick={() => repeatPurchase(p)}>
                <strong>{p.supplier}</strong>
                <span>{thaiDate(p.date, false)}, {p.rows.length} รายการ</span>
              </button>
            ))}
          </div>
          {copied && (
            <div className="repeat-note" role="status">
              <span>เติมจำนวนและราคาของครั้งก่อนให้แล้ว แก้ให้ตรงกับบิล และลบรายการที่ไม่ได้ซื้อ</span>
              <button type="button" className="link-btn" onClick={() => setRows([emptyRow()])}>ล้างทั้งหมด</button>
            </div>
          )}
        </section>
      )}

      {/* รายการ */}
      {rows.map((r, i) => (r.copied ? (
        <div key={i} className="repeat-row">
          <div className="repeat-name">
            <strong>{i + 1}. {r.item_name}</strong>
            <span>{[r.supplier, r.unit, r.payment_method].filter(Boolean).join(', ')}</span>
            <button type="button" onClick={() => setRow(i, 'copied', false)}>แก้ช่องอื่น</button>
          </div>
          <label>จำนวน<NumberInput value={r.quantity} onChange={(v) => setRow(i, 'quantity', v)} style={inp} /></label>
          <label>ราคา/หน่วย<NumberInput value={r.unit_price} onChange={(v) => setRow(i, 'unit_price', v)} style={inp} /></label>
          <label className="repeat-vat"><input type="checkbox" checked={r.vat} onChange={(e) => setRow(i, 'vat', e.target.checked)} />VAT 7%</label>
          <div className="repeat-sum">{fmt(rowTotal(r))} ฿</div>
          <button type="button" style={btnRemove} aria-label={`ลบ ${r.item_name}`}
            onClick={() => setRows(rows.length > 1 ? rows.filter((_, idx) => idx !== i) : [emptyRow()])}>ลบ</button>
          <div className="repeat-warn"><PriceWarning row={r} date={date} category={category} catalog={catalog} /></div>
        </div>
      ) : (
        <div key={i} style={card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <strong style={{ fontSize: 'var(--fs-base)', color: 'var(--muted)' }}>รายการที่ {i + 1}</strong>
            {rows.length > 1 && (
              <button type="button" onClick={() => removeRow(i)} style={btnRemove}>ลบ</button>
            )}
          </div>
          <div style={grid}>
            {isMaterial ? (
              <>
                <div style={{ gridColumn: '1 / -1' }}>
                  <label style={lbl}>ซัพพลายเออร์ *</label>
                  <select value={r.supplier} onChange={(e) => onSupplier(i, e.target.value)} style={inp}>
                    <option value="">— เลือกซัพพลายเออร์ —</option>
                    {SUPPLIER_KEYS.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div style={{ gridColumn: '1 / -1' }}>
                  <label style={lbl}>รายการสินค้า *</label>
                  <input list={`items-${i}`} value={r.item_name} onChange={(e) => onItemName(i, e.target.value)}
                    placeholder={r.supplier ? 'เลือก/พิมพ์รายการ' : 'เลือกซัพพลายเออร์ก่อน'} disabled={!r.supplier} style={inp} />
                  <datalist id={`items-${i}`}>
                    {(SUPPLIERS_ITEMS[r.supplier] || []).map((it) => <option key={it} value={it} />)}
                  </datalist>
                  <LastPrice catMap={catMap} name={r.item_name} />
                </div>
              </>
            ) : (
              <>
                <div style={{ gridColumn: '1 / -1' }}>
                  <label style={lbl}>ชื่อรายการ *</label>
                  <input list={isBakery ? 'exp-bakery' : 'exp-catalog'} value={r.item_name} onChange={(e) => onItemName(i, e.target.value)} placeholder={isBakery ? 'เลือก/พิมพ์ชื่อขนม' : 'เช่น น้ำยาล้างจาน'} style={inp} />
                  <LastPrice catMap={catMap} name={r.item_name} />
                </div>
                <div>
                  <label style={lbl}>ผู้ขาย/ซัพพลายเออร์</label>
                  <input value={r.supplier} onChange={(e) => setRow(i, 'supplier', e.target.value)} style={inp} />
                </div>
              </>
            )}
            <div>
              <label style={lbl}>จำนวน</label>
              <NumberInput value={r.quantity} onChange={(v) => setRow(i, 'quantity', v)} style={inp} />
            </div>
            <div>
              <label style={lbl}>หน่วย</label>
              <input list="exp-units" value={r.unit} onChange={(e) => setRow(i, 'unit', e.target.value)} placeholder="เลือก/พิมพ์" style={inp} />
            </div>
            <div>
              <label style={lbl}>ราคา/หน่วย (฿) *</label>
              <NumberInput value={r.unit_price} onChange={(v) => setRow(i, 'unit_price', v)} placeholder="0" style={inp} />
            </div>
            <div>
              <label style={lbl}>ชำระด้วย</label>
              <select value={r.payment_method} onChange={(e) => setRow(i, 'payment_method', e.target.value)} style={inp}>
                {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 'var(--fs-base)', cursor: 'pointer' }}>
                <input type="checkbox" checked={r.vat} onChange={(e) => setRow(i, 'vat', e.target.checked)} />
                VAT 7%
              </label>
            </div>
          </div>
          <PriceWarning row={r} date={date} category={category} catalog={catalog} />
          <div style={{ textAlign: 'right', marginTop: 8, fontSize: 'var(--fs-base)' }}>
            รวม: <strong style={{ color: 'var(--money-expense)' }}>{fmt(rowTotal(r))} ฿</strong>
            {r.vat && <span style={{ color: 'var(--muted)', fontSize: 'var(--fs-xs)' }}> (รวม VAT)</span>}
          </div>
        </div>
      )))}

      <button type="button" onClick={addRow} style={btnAdd}>+ เพิ่มรายการ</button>

      {/* สรุป + บันทึก */}
      <div style={{ ...card, background: 'var(--color-tint)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <div style={{ fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>ยอดรวมที่จะบันทึก</div>
          <div style={{ fontSize: 26, fontWeight: 700, color: 'var(--money-expense)' }}>{fmt(grand)} ฿</div>
        </div>
        <button type="submit" style={btnSave} disabled={saving || isPending}>
          {saving || isPending ? 'กำลังบันทึก...' : 'บันทึกรายจ่าย'}
        </button>
      </div>

      {msg && (
        <div style={{ marginTop: 14, marginBottom: 20, color: msg.type === 'ok' ? 'var(--color-success)' : 'var(--color-danger)', fontSize: 'var(--fs-md)' }}>
          {msg.text}
        </div>
      )}
    </form>
  );
}

function LastPrice({ catMap, name }) {
  const [open, setOpen] = useState(false);
  const hit = catMap[(name || '').trim()];
  if (!hit || hit.unit_price == null) return null;
  const hist = hit.history || [];
  return (
    <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--taupe-dark)', marginTop: 3 }}>
      ราคาล่าสุด: {fmt(hit.unit_price)} ฿{hit.unit ? ` / ${hit.unit}` : ''}{hist[0]?.vat ? ' + VAT 7%' : ''}
      {hist.length > 1 && (
        <button type="button" onClick={() => setOpen(!open)}
          style={{ marginLeft: 8, background: 'none', border: 'none', color: 'var(--taupe-dark)', textDecoration: 'underline', cursor: 'pointer', fontSize: 'var(--fs-xs)', padding: 0 }}>
          {open ? 'ซ่อน' : `ประวัติราคา (${hist.length})`}
        </button>
      )}
      {open && (
        <div style={{ marginTop: 4, paddingLeft: 8, borderLeft: '2px solid var(--border)' }}>
          {hist.map((h, i) => <div key={i}>{h.date || '—'} : {fmt(h.price)} ฿{h.vat ? ' + VAT' : ''}</div>)}
        </div>
      )}
    </div>
  );
}

// เทียบราคาที่จะจ่ายจริงกับครั้งก่อน (ไม่เกินวันที่ที่กำลังกรอก) — เตือนเฉยๆ ไม่ห้ามบันทึก
function PriceWarning({ row, date, category, catalog }) {
  const name = (row.item_name || '').trim();
  const lastOf = (c) => (c.history || []).filter((h) => h.paid > 0 && h.date <= date).sort((a, b) => b.date.localeCompare(a.date))[0];
  const item = catalog.find((c) => c.name === name && c.category === category);
  const last = item && lastOf(item);
  const qty = Number(row.quantity) || 0;
  if (!last || !qty) return null;
  const w = priceWarning({
    paid: Math.round((rowTotal(row) / qty) * 100) / 100,
    last: { price: last.paid },
    others: catalog
      .filter((c) => c.name !== name && c.category === category && c.supplier === item.supplier)
      .map((c) => ({ name: c.name, price: lastOf(c)?.paid })).filter((o) => o.price > 0),
  });
  if (!w) return null;
  const pct = `${fmt(Math.abs(w.change || 0).toFixed(1))}%`;
  const title = {
    'vat-missing': 'ครั้งก่อนรวม VAT 7% แต่ครั้งนี้ยังไม่ได้ติ๊ก VAT',
    'vat-extra': 'ครั้งก่อนไม่มี VAT 7% เพิ่ม แต่ครั้งนี้มี',
    unit: 'ราคาต่างจากครั้งก่อนมาก ตรวจราคา จำนวน และหน่วยอีกครั้ง',
    up: `ราคาสูงกว่าครั้งก่อน ${pct}`,
    down: `ราคาต่ำกว่าครั้งก่อน ${pct}`,
  }[w.type];
  return (
    <div className="data-alert price-alert" role="status">
      <Icon name="ti-alert-triangle" />
      <div>
        <strong>{title}</strong>
        <p>ครั้งก่อน {thaiDate(last.date)} จ่ายจริง {fmt(last.paid)} บาทต่อหน่วย ครั้งนี้ {fmt(rowTotal(row) / qty)} บาท</p>
        {w.twin && <p>ราคานี้ตรงกับ “{w.twin}” อาจเลือกสลับรายการ</p>}
      </div>
    </div>
  );
}

const card = { border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', padding: 16, background: 'var(--surface)', marginBottom: 12 };
const grid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 };
const lbl = { display: 'block', fontSize: 'var(--fs-sm)', color: 'var(--muted)', marginBottom: 4 };
const inp = { width: '100%', padding: '10px 12px', border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', fontSize: 'var(--fs-md)' };
const btnRemove = { border: 0, background: 'var(--color-danger-bg)', color: 'var(--danger)', borderRadius: 'var(--radius-md)', padding: '5px 12px', fontSize: 'var(--fs-sm)', cursor: 'pointer' };
const btnAdd = { border: '1px dashed var(--border)', background: 'var(--surface)', color: 'var(--coffee)', borderRadius: 'var(--radius-md)', padding: '10px', width: '100%', fontSize: 'var(--fs-md)', cursor: 'pointer', marginBottom: 12, fontWeight: 600 };
const btnSave = { border: 0, borderRadius: 'var(--radius-md)', padding: '12px 22px', fontSize: 'var(--fs-lg)', fontWeight: 700, background: 'var(--coffee)', color: 'var(--color-on-primary)', cursor: 'pointer' };
