import Link from 'next/link';
import { requirePage } from '../../lib/session';
import AppShell from '../../components/app-shell';
import PageHeader from '../../components/page-header';
import { fmtMoney, thaiMonth, thaiMonthShort } from '../../lib/format';
import { computeEffectiveOpex } from '../../lib/opex';
import ProfitChart from './profit-chart';
import RangePicker from './range-picker';
import DataTable from '../../components/data-table';
import { readBusinessConfig } from '../../lib/config-store';
import Kpi from '../../components/kpi';
import DataAlert from '../../components/data-alert';
import { daysInMonth } from '../../lib/dashboard';
import { profitGaps, BAKERY_CATEGORY } from '../../lib/data-quality';
import { bangkokToday } from '../../lib/sales-policy';

const isMonth = (s) => /^\d{4}-\d{2}$/.test(s || '');

function monthsBetween(from, to) {
  let [fy, fm] = from.split('-').map(Number);
  const [ty, tm] = to.split('-').map(Number);
  const out = [];
  let guard = 0;
  while ((fy < ty || (fy === ty && fm <= tm)) && guard < 60) {
    out.push({ label: `${String(fm).padStart(2, '0')}/${fy}`, input: `${fy}-${String(fm).padStart(2, '0')}` });
    fm++; if (fm > 12) { fm = 1; fy++; }
    guard++;
  }
  return out;
}

function fromKpi(row, opexDefaults = {}) {
  if (!row) {
    return { income: 0, exp: 0, profit: 0, hasData: false, materials: [], freeCups: null };
  }
  const income = Number(row.income || 0);
  const reg = Number(row.expenses_reg || 0);
  // computeEffectiveOpex คาดหวังแถว expenses ที่มี item_key + total_amount
  const opex = computeEffectiveOpex(row.opex_items || [], opexDefaults);
  const exp = reg + opex;
  // ไม่ดู exp: ค่าดำเนินการตั้งต้นทำให้ทุกเดือนที่ยังมาไม่ถึงดูเหมือนขาดทุน
  const hasData = !!(row.has_data || income > 0);
  // null = RPC รุ่นเก่าที่ยังไม่คืน free_cups (ยังไม่ได้รัน add_analytics_range_kpis.sql รอบใหม่)
  // ต่างจาก 0 ที่แปลว่า "เดือนนั้นไม่มีแก้วฟรีจริงๆ" — หน้าเว็บจะได้ไม่โชว์ 0 หลอกตา
  const freeCups = row.free_cups == null ? null : Number(row.free_cups);
  return { income, exp, profit: income - exp, hasData, materials: row.materials || [], freeCups, opexRows: row.opex_items || [] };
}

const pct = (cur, prev) => (prev ? ((cur - prev) / Math.abs(prev)) * 100 : null);

export default async function AnalyticsPage({ searchParams }) {
  const { supabase, role, name, isAdmin, allowed } = await requirePage('/analytics');
  const sp = await searchParams;

  const opexDefaults = await readBusinessConfig(supabase, 'opex_defaults', {});

  const now = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const curInput = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  let from = isMonth(sp?.from) ? sp.from : `${now.getFullYear()}-01`;
  let to = isMonth(sp?.to) ? sp.to : curInput;
  if (from > to) [from, to] = [to, from];

  const months = monthsBetween(from, to);
  const curYear = now.getFullYear();
  const yearMonths = monthsBetween(`${curYear}-01`, `${curYear}-12`);

  // รวมเดือนในช่วง + ปีปัจจุบัน แล้วเรียก RPC ครั้งเดียว (fallback เป็นรายเดือนถ้ายังไม่รัน SQL)
  const labelSet = new Map();
  [...months, ...yearMonths].forEach((m) => labelSet.set(m.label, m));
  const allLabels = [...labelSet.keys()];

  let byLabel = {};
  const { data: batch, error: batchErr } = await supabase.rpc('get_months_kpis', {
    p_month_labels: allLabels,
  });

  if (!batchErr && batch?.months) {
    (batch.months || []).forEach((row) => {
      byLabel[row.month] = fromKpi(row, opexDefaults);
    });
  } else {
    // fallback: get_monthly_summary ทีละเดือน (ช้ากว่า — ใช้เมื่อยังไม่รัน add_analytics_range_kpis.sql)
    await Promise.all(
      allLabels.map(async (label) => {
        const { data } = await supabase.rpc('get_monthly_summary', { p_month_label: label });
        const sales = data?.sales || [];
        const expenses = data?.expenses || [];
        const income = sales.reduce((a, s) => a + Number(s.net_revenue || 0), 0);
        const reg = expenses.filter((e) => !e.item_key).reduce((a, e) => a + Number(e.total_amount || 0), 0);
        const opex = computeEffectiveOpex(expenses, opexDefaults);
        const exp = reg + opex;
        const matMap = {};
        expenses
          .filter((e) => !e.item_key && e.category === 'ต้นทุนวัตถุดิบ')
          .forEach((e) => {
            const nm = (e.item_name || '').trim();
            if (!nm) return;
            matMap[nm] = matMap[nm] || { item_name: nm, subcategory: (e.subcategory || '').trim(), total: 0, count: 0 };
            matMap[nm].total += Number(e.total_amount || 0);
            matMap[nm].count += 1;
          });
        byLabel[label] = {
          income,
          exp,
          profit: income - exp,
          hasData: sales.length > 0 || expenses.length > 0,
          materials: Object.values(matMap),
          opexRows: expenses.filter((e) => e.item_key),
          freeCups: sales.reduce((a, s) => a + Number(s.free_cups || 0), 0),
        };
      })
    );
  }

  // หน้านี้ไม่มีวันที่รายแถว จึงไม่ตรวจวันยอดขายที่ขาด (ดูได้ที่หน้าภาพรวม/สรุป)
  const today = bangkokToday();
  const gapsOf = (mo, row, bakeryMissing) => profitGaps({
    monthInput: mo.input, todayISO: today, hasSales: row.income > 0,
    hasMaterials: row.materials.length > 0, opexRows: row.opexRows, bakeryMissing,
  });
  // RPC ไม่บอกเรื่องขนม จึงถามเพิ่มเฉพาะเดือนที่จบแล้วและอย่างอื่นครบ (เดือนที่ขาดอย่างอื่นไม่ถูกนับอยู่แล้ว)
  const noBakery = new Set();
  await Promise.all([...labelSet.values()].map(async (mo) => {
    const row = byLabel[mo.label];
    if (!row || !(row.income > 0) || mo.input >= today.slice(0, 7) || gapsOf(mo, row, false).length) return;
    const [start, end] = [`${mo.input}-01`, `${mo.input}-${daysInMonth(mo.input)}`];
    const [cost, sold] = await Promise.all([
      supabase.from('expenses').select('id').eq('category', BAKERY_CATEGORY).is('item_key', null).gte('date', start).lte('date', end).limit(1),
      supabase.from('sales_daily').select('date').gte('date', start).lte('date', end).gt('pastry_revenue', 0).limit(1),
    ]);
    if (!cost.error && !cost.data?.length && sold.data?.length) noBakery.add(mo.label);
  }));
  const evaluate = (mo) => {
    const found = byLabel[mo.label] || { income: 0, exp: 0, profit: 0, hasData: false, materials: [], freeCups: null };
    // เดือนที่ยังไม่จบและยังไม่มียอดขาย มีแต่ค่าใช้จ่ายประจำ ไม่ใช่ขาดทุน
    const row = mo.input >= today.slice(0, 7) && !(found.income > 0) ? { ...found, hasData: false } : found;
    const gaps = gapsOf(mo, row, noBakery.has(mo.label));
    // เดือนที่ยังไม่จบไม่นับเป็นเดือนครบ — เอาครึ่งเดือนไปเฉลี่ยกับเดือนเต็มไม่ได้
    const inProgress = mo.input >= today.slice(0, 7);
    return { label: mo.label, ...row, gaps, inProgress, complete: row.hasData && !inProgress && !gaps.length };
  };
  const results = months.map(evaluate);
  const yearResults = yearMonths.map(evaluate);

  const matAgg = {};
  const supAgg = {};
  results.forEach((r) => {
    (r.materials || []).forEach((m) => {
      const nm = (m.item_name || '').trim();
      if (nm) {
        matAgg[nm] = matAgg[nm] || { total: 0, count: 0 };
        matAgg[nm].total += Number(m.total || 0);
        matAgg[nm].count += Number(m.count || 0);
      }
      const sup = (m.subcategory || '').trim();
      if (sup) supAgg[sup] = (supAgg[sup] || 0) + Number(m.total || 0);
    });
  });
  const topSpend = Object.entries(matAgg).map(([n, v]) => ({ n, ...v })).sort((a, b) => b.total - a.total).slice(0, 8);
  const topOrders = Object.entries(matAgg).map(([n, v]) => ({ n, ...v })).sort((a, b) => b.count - a.count).slice(0, 8);
  const topSup = Object.entries(supAgg).map(([n, total]) => ({ n, total })).sort((a, b) => b.total - a.total).slice(0, 6);

  const withData = results.filter((r) => r.hasData);
  // กำไรรวม/เฉลี่ย/สูงสุด คิดเฉพาะเดือนที่ลงรายจ่ายครบ
  const complete = withData.filter((r) => r.complete);
  const incomplete = withData.filter((r) => r.gaps.length);
  // รวมเดือนที่ขาดเรื่องเดียวกันไว้บรรทัดเดียว
  const gapMonths = new Map();
  incomplete.forEach((r) => r.gaps.forEach((g) => gapMonths.set(g.text, [...(gapMonths.get(g.text) || []), thaiMonthShort(r.label)])));
  const totalProfit = complete.reduce((a, r) => a + r.profit, 0);
  const avgProfit = complete.length ? totalProfit / complete.length : 0;
  const best = complete.slice().sort((a, b) => b.profit - a.profit)[0];
  // null ทุกเดือน = RPC ยังไม่คืน free_cups → แสดง — แทน 0 ที่จะอ่านผิดเป็น "ไม่มีแก้วฟรีเลย"
  const freeCupsKnown = withData.some((r) => r.freeCups != null);
  const totalFreeCups = withData.reduce((a, r) => a + Number(r.freeCups || 0), 0);
  const tableRows = [...results].reverse();

  return (
    <AppShell role={role} name={name} isAdmin={isAdmin} allowed={allowed}>
      <PageHeader title="วิเคราะห์">
        <Link className="link-btn" href="/analytics/bills">วิเคราะห์บิล</Link>
        <Link className="link-btn" href="/analytics/prices">ราคาต้นทุน</Link>
        <RangePicker from={from} to={to} />
      </PageHeader>

      {incomplete.length > 0 && (
        <DataAlert title={`มี ${incomplete.length} เดือนที่ลงรายจ่ายยังไม่ครบ`}>
          <p>กำไรรวม เฉลี่ย และสูงสุดด้านล่างคิดเฉพาะเดือนที่ครบ {complete.length} เดือน</p>
          <ul>{[...gapMonths].map(([text, ms]) => <li key={text}>{text}: {ms.join(', ')}</li>)}</ul>
        </DataAlert>
      )}

      <div className="kpis">
        <Kpi label="กำไรรวม (บาท)" value={complete.length ? fmtMoney(totalProfit) : '—'} sub={`จาก ${complete.length} เดือนที่ข้อมูลครบ`} tone={complete.length ? (totalProfit < 0 ? 'bad' : 'good') : undefined} />
        <Kpi label="กำไรเฉลี่ยต่อเดือน (บาท)" value={complete.length ? fmtMoney(avgProfit) : '—'} sub="เฉพาะเดือนที่ข้อมูลครบ" tone={complete.length ? (avgProfit < 0 ? 'bad' : 'good') : undefined} />
        <Kpi label="เดือนกำไรสูงสุด" value={best ? thaiMonthShort(best.label) : '—'} sub={best ? `${fmtMoney(best.profit)} บาท` : undefined} />
        <Kpi label="แก้วฟรี" value={freeCupsKnown ? totalFreeCups.toLocaleString('th-TH') : '—'} sub={freeCupsKnown ? `แก้ว รวม ${withData.length} เดือนที่มีข้อมูล` : 'ต้องรัน add_analytics_range_kpis.sql'} />
      </div>

      <ProfitChart data={yearResults} />

      <div className="card">
        <div className="card-head"><h2>วัตถุดิบใช้จ่ายเยอะสุด (ตามยอดเงิน)</h2></div>
        <div className="card-body">
          <DataTable
            emptyText="ยังไม่มีข้อมูลวัตถุดิบในช่วงนี้"
            rowKey={(r) => r.n}
            rows={topSpend.map((m, i) => ({ ...m, rank: i + 1 }))}
            columns={[
              { key: 'rank', label: '#' },
              { key: 'n', label: 'รายการ' },
              { key: 'total', label: 'ยอดรวม', align: 'right', render: (r) => <strong>{fmtMoney(r.total)} ฿</strong> },
              { key: 'count', label: 'จำนวนครั้ง', align: 'right' },
            ]}
          />
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16 }}>
        <div className="card">
          <div className="card-head"><h2>สั่งซื้อบ่อยสุด (จำนวนครั้ง)</h2></div>
          <div className="card-body">
            {topOrders.length ? topOrders.map((m, i) => (
              <div key={m.n} style={rankRow}><span>{i + 1}. {m.n}</span><strong>{m.count} ครั้ง</strong></div>
            )) : <p className="muted" style={{ fontSize: 'var(--fs-base)', margin: 0 }}>—</p>}
          </div>
        </div>
        <div className="card">
          <div className="card-head"><h2>ซัพพลายเออร์ยอดสูงสุด</h2></div>
          <div className="card-body">
            {topSup.length ? topSup.map((s, i) => (
              <div key={s.n} style={rankRow}><span>{i + 1}. {s.n}</span><strong>{fmtMoney(s.total)} ฿</strong></div>
            )) : <p className="muted" style={{ fontSize: 'var(--fs-base)', margin: 0 }}>—</p>}
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-head"><h2>เปรียบเทียบรายเดือน</h2></div>
        <div className="card-body">
          <DataTable
            compact
            rowKey={(r) => r.label}
            rows={tableRows.map((r, i) => ({ ...r, mom: r.complete && tableRows[i + 1]?.complete ? pct(r.profit, tableRows[i + 1].profit) : null }))}
            columns={[
              { key: 'label', label: 'เดือน', render: (r) => <span style={{ fontWeight: 600, opacity: r.hasData ? 1 : 0.45 }}>{thaiMonth(r.label)}</span> },
              { key: 'income', label: 'รายรับ', align: 'right', render: (r) => <span className="money-income" style={{ opacity: r.hasData ? 1 : 0.45 }}>{fmtMoney(r.income)}</span> },
              { key: 'exp', label: 'รายจ่าย', align: 'right', render: (r) => <span className="money-expense" style={{ opacity: r.hasData ? 1 : 0.45 }}>{fmtMoney(r.exp)}</span> },
              { key: 'profit', label: 'กำไร', align: 'right', render: (r) => (
                <span style={{ opacity: r.hasData ? 1 : 0.45 }}>
                  <strong style={{ color: !r.hasData ? 'var(--muted)' : r.gaps.length || r.inProgress ? 'var(--color-warning)' : r.profit >= 0 ? 'var(--money-profit)' : 'var(--money-loss)' }}>{fmtMoney(r.profit)}</strong>
                  {r.hasData && (r.gaps.length > 0 || r.inProgress) && (
                    <div className="muted" style={{ fontSize: 'var(--fs-xs)' }}>{r.gaps.length ? 'ยังไม่ครบ' : 'เดือนยังไม่จบ'}</div>
                  )}
                </span>
              ) },
              { key: 'mom', label: 'เทียบเดือนก่อน', align: 'right', render: (r) => (
                <span style={{ color: r.mom == null ? 'var(--muted)' : r.mom >= 0 ? 'var(--success)' : 'var(--danger)' }}>
                  {r.mom == null ? '—' : `${r.mom >= 0 ? '+' : ''}${r.mom.toFixed(0)}%`}
                </span>
              ) },
            ]}
          />
        </div>
      </div>
    </AppShell>
  );
}

const rankRow = { display: 'flex', justifyContent: 'space-between', gap: 10, padding: '6px 0', borderTop: '1px solid var(--border)', fontSize: 'var(--fs-base)' };
