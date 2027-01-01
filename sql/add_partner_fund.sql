-- ================================================================
-- add_partner_fund.sql — เงินกองกลางของหุ้นส่วน (หน้า /admin/fund)
-- partner_shares = ชื่อและเงินลงหุ้นของหุ้นส่วนปัจจุบัน ใช้แบ่งกำไรตามสัดส่วน
-- partner_fund_entries = ยอดเงินจริง เงินที่แบ่งกำไร คืนค่าเปิดร้าน เติมเงิน และเป้าเงินสำรอง — ไม่รวมในรายจ่าย/กำไรรายเดือน
-- รันใน Supabase SQL Editor — Idempotent รันซ้ำได้
-- ต้องรันหลัง harden_security.sql และ add_audit_forensics.sql (ใช้ fn_audit_log)
--
-- เห็น/เพิ่ม/แก้/ลบได้เฉพาะ role = 'admin' ที่บัญชียังเปิดใช้ — co-admin ไม่เห็นแม้เรียก API ตรง
-- ⚠️ ห้าม commit ข้อมูลจริงของร้านลงไฟล์นี้
-- ================================================================

create table if not exists public.partner_fund_entries (
  id           uuid          primary key default gen_random_uuid(),
  kind         text          not null check (kind in ('balance', 'payout', 'capital_return', 'topup', 'reserve')),
  entry_date   date          not null,
  amount       numeric(12,2) not null check (amount >= 0),
  profit_year  integer       check (profit_year between 2020 and 2200),  -- ปี ค.ศ. ของกำไรที่แบ่ง
  partner      text          check (length(partner) <= 100),
  note         text          check (length(note) <= 500),
  created_by   uuid          references public.profiles(id) on delete set null default auth.uid(),
  created_at   timestamptz   not null default now(),
  updated_at   timestamptz   not null default now(),
  check ((kind = 'payout') = (profit_year is not null)),
  check (amount > 0 or kind in ('balance', 'reserve'))
);
create index if not exists idx_partner_fund_entries_date on public.partner_fund_entries (entry_date desc, created_at desc);

alter table public.partner_fund_entries enable row level security;
revoke all on public.partner_fund_entries from anon, authenticated;
grant select, insert, update, delete on public.partner_fund_entries to authenticated;

drop policy if exists "partner_fund_entries: admin only" on public.partner_fund_entries;
create policy "partner_fund_entries: admin only"
  on public.partner_fund_entries for all to authenticated
  using (exists (select 1 from public.profiles p
                  where p.id = auth.uid() and p.role = 'admin' and p.is_active))
  with check (exists (select 1 from public.profiles p
                  where p.id = auth.uid() and p.role = 'admin' and p.is_active));

drop trigger if exists tr_audit_partner_fund_entries on public.partner_fund_entries;
create trigger tr_audit_partner_fund_entries
  after insert or update or delete on public.partner_fund_entries
  for each row execute function public.fn_audit_log();

create table if not exists public.partner_shares (
  id           uuid          primary key default gen_random_uuid(),
  name         text          not null unique check (length(btrim(name)) between 1 and 100),
  capital      numeric(12,2) not null check (capital > 0),
  note         text          check (length(note) <= 500),
  created_by   uuid          references public.profiles(id) on delete set null default auth.uid(),
  created_at   timestamptz   not null default now(),
  updated_at   timestamptz   not null default now()
);

alter table public.partner_shares enable row level security;
revoke all on public.partner_shares from anon, authenticated;
grant select, insert, update, delete on public.partner_shares to authenticated;

drop policy if exists "partner_shares: admin only" on public.partner_shares;
create policy "partner_shares: admin only"
  on public.partner_shares for all to authenticated
  using (exists (select 1 from public.profiles p
                  where p.id = auth.uid() and p.role = 'admin' and p.is_active))
  with check (exists (select 1 from public.profiles p
                  where p.id = auth.uid() and p.role = 'admin' and p.is_active));

drop trigger if exists tr_audit_partner_shares on public.partner_shares;
create trigger tr_audit_partner_shares
  after insert or update or delete on public.partner_shares
  for each row execute function public.fn_audit_log();

select 'add_partner_fund applied ✓ — tables partner_fund_entries, partner_shares (admin only) + audit trigger' as result;
