// ทดสอบ sql/add_lineman_rate_2025.sql กับ trigger จริงบน PGlite แยก (ไม่แตะข้อมูลจริง) — ตั้ง PGLITE_MODULE_PATH
// ใส่ path ไฟล์ SQL เตรียมข้อมูล + JSON ยอดนำเข้า เป็น argument เพื่อซ้อมนำเข้าทั้งชุดได้
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { PGlite } = require(process.env.PGLITE_MODULE_PATH || '@electric-sql/pglite');
const read = (f) => readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
const fn = (f, name) => { const s = read(f); const i = s.indexOf(`create or replace function public.${name}(`); assert.ok(i >= 0, name); const e = /\nend;? \$\$;/g; e.lastIndex = i; const m = e.exec(s); return s.slice(i, m.index + m[0].length); };
const A = '00000000-0000-0000-0000-000000000001';

(async () => {
  const db = new PGlite();
  await db.exec(`create role authenticated; create role anon; create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
    create table profiles(id uuid primary key, role text, is_active boolean, created_at timestamptz default now());
    insert into profiles values ('${A}','admin',true);
    create table business_config(key text primary key, value jsonb);
    create table sales_daily(id uuid primary key default gen_random_uuid(), date date unique not null, total_cups int default 0, kshop_amount numeric(12,2) default 0, cash_amount numeric(12,2) default 0,
      shopee_before_gp numeric(12,2) default 0, grab_before_gp numeric(12,2) default 0, lineman_before_gp numeric(12,2) default 0, free_cups int default 0, free_cup_cost numeric(12,2) default 0,
      pastry_pieces int default 0, pastry_revenue numeric(12,2) default 0, net_revenue numeric(12,2) default 0, free_cup_evidence_url text, recorded_by uuid, created_at timestamptz default now(), updated_at timestamptz default now());
    create table expenses(id uuid primary key default gen_random_uuid(), date date not null, month_label text not null default '', category text not null, subcategory text, item_name text not null, item_key text, unit text,
      unit_price numeric(12,2), quantity numeric(10,3) not null default 1, total_amount numeric(12,2) not null, payment_method text not null default 'x', recorded_by uuid references profiles(id));
    create unique index uidx_expenses_opex_item on expenses(month_label, item_key) where item_key is not null;
    create function fn_can_edit_sales_today() returns boolean language sql as $$ select false $$;`);
  await db.exec(fn('sql/harden_sales_staff.sql', 'fn_page_cap'));
  await db.exec(fn('sql/harden_sales_staff.sql', 'fn_guard_expense_page'));
  await db.exec(fn('sql/add_sales_day_edit_grants.sql', 'fn_guard_sales_day'));
  await db.exec(fn('sql/add_free_cup_actual_cost.sql', 'upsert_sales_daily'));
  await db.exec(`create trigger a before insert or update or delete on sales_daily for each row execute function fn_guard_sales_day();
    create trigger b before insert or update or delete on expenses for each row execute function fn_guard_expense_page();`);
  const as = () => db.query("select set_config('request.jwt.claim.sub',$1,false)", [A]);
  const save = async (r) => (await db.query('select (upsert_sales_daily($1)).net_revenue::float n', [JSON.stringify(r)])).rows[0].n;
  const day = (date) => ({ date, total_cups: 1, kshop_amount: 100, cash_amount: 0, shopee_before_gp: 1000, grab_before_gp: 1000, lineman_before_gp: 1000, free_cups: 0, free_cup_cost: 0, pastry_pieces: 0, pastry_revenue: 0, net_revenue: 1 });
  await as();
  assert.equal(await save(day('2025-06-30')), 2115.6); // ก่อนแก้
  const sql = read(process.argv[2] || 'sql/add_lineman_rate_2025.sql');
  await db.query("select set_config('request.jwt.claim.sub','',false)");
  await db.exec(sql); await db.exec(sql);
  await as();
  assert.equal(await save(day('2025-06-30')), 2340.3);
  assert.equal(await save(day('2025-07-01')), 2115.6);
  assert.equal(await save(day('2026-12-31')), 2115.6);
  assert.equal(await save({ ...day('2025-06-30'), net_revenue: 999999 }), 2340.3, 'ยังไม่เชื่อยอดจาก client');
  await db.query("select set_config('request.jwt.claim.sub','',false)");
  await assert.rejects(db.query('select upsert_sales_daily($1)', [JSON.stringify(day('2025-03-01'))]), /กรุณาเข้าสู่ระบบ/);

  if (process.argv[3]) {
    const j = JSON.parse(read(process.argv[3]));
    await as(); await db.exec('delete from sales_daily');
    const K = ['date', 'total_cups', 'kshop_amount', 'cash_amount', 'shopee_before_gp', 'grab_before_gp', 'lineman_before_gp', 'free_cups', 'free_cup_cost', 'pastry_pieces', 'pastry_revenue', 'net_revenue'];
    let maxDiff = 0;
    for (const r of j.S) maxDiff = Math.max(maxDiff, Math.abs(await save(Object.fromEntries(K.map((k, i) => [k, r[i]]))) - r[11]));
    for (const x of j.X) await db.query('insert into expenses(date,category,subcategory,item_name,unit,unit_price,quantity,total_amount) values($1,$2,$3,$4,$5,$6,$7,$8)', x.slice(0, 8));
    const { computeEffectiveOpex } = await import('../lib/opex.js');
    for (const [m, [p]] of Object.entries(j.exp)) {
      const s = (await db.query("select sum(net_revenue)::float n from sales_daily where to_char(date,'YYYY-MM')=$1", [m])).rows[0].n;
      const e = (await db.query("select item_key,category,total_amount::float total_amount from expenses where to_char(date,'YYYY-MM')=$1", [m])).rows;
      const exp = e.filter((x) => !x.item_key).reduce((t, x) => t + x.total_amount, 0) + computeEffectiveOpex(e, {}, true);
      const got = Math.round((s - exp) * 100) / 100;
      console.log(m, got, p, Math.abs(got - p) < 0.06 ? 'ok' : 'DIFF');
      assert.ok(Math.abs(got - p) < 0.06);
    }
    console.log('rehearsal ok, max net diff per day', maxDiff.toFixed(2));
  }
  console.log('lineman-rate: all checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
