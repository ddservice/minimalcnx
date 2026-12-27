import Link from 'next/link';
import { requirePage } from '../../../lib/session';
import AppShell from '../../../components/app-shell';
import PageHeader from '../../../components/page-header';
import DataAlert from '../../../components/data-alert';
import { bangkokToday } from '../../../lib/sales-policy';
import { costPriceBoard } from '../../../lib/cost-prices';
import PriceBoard from './price-board';

const CATEGORIES = ['ต้นทุนวัตถุดิบ', 'ต้นทุนขนมหน้าร้าน'];
const RANGES = [3, 6, 12];
const HISTORY = 18; // โหลดย้อนเกินช่วงที่ดู เพื่อรู้ราคาเดิมก่อนเข้าช่วง
const PAGE = 1000; // Supabase คืนสูงสุด 1,000 แถวต่อครั้ง

async function readExpenses(supabase, since) {
  const out = [];
  for (let at = 0; ; at += PAGE) {
    const { data, error } = await supabase
      .from('expenses')
      .select('id, date, category, item_name, subcategory, unit, unit_price, quantity, total_amount, logged_at, bakery_invoice_id')
      .in('category', CATEGORIES)
      .gte('date', since)
      .order('date').order('id')
      .range(at, at + PAGE - 1);
    if (error) return { rows: out, error };
    out.push(...(data || []));
    if (!data || data.length < PAGE) return { rows: out };
  }
}

function monthsAgo(today, n) {
  const [y, m] = today.split('-').map(Number);
  return new Date(Date.UTC(y, m - n, 1)).toISOString().slice(0, 10);
}

export default async function PricesPage({ searchParams }) {
  const { supabase, role, name, isAdmin, allowed } = await requirePage('/analytics');
  const sp = await searchParams;
  const months = RANGES.includes(Number(sp?.m)) ? Number(sp.m) : 6;
  const today = bangkokToday();
  const { rows, error } = await readExpenses(supabase, monthsAgo(today, HISTORY));

  return (
    <AppShell role={role} name={name} isAdmin={isAdmin} allowed={allowed}>
      <PageHeader title="ราคาต้นทุน">
        <div className="price-tabs">
          {RANGES.map((n) => (
            <Link key={n} className={`link-btn${n === months ? ' on' : ''}`} aria-current={n === months ? 'true' : undefined} href={`/analytics/prices?m=${n}`}>{n} เดือน</Link>
          ))}
        </div>
      </PageHeader>
      {error
        ? <DataAlert title="โหลดรายจ่ายไม่สำเร็จ" role="alert"><p>ลองเปิดหน้านี้ใหม่อีกครั้ง</p></DataAlert>
        : <PriceBoard key={months} items={costPriceBoard(rows, monthsAgo(today, months))} months={months} canOpenExpenses={allowed.includes('/expenses')} />}
    </AppShell>
  );
}
