import { requirePage } from '../../lib/session';
import AppShell from '../../components/app-shell';
import PageHeader from '../../components/page-header';
import { EXPENSE_CATEGORY_VALUES } from '../../lib/expense-categories';
import { canDeleteOnPage } from '../../lib/perms';
import ExpensesClient from './expenses-client';
import Link from 'next/link';
import { hasVat, paidUnitPrice } from '../../lib/cost-prices';
import { lastPurchases } from '../../lib/repeat-purchase';
import { overdueCosts } from '../../lib/data-quality';
import { thaiDate } from '../../lib/format';
import DataAlert from '../../components/data-alert';

function todayISO() {
  const now = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return now.toISOString().slice(0, 10);
}

export default async function ExpensesPage({ searchParams }) {
  const { supabase, role, name, isAdmin, allowed, caps, perms } = await requirePage('/expenses');

  const sp = await searchParams;
  const date = sp?.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : todayISO();
  const initialCategory = EXPENSE_CATEGORY_VALUES.includes(sp?.category)
    ? sp.category
    : EXPENSE_CATEGORY_VALUES[0];

  // รายการที่บันทึกแล้วของวันนี้ (ทุกหมวด) — กรองตามหมวดฝั่ง client
  const { data: existing } = await supabase
    .from('expenses')
    .select('id, category, item_name, subcategory, unit, unit_price, quantity, total_amount, payment_method, bakery_invoice_id')
    .eq('date', date)
    .order('logged_at', { ascending: true });

  const canManageDocuments = role === 'admin' || role === 'co-admin';
  let attachments = [];
  let attachmentsAvailable = false;
  if (canManageDocuments) {
    const { data, error } = await supabase.from('documents')
      .select('id, expense_id, title, file_name').in('expense_id', (existing || []).map(r => r.id).concat('00000000-0000-0000-0000-000000000000'));
    attachments = data || [];
    attachmentsAvailable = !error;
  }

  // catalog: รายการล่าสุดต่อ (หมวด+ชื่อ) พร้อมหน่วย/ราคา — จำหน่วยของสินค้าเดิม
  const { data: recent } = await supabase
    .from('expenses')
    .select('category, item_name, subcategory, unit, unit_price, quantity, total_amount, date, logged_at, payment_method, item_key, bakery_invoice_id')
    // เรียงตามวันที่ซื้อ ไม่ใช่เวลาที่บันทึก — ไม่งั้นข้อมูลเก่าที่นำเข้าทีหลังจะกลายเป็น "ล่าสุด"
    .order('date', { ascending: false })
    .order('logged_at', { ascending: false })
    .limit(800);
  const histMap = {};
  (recent || []).forEach((r) => {
    const nm = (r.item_name || '').trim();
    if (!nm || r.unit_price == null) return;
    const k = `${r.category}|${nm}`;
    histMap[k] = histMap[k] || [];
    if (histMap[k].length < 8) histMap[k].push({ price: Number(r.unit_price), date: r.date || '', paid: paidUnitPrice(r), vat: hasVat(r) });
  });
  const seen = {};
  const catalog = [];
  (recent || []).forEach((r) => {
    const nm = (r.item_name || '').trim();
    if (!nm) return;
    const k = `${r.category}|${nm}`;
    if (seen[k]) return;
    seen[k] = 1;
    catalog.push({
      category: r.category,
      name: nm,
      supplier: r.subcategory || '',
      unit: r.unit || '',
      unit_price: r.unit_price != null ? Number(r.unit_price) : null,
      history: histMap[k] || [],
    });
  });

  const canCreate = !!caps['/expenses'].create;
  const purchases = canCreate
    ? Object.fromEntries(EXPENSE_CATEGORY_VALUES.map((c) => [c, lastPurchases(recent, c, date)]))
    : {};
  const overdue = canCreate ? await overdueCosts(supabase, todayISO()) : {};

  return (
    <AppShell role={role} name={name} isAdmin={isAdmin} allowed={allowed}>
      <PageHeader title="บันทึกรายจ่าย">
        {allowed.includes('/analytics') && <Link className="link-btn" href="/analytics/prices">ราคาต้นทุน</Link>}
        {['admin', 'co-admin'].includes(role) && allowed.includes('/reports') && <Link className="link-btn" href="/expenses/bakery">ต้นทุนและกำไรขนม</Link>}
      </PageHeader>
      {(overdue.materials || overdue.bakery) && (
        <DataAlert title="รายจ่ายค้าง กำไรที่เห็นจะสูงเกินจริงจนกว่าจะลงครบ">
          <ul>
            {overdue.materials && <li>ค่าวัตถุดิบ ลงไว้ถึงวันที่ {thaiDate(overdue.materials.last)} ({overdue.materials.days} วันก่อน)</li>}
            {overdue.bakery && <li>ต้นทุนขนม ลงไว้ถึงวันที่ {thaiDate(overdue.bakery.last)} ({overdue.bakery.days} วันก่อน) แต่ยังขายขนมอยู่</li>}
          </ul>
        </DataAlert>
      )}
      <ExpensesClient
        purchases={purchases}
        date={date}
        initialCategory={initialCategory}
        allExisting={existing || []}
        catalog={catalog}
        access={caps['/expenses']}
        attachments={attachments}
        canManageDocuments={canManageDocuments}
        attachmentsAvailable={attachmentsAvailable}
        canDelete={canDeleteOnPage(role, '/expenses', perms)}
      />
    </AppShell>
  );
}
