'use server';

import { requireCap } from '../../../lib/access';

const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');

// ยอดที่บันทึกไว้ในช่วงของไฟล์บิล — อ่านอย่างเดียว RLS ของผู้ใช้เป็นด่านจริง
export async function loadRecordedSales(from, to) {
  if (!isDate(from) || !isDate(to) || to < from) return { status: 'error', message: 'ช่วงวันที่ไม่ถูกต้อง' };
  if (Date.parse(to) - Date.parse(from) > 366 * 86400000) return { status: 'error', message: 'ไฟล์ยาวเกิน 1 ปี แยกไฟล์ให้สั้นลงแล้วลองใหม่' };
  const access = await requireCap('/analytics', 'view');
  if (!access.allowed) return { status: 'error', message: access.message };
  const { data, error } = await access.supabase
    .from('sales_daily')
    .select('date, cash_amount, kshop_amount, lineman_before_gp, pastry_pieces, free_cups')
    .gte('date', from).lte('date', to).order('date');
  if (error) return { status: 'error', message: 'โหลดยอดที่บันทึกไม่สำเร็จ ลองเลือกไฟล์อีกครั้ง' };
  return { status: 'ok', sales: data || [] };
}
