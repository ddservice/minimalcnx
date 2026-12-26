-- วันที่ยังไม่ได้กรอกยอดขายใน 14 วันล่าสุด (ไม่รวมวันนี้) — สำหรับเตือนบนหน้า /sales
-- Staff อ่าน sales_daily ได้เฉพาะวันนี้ (RLS) ฟังก์ชันนี้คืนเฉพาะ "วันที่" ไม่คืนยอดเงินหรือผู้บันทึก
-- รันหลัง harden_sales_staff.sql (ใช้ fn_page_cap) · Idempotent · ต้องให้ผลตรงกับ lib/data-quality.js recentMissingDays()
begin;
create or replace function public.get_missing_sales_days()
returns setof date language plpgsql stable security definer set search_path = '' as $$
declare today date := (statement_timestamp() at time zone 'Asia/Bangkok')::date;
begin
  if not public.fn_page_cap('/sales','view') then raise exception 'ไม่มีสิทธิ์ดูยอดขาย'; end if;
  return query
    select d::date from generate_series(today - 14, today - 1, interval '1 day') d
    where d::date > (select min(s.date) from public.sales_daily s)
      and not exists (select 1 from public.sales_daily s where s.date = d::date)
    order by 1;
end $$;
revoke all on function public.get_missing_sales_days() from public, anon;
grant execute on function public.get_missing_sales_days() to authenticated;
commit;
