'use server';

import { revalidatePath } from 'next/cache';
import { loadAccess } from '../../../lib/access';
import { stampAuditContext } from '../../../lib/audit';
import { parseStartupCost } from '../../../lib/startup-costs';

const PATH = '/admin/costs';
const DENY = { status: 'error', message: 'เฉพาะ Super Admin เท่านั้น' };

// defense-in-depth — ด่านจริงคือ RLS ของตาราง startup_costs (sql/add_startup_costs.sql)
async function guard() {
  const a = await loadAccess();
  if (!a.user || a.profile?.is_active === false) return null;
  if (!a.isAdmin) return null;
  await stampAuditContext(a.supabase, PATH);
  return a;
}

export async function saveStartupCostAction(id, input) {
  const acc = await guard();
  if (!acc) return DENY;
  const { row, error: invalid } = parseStartupCost(input);
  if (invalid) return { status: 'error', message: invalid };

  const table = acc.supabase.from('startup_costs');
  const { data, error } = id
    ? await table.update({ ...row, updated_at: new Date().toISOString() }).eq('id', String(id)).select('id')
    : await table.insert({ ...row, sort_order: 10000 }).select('id');
  if (error) return { status: 'error', message: error.message };
  if (!data?.length) return { status: 'error', message: 'บันทึกไม่สำเร็จ ไม่พบรายการหรือไม่มีสิทธิ์' };
  revalidatePath(PATH);
  return { status: 'ok', message: id ? 'แก้ไขรายการเรียบร้อย' : `เพิ่ม "${row.item_name}" เรียบร้อย` };
}

export async function deleteStartupCostAction(id) {
  const acc = await guard();
  if (!acc) return DENY;
  const { data, error } = await acc.supabase.from('startup_costs').delete().eq('id', String(id || '')).select('id');
  if (error) return { status: 'error', message: error.message };
  if (!data?.length) return { status: 'error', message: 'ลบไม่สำเร็จ ไม่พบรายการหรือไม่มีสิทธิ์' };
  revalidatePath(PATH);
  return { status: 'ok', message: 'ลบรายการเรียบร้อย' };
}
