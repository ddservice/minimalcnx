'use server';

import { revalidatePath } from 'next/cache';
import { loadAccess } from '../../../lib/access';
import { stampAuditContext } from '../../../lib/audit';
import { parseFundEntry, parseShare } from '../../../lib/partner-fund';

const PATH = '/admin/fund';
const DENY = { status: 'error', message: 'เฉพาะ Super Admin เท่านั้น' };

// defense-in-depth — ด่านจริงคือ RLS ของตาราง partner_fund_entries และ partner_shares (sql/add_partner_fund.sql)
async function guard() {
  const a = await loadAccess();
  if (!a.user || a.profile?.is_active === false) return null;
  if (!a.isAdmin) return null;
  await stampAuditContext(a.supabase, PATH);
  return a;
}

async function save(tableName, parse, id, input) {
  const acc = await guard();
  if (!acc) return DENY;
  const { row, error: invalid } = parse(input);
  if (invalid) return { status: 'error', message: invalid };

  const table = acc.supabase.from(tableName);
  const { data, error } = id
    ? await table.update({ ...row, updated_at: new Date().toISOString() }).eq('id', String(id)).select('id')
    : await table.insert(row).select('id');
  if (error) return { status: 'error', message: error.code === '23505' ? 'มีหุ้นส่วนชื่อนี้แล้ว' : error.message };
  if (!data?.length) return { status: 'error', message: 'บันทึกไม่สำเร็จ ไม่พบรายการหรือไม่มีสิทธิ์' };
  revalidatePath(PATH);
  return { status: 'ok', message: id ? 'แก้ไขรายการเรียบร้อย' : 'บันทึกรายการเรียบร้อย' };
}

async function remove(tableName, id) {
  const acc = await guard();
  if (!acc) return DENY;
  const { data, error } = await acc.supabase.from(tableName).delete().eq('id', String(id || '')).select('id');
  if (error) return { status: 'error', message: error.message };
  if (!data?.length) return { status: 'error', message: 'ลบไม่สำเร็จ ไม่พบรายการหรือไม่มีสิทธิ์' };
  revalidatePath(PATH);
  return { status: 'ok', message: 'ลบรายการเรียบร้อย' };
}

export async function saveFundEntryAction(id, input) { return save('partner_fund_entries', (v) => parseFundEntry(v), id, input); }
export async function deleteFundEntryAction(id) { return remove('partner_fund_entries', id); }
export async function saveShareAction(id, input) { return save('partner_shares', parseShare, id, input); }
export async function deleteShareAction(id) { return remove('partner_shares', id); }
