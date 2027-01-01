import { redirect } from 'next/navigation';
import { requireSession } from '../../../lib/session';
import AppShell from '../../../components/app-shell';
import PageHeader from '../../../components/page-header';
import BarChart from '../../../components/bar-chart';
import Icon from '../../../components/icon';
import Kpi from '../../../components/kpi';
import DataAlert from '../../../components/data-alert';
import { readBusinessConfig } from '../../../lib/config-store';
import { bangkokToday } from '../../../lib/sales-policy';
import { daysInMonth } from '../../../lib/dashboard';
import { profitGaps, BAKERY_CATEGORY } from '../../../lib/data-quality';
import { fmtMoney, thaiDate, thaiMonthShort, thaiMonth } from '../../../lib/format';
import { monthPnl, summarizeFund, splitByShare, PAYOUT_RATE, RESERVE_MONTHS } from '../../../lib/partner-fund';
import FundEntries from './fund-entries';
import FundShares from './fund-shares';

const Problem = ({ children }) => (
  <div className="card"><div className="card-body">
    <strong>ยังใช้หน้านี้ไม่ได้</strong>
    <p className="muted" style={{ fontSize: 'var(--fs-base)', marginTop: 6 }}>{children}</p>
  </div></div>
);

// เดือนที่จบแล้วตั้งแต่เดือนแรกที่มียอดขาย ถึงเดือนก่อนเดือนปัจจุบัน
function closedMonths(firstDate, today) {
  const out = [];
  let [y, m] = firstDate.slice(0, 7).split('-').map(Number);
  for (;;) {
    const input = `${y}-${String(m).padStart(2, '0')}`;
    if (input >= today.slice(0, 7)) return out;
    out.push(`${String(m).padStart(2, '0')}/${y}`);
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
}

export default async function FundPage() {
  const { supabase, role, name, isAdmin, allowed } = await requireSession();
  if (!isAdmin) redirect('/dashboard');

  const today = bangkokToday();
  const shell = (body) => (
    <AppShell role={role} name={name} isAdmin={isAdmin} allowed={allowed}>
      <PageHeader title="กำไรและเงินกองกลาง" />
      {body}
    </AppShell>
  );

  const [entriesRes, sharesRes, firstRes, costsRes, opexDefaults] = await Promise.all([
    supabase.from('partner_fund_entries').select('id, kind, entry_date, amount, profit_year, partner, note, created_at')
      .order('entry_date', { ascending: false }).order('created_at', { ascending: false }).limit(1000),
    supabase.from('partner_shares').select('id, name, capital, note').order('created_at').order('id').limit(100),
    supabase.from('sales_daily').select('date').order('date').limit(1),
    supabase.from('startup_costs').select('total_amount').limit(1000),
    readBusinessConfig(supabase, 'opex_defaults', {}),
  ]);
  const tableError = entriesRes.error || sharesRes.error;
  if (tableError) {
    return shell(<Problem>{['42P01', 'PGRST205'].includes(tableError.code)
      ? <>ยังไม่ได้รัน <code>sql/add_partner_fund.sql</code> ใน Supabase SQL Editor รันแล้วโหลดหน้านี้ใหม่</>
      : 'โหลดข้อมูลไม่สำเร็จ กรุณาโหลดหน้านี้ใหม่'}</Problem>);
  }
  const labels = firstRes.data?.[0] ? closedMonths(String(firstRes.data[0].date), today) : [];
  const kpis = labels.length ? await supabase.rpc('get_months_kpis', { p_month_labels: labels }) : { data: { months: [] } };
  if (firstRes.error || kpis.error) return shell(<Problem>โหลดกำไรรายเดือนไม่สำเร็จ กรุณาโหลดหน้านี้ใหม่</Problem>);

  const raw = new Map((kpis.data?.months || []).map((r) => [r.month, r]));
  const months = labels.map((l) => monthPnl(raw.get(l) || { month: l }, opexDefaults)).filter((m) => m.hasData);
  const entries = entriesRes.data || [];
  const f = summarizeFund(months, entries);
  const shares = splitByShare(sharesRes.data || [], f.payout);
  const costTotal = (costsRes.data || []).reduce((a, r) => a + Math.round(Number(r.total_amount || 0) * 100), 0) / 100;

  // เดือนที่ลงรายจ่ายไม่ครบ ทำให้กำไรสูงเกินจริง — ตรวจ 12 เดือนล่าสุด
  const recent = months.slice(-12);
  const gaps = (await Promise.all(recent.map(async (m) => {
    const [start, end] = [`${m.input}-01`, `${m.input}-${daysInMonth(m.input)}`];
    const [cost, sold] = await Promise.all([
      supabase.from('expenses').select('id').eq('category', BAKERY_CATEGORY).is('item_key', null).gte('date', start).lte('date', end).limit(1),
      supabase.from('sales_daily').select('date').gte('date', start).lte('date', end).gt('pastry_revenue', 0).limit(1),
    ]);
    const list = profitGaps({
      monthInput: m.input, todayISO: today, hasSales: true, hasMaterials: m.materials > 0, opexRows: raw.get(m.label)?.opex_items || [],
      bakeryMissing: !cost.error && !cost.data?.length && !!sold.data?.length,
    });
    return list.length ? { ...m, text: list.map((g) => g.text).join(', ') } : null;
  }))).filter(Boolean);

  if (!months.length) return shell(<><p className="muted">ยังไม่มีเดือนที่จบแล้วให้สรุป</p><FundShares rows={shares} payout={null} /><FundEntries rows={entries} today={today} /></>);

  const by = (y) => y + 543;
  const none = f.available == null;
  const lines = [
    { k: 'income', label: 'รายรับหลังหัก GP' },
    { k: 'materials', label: 'วัตถุดิบ' },
    { k: 'other', label: 'ขนมและจิปาถะ' },
    { k: 'running', label: 'ค่าแรง ค่าเช่า น้ำไฟ และอื่นๆ' },
    { k: 'vat', label: 'VAT' },
    { k: 'partnerPay', label: 'เงินเดือนหุ้นส่วน' },
    { k: 'profit', label: 'กำไรสุทธิ', strong: true },
    { k: 'avg', label: 'กำไรเฉลี่ยต่อเดือน' },
  ];
  const years = f.years.slice(-3).map((y) => ({ ...y, avg: y.profit / y.count }));
  return shell(
    <>
      <p className="muted" style={{ fontSize: 'var(--fs-sm)', marginTop: -6, marginBottom: 14 }}>
        <Icon name="ti-lock" /> เห็นได้เฉพาะ Super Admin นับเดือนที่จบแล้วถึง {thaiMonth(months.at(-1).label)}
      </p>

      {none && (
        <DataAlert title="ยังไม่ได้กรอกยอดเงินจริง">
          <p><a href="#fund-entries">กรอกยอดบัญชีร้านรวมเงินสด</a>ก่อน ระบบจึงจะบอกได้ว่าเงินขาดเกินเท่าไร และแบ่งกำไรได้เท่าไร</p>
        </DataAlert>
      )}
      {gaps.length > 0 && (
        <DataAlert title="รายจ่ายบางเดือนยังลงไม่ครบ กำไรจริงจะต่ำกว่านี้">
          <p>{gaps.map((g) => `${thaiMonthShort(g.label)} ${g.text}`).join(' / ')}</p>
        </DataAlert>
      )}

      <div className="kpis">
        <Kpi label="เงินที่ควรมี" value={fmtMoney(f.expected)} sub={`ณ ${thaiDate(f.asOf)}`} />
        <Kpi label="ยอดเงินจริง" value={none ? '—' : fmtMoney(f.available)} sub={none ? 'ยังไม่ได้กรอก' : `นับเมื่อ ${thaiDate(f.balance.entry_date)}`} />
        <Kpi label="ควรเก็บสำรอง" value={fmtMoney(f.reserve)} sub={f.custom ? 'ตั้งเอง' : 'ระบบคำนวณ'} />
        <Kpi label="แบ่งกำไรได้อีก" value={none || !f.base ? '—' : fmtMoney(f.payout)} tone={f.payout > 0 ? 'good' : undefined}
          sub={none ? 'รอยอดเงินจริง' : !f.base ? 'รอปิดปี' : f.payout > 0 ? shares.length ? `รวม ${shares.length} คน ตามหุ้น` : 'รวมทุกคน' : 'ยังไม่ควรแบ่ง'} />
      </div>

      <div style={twoCol}>
        <div className="card">
          <div className="card-head"><h2>ที่มาของเงินที่ควรมี</h2></div>
          <ul className="rows">
            <Line label="กำไรสะสมทุกเดือน" value={f.profit} />
            <Line label="หุ้นส่วนเติมเงิน" value={f.topups} />
            <Line label="แบ่งกำไรไปแล้ว" value={-f.paidOut} />
            <Line label="คืนค่าเปิดร้านแล้ว" value={-f.returned} />
            <Line label="เงินที่ควรมี" value={f.expected} strong />
            {!none && <Line label={`ยอดเงินจริง ${thaiDate(f.balance.entry_date)}`} value={f.actual} />}
            {!none && <Line label={f.diff < 0 ? 'เงินจริงน้อยกว่าที่ควรมี' : 'เงินจริงมากกว่าที่ควรมี'} value={Math.abs(f.diff)} strong tone={f.diff < 0 ? 'money-loss' : 'money-profit'} />}
          </ul>
          <p className="muted" style={foot}>
            {!none && !f.monthEnd ? 'วันที่นับเงินไม่ใช่สิ้นเดือน ยอดขายของเดือนนั้นยังไม่ถูกนับ ส่วนต่างจึงคลาดได้ ' : ''}
            ค่าเปิดร้าน {fmtMoney(costTotal)} บาทไม่ได้หักในยอดนี้ ถ้าเอาเงินร้านไปคืนให้ลงเป็น &quot;คืนค่าเปิดร้าน&quot;
          </p>
        </div>

        <div className="card">
          <div className="card-head"><h2>ควรเก็บและแบ่งเท่าไร</h2></div>
          <ul className="rows">
            <Line label={`ค่าใช้จ่ายร้าน ${RESERVE_MONTHS} เดือน`} value={f.auto.cost * RESERVE_MONTHS} />
            <Line label="VAT เฉลี่ย 1 เดือน" value={f.auto.vat} />
            <Line label={f.custom ? 'เงินสำรองที่ตั้งเอง' : 'เงินสำรอง ปัดขึ้นหลักหมื่น'} value={f.reserve} strong />
            {f.base && <Line label={`กำไรปี ${by(f.base.year)}`} value={f.base.profit} />}
            {f.base && <Line label={`เพดานแบ่ง ${PAYOUT_RATE * 100}%${f.paid ? ' หักที่แบ่งแล้ว' : ''}`} value={f.cap} />}
            {!none && <Line label={f.short ? 'ยังขาดจากเงินสำรอง' : 'เงินเหลือหลังสำรอง'} value={f.short || f.spare} />}
            {!none && f.base && <Line label="แบ่งได้รวมทุกคน" value={f.payout} strong />}
          </ul>
          <p className="muted" style={foot}>
            แบ่งได้ไม่เกินเงินที่เหลือหลังสำรองและไม่เกินเพดาน ปัดลงหลักพัน ยังไม่หักภาษี เป็นกรอบคำนวณ ให้สำนักงานบัญชียืนยันกำไรสะสมก่อนแบ่ง
          </p>
        </div>
      </div>

      <FundShares rows={shares} payout={f.base ? f.payout : null} />

      <div className="card">
        <div className="card-head"><h2>กำไรขาดทุนรายปี</h2></div>
        <div className="card-body">
          <table className="pnl">
            <thead><tr><th scope="col">บาท</th>{years.map((y) => <th key={y.year} scope="col">ปี {by(y.year)}<small>{y.count} เดือน</small></th>)}</tr></thead>
            <tbody>
              {lines.map((r) => (
                <tr key={r.k} className={r.strong ? 'total' : undefined}>
                  <th scope="row">{r.label}</th>
                  {years.map((y) => <td key={y.year} className={r.strong ? (y[r.k] < 0 ? 'money-loss' : 'money-profit') : undefined}>{fmtMoney(y[r.k])}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted" style={{ fontSize: 'var(--fs-sm)', margin: '12px 0 0' }}>
            ยังไม่หักค่าเสื่อมและภาษีเงินได้ VAT ใช้ยอดที่ลงในหน้าค่าดำเนินการ ซึ่งบางเดือนเป็นยอดประมาณ
          </p>
        </div>
      </div>

      <BarChart tone="profit" title="กำไร 12 เดือนล่าสุด" items={recent.map((m) => {
        const g = gaps.find((x) => x.label === m.label);
        return { key: m.label, name: thaiMonth(m.label), tick: thaiMonthShort(m.label, false), value: m.profit, muted: !!g, note: g ? 'ข้อมูลยังไม่ครบ' : '' };
      })} summary={gaps.length ? 'สีจาง = ข้อมูลยังไม่ครบ' : ''} />

      <FundEntries rows={entries} today={today} />
    </>
  );
}

function Line({ label, value, strong, tone = '' }) {
  const T = strong ? 'strong' : 'span';
  return (
    <li style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
      <T>{label}</T>
      <T className={tone} style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{fmtMoney(value || 0)}</T>
    </li>
  );
}
const twoCol = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))', gap: '0 var(--space-5)', alignItems: 'start' };
const foot = { fontSize: 'var(--fs-sm)', margin: 0, padding: 'var(--space-3) var(--space-5) var(--space-4)', borderTop: '1px solid var(--color-border)' };
