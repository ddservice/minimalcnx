-- ================================================================
-- check_migrations.sql — เช็คว่า SQL ไฟล์ไหนถูกรันบน Supabase ไปแล้วบ้าง
-- อ่านอย่างเดียว ไม่แก้อะไร รันซ้ำได้ตลอด (วางใน SQL Editor แล้วกด Run)
-- true = รันแล้ว / false = ยังไม่ได้รัน
-- ================================================================
select
  exists (select 1 from storage.buckets where id = 'sales-close-evidence' and not public) as add_sales_close_evidence,
  (to_regclass('public.sales_day_edit_grants') is not null and exists
    (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
      and p.proname = 'fn_guard_sales_day' and p.prosrc like '%fn_can_edit_sales_today%')) as add_sales_day_edit_grants,
  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'documents' and column_name = 'expense_id') as add_expense_documents,
  (exists (select 1 from pg_trigger where tgname = 'tr_sales_day_guard')
    and (select count(*) = 3 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname in ('get_monthly_summary','get_months_kpis','upsert_opex_item')
        and p.prosrc like '%-- page_cap_boundary%')) as harden_sales_staff,
  exists (select 1 from pg_trigger where tgname = 'tr_profiles_guard_self_update')          as harden_security,
  (select column_name is not null from information_schema.columns
     where table_schema = 'public' and table_name = 'audit_log'
       and column_name = 'ip_address')                                                       as add_audit_context,
  (to_regclass('public.branches')        is not null)                                        as add_loyalty_system,
  exists (select 1 from pg_trigger where tgname = 'tr_customers_guard_points')               as harden_loyalty_rls,
  (to_regprocedure('public.loyalty_void_transaction(uuid,text)') is not null)                 as harden_loyalty_writes,
  exists (select 1 from pg_indexes where schemaname = 'public'
            and indexname = 'idx_point_tx_created_at')                                       as add_loyalty_indexes,
  (to_regprocedure('public.fn_can_loyalty_staff()') is not null)                              as harden_loyalty_reads,
  (to_regclass('public.loyalty_rewards') is not null)                                        as add_loyalty_rewards,
  exists (select 1 from information_schema.columns
            where table_schema = 'public' and table_name = 'customers'
              and column_name = 'privacy_consent_at')                                        as add_customer_privacy_consent,
  (to_regprocedure('public.get_months_kpis(text[])') is not null)                             as add_analytics_range_kpis,
  exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'expenses'
            and policyname = 'expenses: delete manager+')                                    as fix_bugs,
  exists (select 1 from information_schema.columns
            where table_schema = 'public' and table_name = 'sales_daily'
              and column_name = 'free_cup_evidence_url')                                     as add_free_cup_actual_cost,
  (to_regprocedure('public.loyalty_redeem_reward(uuid,text,uuid)') is not null)               as harden_loyalty_integrity,
  exists (select 1 from pg_indexes where schemaname = 'public'
            and indexname = 'idx_expenses_date_item_null')                                   as optimize_queries,
  (to_regprocedure('public.cleanup_old_audit_logs(integer)') is not null)                     as maintenance_audit_log,
  exists (select 1 from information_schema.columns
            where table_schema = 'public' and table_name = 'audit_log'
              and column_name = 'session_id')                                                as add_audit_forensics,
  -- ⚠️ ช่องนี้ต่างจากช่องบน และสำคัญกว่า: มันดู "เนื้อฟังก์ชัน" ไม่ใช่แค่คอลัมน์
  -- การรัน harden_security.sql หรือ add_audit_context.sql ซ้ำ จะเขียนทับ fn_audit_log
  -- ด้วยรุ่นเก่าที่ไม่รู้จักคอลัมน์ใหม่ — คอลัมน์ยังอยู่ ช่องบนจึงยัง true
  -- แต่ audit จะหยุดบันทึก session/อีเมล/เบราว์เซอร์แบบเงียบๆ ตั้งแต่วินาทีนั้น
  -- ถ้าช่องบน true แต่ช่องนี้ false → รัน sql/add_audit_forensics.sql ซ้ำทันที
  (exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname = 'fn_audit_log'
              and p.prosrc like '%session_id%')
   and exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname = 'fn_audit_log_config'
              and p.prosrc like '%session_id%'))                                             as audit_trigger_current,
  (to_regclass('public.price_list') is null
     and to_regclass('public.employees') is null
     and to_regclass('public.payroll_monthly') is null)                                      as cleanup_legacy_tables,
  -- ไฟล์รุ่นแรก (เพิ่มช่องเช็ค 2026-10-12 — เดิมไม่มีใครยืนยันได้ว่ารันแล้วหรือยัง)
  exists (select 1 from information_schema.columns
            where table_schema = 'public' and table_name = 'expenses'
              and column_name = 'unit')                                                      as add_unit_column,
  exists (select 1 from information_schema.columns
            where table_schema = 'public' and table_name = 'profiles'
              and column_name = 'email')                                                     as add_email_to_profiles,
  exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname = 'admin_create_user')                  as admin_user_functions,
  -- คลังเอกสาร: ตาราง + bucket ต้องเป็น private (public = false) ถึงจะนับว่าผ่าน
  (to_regclass('public.documents') is not null
     and exists (select 1 from storage.buckets where id = 'documents' and public = false))  as add_documents,
  -- trigger รุ่นแรกที่เชื่อ role จากข้อมูลที่ผู้สมัครส่งมาเอง — ต้อง "ไม่มี" ถึงจะผ่าน
  -- ถ้า false: รันบรรทัด drop trigger ใน sql/new_instance_finalize.sql (ส่วนที่ 1) และปิด signup ใน Supabase Auth
  not exists (select 1 from pg_trigger
               where tgrelid = 'auth.users'::regclass
                 and tgname = 'on_auth_user_created')                                        as signup_trigger_removed,
  -- แยกดูเฉพาะ index ใบเสร็จซ้ำ: ถ้า harden_loyalty_integrity = true แต่ช่องนี้ = false
  -- แปลว่าตอนรันมีใบเสร็จซ้ำค้างอยู่ ไฟล์เลยข้ามการสร้าง index ให้ (ดู NOTICE ตอนรัน)
  exists (select 1 from pg_indexes where schemaname = 'public'
            and indexname = 'uidx_point_tx_earn_receipt')                                    as receipt_unique_index,
  (to_regprocedure('public.get_missing_sales_days()') is not null)                           as add_missing_sales_days,
  (to_regclass('public.sales_closings') is not null
    and to_regclass('public.platform_settlements') is not null
    and to_regclass('public.platform_receipts') is not null
    and to_regclass('public.reconciliation_commands') is not null
    and to_regprocedure('public.sales_closing_state(date)') is not null
    and to_regprocedure('public.platform_reconciliation_state(date)') is not null
    and to_regprocedure('public.reconciliation_command(text,jsonb,uuid)') is not null)       as add_sales_reconciliation,
  (to_regclass('public.bakery_invoices') is not null
    and to_regclass('public.bakery_pos_imports') is not null
    and to_regclass('public.bakery_item_mappings') is not null
    and exists(select 1 from information_schema.columns where table_schema='public' and table_name='expenses' and column_name='bakery_invoice_id')) as add_bakery_cost_review,
  -- ต้นทุนเปิดร้าน: ต้องเปิด RLS และมี policy เดียว (admin only)
  exists (select 1 from pg_class c where c.oid = to_regclass('public.startup_costs') and c.relrowsecurity
            and (select count(*) from pg_policies where schemaname = 'public' and tablename = 'startup_costs') = 1) as add_startup_costs,
  (position('2025-07-01' in coalesce(pg_get_functiondef(to_regprocedure('public.fn_guard_sales_day()')), '')) > 0) as add_lineman_rate_2025,
  exists (select 1 from pg_class c where c.oid = to_regclass('public.partner_fund_entries') and c.relrowsecurity
            and (select count(*) from pg_policies where schemaname = 'public' and tablename = 'partner_fund_entries') = 1)
  and exists (select 1 from pg_class c where c.oid = to_regclass('public.partner_shares') and c.relrowsecurity
            and (select count(*) from pg_policies where schemaname = 'public' and tablename = 'partner_shares') = 1) as add_partner_fund;
