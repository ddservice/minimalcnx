import { redirect } from 'next/navigation';
import { requireSession } from '../../../lib/session';
import AppShell from '../../../components/app-shell';
import PageHeader from '../../../components/page-header';
import CostsClient from './costs-client';

export default async function StartupCostsPage() {
  const { supabase, role, name, isAdmin, allowed } = await requireSession();
  if (!isAdmin) redirect('/dashboard');

  const { data: rows, error } = await supabase
    .from('startup_costs')
    .select('id, grp, item_name, detail, vendor, paid_by, quantity, unit_price, total_amount, purchased_on, settled, note, link')
    .order('sort_order')
    .order('created_at')
    .limit(1000);

  return (
    <AppShell role={role} name={name} isAdmin={isAdmin} allowed={allowed}>
      <PageHeader title="ต้นทุนเปิดร้าน" />
      {error ? (
        <div className="card">
          <div className="card-body">
            <strong>ยังใช้หน้านี้ไม่ได้</strong>
            <p className="muted" style={{ fontSize: 'var(--fs-base)', marginTop: 6 }}>
              {['42P01', 'PGRST205'].includes(error.code)
                ? <>ยังไม่ได้รัน <code>sql/add_startup_costs.sql</code> ใน Supabase SQL Editor รันแล้วโหลดหน้านี้ใหม่</>
                : 'โหลดข้อมูลไม่สำเร็จ กรุณาโหลดหน้านี้ใหม่'}
            </p>
          </div>
        </div>
      ) : (
        <CostsClient rows={rows || []} />
      )}
    </AppShell>
  );
}
