import { requirePage } from '../../lib/session';
import AppShell from '../../components/app-shell';
import PageHeader from '../../components/page-header';
import SalesForm from './sales-form';
import ClosingForm from './closing-form';
import Link from 'next/link';
import { readClosing } from '../../lib/reconciliation-store';
import './reconciliation.css';
import { canDeleteOnPage } from '../../lib/perms';
import { readBusinessConfig } from '../../lib/config-store';

import { redirect } from 'next/navigation';
import { bangkokToday, canEditExistingSales } from '../../lib/sales-policy';
import { needsTodayReminder } from '../../lib/data-quality';
import { thaiDate } from '../../lib/format';
import DataAlert from '../../components/data-alert';

export default async function SalesPage({ searchParams }) {
  const { supabase, user, role, name, isAdmin, allowed, caps, perms } = await requirePage('/sales');

  const sp = await searchParams;
  const today = bangkokToday();
  if (role === 'staff' && sp?.date && sp.date !== today) redirect('/sales');
  const date = sp?.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : today;

  const [{ data: existing }, bizInfo, { data: todayEditGranted }, { data: missingDays }] = await Promise.all([
    supabase.from('sales_daily').select('*').eq('date', date).maybeSingle(),
    readBusinessConfig(supabase, 'biz_info', {}),
    role === 'staff' ? supabase.rpc('fn_can_edit_sales_today') : Promise.resolve({ data: false }),
    supabase.rpc('get_missing_sales_days'), // ยังไม่ได้รัน sql/add_missing_sales_days.sql → data = null ไม่แสดงคำเตือน
  ]);
  const missing = missingDays || [];
  const defaultCoffeePrice = Number(bizInfo?.free_cup_cost) || 55;
  const closeState = await readClosing(supabase, date);
  const canManage = ['admin', 'co-admin', 'manager'].includes(role);
  const canClose = canManage ? caps['/sales'].edit
    : caps['/sales'].create && existing?.recorded_by === user.id;

  return (
    <AppShell role={role} name={name} isAdmin={isAdmin} allowed={allowed}>
      <PageHeader title="บันทึกยอดขายรายวัน">
        {canManage && caps['/reports'].view && <Link className="link-btn" href="/sales/settlements">กระทบยอดเงินรับจากแพลตฟอร์ม</Link>}
      </PageHeader>
      {missing.length > 0 && (
        <DataAlert title={`ยังไม่ได้กรอกยอดขาย ${missing.length} วัน`}>
          {role === 'staff'
            ? <p>วันที่ {missing.map((d) => thaiDate(d, false)).join(', ')} · กรอกย้อนหลังเองไม่ได้ ส่งใบ POS ให้ผู้จัดการกรอก</p>
            : <div className="data-alert-actions">{missing.map((d) => <Link key={d} className="link-btn" href={`/sales?date=${d}`}>{thaiDate(d, false)}</Link>)}</div>}
        </DataAlert>
      )}
      {date === today && needsTodayReminder(!!existing) && <DataAlert title="ปิดร้านแล้ว แต่วันนี้ยังไม่ได้กรอกยอดขาย" />}
      {/* key={date} → บังคับ remount ตอนเปลี่ยนวันที่ ไม่งั้น useState ที่ initialize จาก existing
          จะรันแค่ครั้งแรกตอน mount เท่านั้น เปลี่ยนวันที่แล้ว props เปลี่ยนแต่ state ค้างของวันเก่า */}
      <SalesForm
        key={date}
        date={date}
        existing={existing || null}
        defaultCoffeePrice={defaultCoffeePrice}
        access={{ ...caps['/sales'], edit: canEditExistingSales(role, caps['/sales'], todayEditGranted) }}
        todayOnly={role === 'staff'}
        canDelete={canDeleteOnPage(role, '/sales', perms)}
      />
      <ClosingForm key={`${date}:${closeState.closing?.version || 0}`} date={date} sales={existing}
        state={closeState} canCreate={canClose} canAttach={canClose}
        canEdit={canClose && canEditExistingSales(role, caps['/sales'], todayEditGranted)} />
    </AppShell>
  );
}
