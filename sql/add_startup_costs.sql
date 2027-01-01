-- ================================================================
-- add_startup_costs.sql — ต้นทุนเปิดร้าน (หน้า /admin/costs)
-- เงินลงทุนเปิดร้าน: อุปกรณ์ ตกแต่ง แฟรนไชส์ ของใช้ — ไม่รวมในรายจ่าย/กำไรรายเดือน
-- รันใน Supabase SQL Editor — Idempotent รันซ้ำได้
-- ต้องรันหลัง harden_security.sql และ add_audit_forensics.sql (ใช้ fn_audit_log)
--
-- เห็น/เพิ่ม/แก้/ลบได้เฉพาะ role = 'admin' ที่บัญชียังเปิดใช้ — co-admin ลงไปไม่เห็นแม้เรียก API ตรง
-- ประวัติการแก้ไขอยู่ใน audit_log ซึ่งอ่านได้เฉพาะ admin เช่นกัน
-- ⚠️ ห้าม commit ข้อมูลจริงของร้านลงไฟล์นี้
-- ================================================================

create table if not exists public.startup_costs (
  id            uuid          primary key default gen_random_uuid(),
  grp           text          not null check (grp in ('setup', 'supplies')),
  item_name     text          not null check (length(btrim(item_name)) between 1 and 200),
  detail        text,                       -- รุ่น / ตัวเลือก
  vendor        text,                       -- ร้านที่ซื้อ
  paid_by       text,                       -- คนสั่ง/คนจ่าย
  quantity      numeric(12,3) check (quantity >= 0),
  unit_price    numeric(12,2) check (unit_price >= 0),
  total_amount  numeric(12,2) not null default 0 check (total_amount >= 0),
  purchased_on  date,
  settled       boolean       not null default false,  -- เคลียร์เงินกันแล้ว
  note          text,
  link          text check (link is null or link ~ '^https://'),
  sort_order    integer       not null default 0,
  source_ref    text          unique,       -- แถวในชีตเดิม กันนำเข้าซ้ำ
  created_by    uuid          references public.profiles(id) on delete set null default auth.uid(),
  created_at    timestamptz   not null default now(),
  updated_at    timestamptz   not null default now()
);

create index if not exists idx_startup_costs_order on public.startup_costs (grp, sort_order, created_at);

alter table public.startup_costs enable row level security;
revoke all on public.startup_costs from anon, authenticated;
grant select, insert, update, delete on public.startup_costs to authenticated;

drop policy if exists "startup_costs: admin only" on public.startup_costs;
create policy "startup_costs: admin only"
  on public.startup_costs for all to authenticated
  using (exists (select 1 from public.profiles p
                  where p.id = auth.uid() and p.role = 'admin' and p.is_active))
  with check (exists (select 1 from public.profiles p
                  where p.id = auth.uid() and p.role = 'admin' and p.is_active));

drop trigger if exists tr_audit_startup_costs on public.startup_costs;
create trigger tr_audit_startup_costs
  after insert or update or delete on public.startup_costs
  for each row execute function public.fn_audit_log();

select 'add_startup_costs applied ✓ — table startup_costs (admin only) + audit trigger' as result;
