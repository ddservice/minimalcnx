import { readBusinessConfig } from '../../../lib/config-store';
import { monthPnl } from '../../../lib/partner-fund';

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

/** ข้อมูลร่วมของ /admin/fund และ /admin/fund/report — คืน { problem } เมื่อโหลดไม่ได้ */
export async function loadFund(supabase, today) {
  const [entriesRes, sharesRes, firstRes, opexDefaults] = await Promise.all([
    supabase.from('partner_fund_entries').select('id, kind, entry_date, amount, profit_year, partner, note, created_at')
      .order('entry_date', { ascending: false }).order('created_at', { ascending: false }).limit(1000),
    supabase.from('partner_shares').select('id, name, capital, note').order('created_at').order('id').limit(100),
    supabase.from('sales_daily').select('date').order('date').limit(1),
    readBusinessConfig(supabase, 'opex_defaults', {}),
  ]);
  const tableError = entriesRes.error || sharesRes.error;
  if (tableError) return { problem: ['42P01', 'PGRST205'].includes(tableError.code) ? 'sql' : 'load' };
  const labels = firstRes.data?.[0] ? closedMonths(String(firstRes.data[0].date), today) : [];
  const kpis = labels.length ? await supabase.rpc('get_months_kpis', { p_month_labels: labels }) : { data: { months: [] } };
  if (firstRes.error || kpis.error) return { problem: 'load' };
  const raw = new Map((kpis.data?.months || []).map((r) => [r.month, r]));
  const months = labels.map((l) => monthPnl(raw.get(l) || { month: l }, opexDefaults)).filter((m) => m.hasData);
  return { months, raw, entries: entriesRes.data || [], shares: sharesRes.data || [] };
}

export function FundProblem({ kind }) {
  return (
    <div className="card"><div className="card-body">
      <strong>ยังใช้หน้านี้ไม่ได้</strong>
      <p className="muted" style={{ fontSize: 'var(--fs-base)', marginTop: 6 }}>
        {kind === 'sql'
          ? <>ยังไม่ได้รัน <code>sql/add_partner_fund.sql</code> ใน Supabase SQL Editor รันแล้วโหลดหน้านี้ใหม่</>
          : 'โหลดข้อมูลไม่สำเร็จ กรุณาโหลดหน้านี้ใหม่'}
      </p>
    </div></div>
  );
}
