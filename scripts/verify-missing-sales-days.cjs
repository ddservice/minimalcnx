// ทดสอบ sql/add_missing_sales_days.sql บน PGlite แยก (ไม่แตะข้อมูลจริง) — ตั้ง PGLITE_MODULE_PATH
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { PGlite } = require(process.env.PGLITE_MODULE_PATH || '@electric-sql/pglite');

(async () => {
  const { recentMissingDays } = await import('../lib/data-quality.js');
  const db = new PGlite();
  await db.exec(`create role authenticated; create role anon;
    create table sales_daily(date date unique, recorded_by uuid);
    alter table sales_daily enable row level security;
    create policy today_only on sales_daily for select to authenticated using (date = (now() at time zone 'Asia/Bangkok')::date);
    grant select on sales_daily to authenticated;
    create function fn_page_cap(text,text) returns boolean language sql stable as $$ select current_setting('app.ok', true) = '1' $$;`);
  const sql = readFileSync('sql/add_missing_sales_days.sql', 'utf8');
  await db.exec(sql); await db.exec(sql);
  const today = (await db.query("select ((now() at time zone 'Asia/Bangkok')::date)::text d")).rows[0].d;
  const ago = (n) => new Date(Date.parse(`${today}T00:00:00Z`) - n * 86400000).toISOString().slice(0, 10);
  const call = async () => (await db.query('select d::text from get_missing_sales_days() d')).rows.map((r) => r.d);

  await db.exec("select set_config('app.ok','1',false); set role authenticated");
  assert.deepEqual(await call(), []); // ร้านใหม่ยังไม่มีข้อมูล
  for (const set of [[10, 9, 7, 1], [40, 3], [14, 13], [0]]) {
    await db.exec('reset role; truncate sales_daily');
    for (const n of set) await db.query('insert into sales_daily(date) values ($1)', [ago(n)]);
    await db.exec('set role authenticated');
    assert.deepEqual(await call(), recentMissingDays(today, set.map(ago)));
  }
  await db.exec("select set_config('app.ok','0',false)");
  await assert.rejects(call());
  await db.exec("reset role; select set_config('app.ok','1',false); set role anon");
  await assert.rejects(call());
  console.log('missing-sales-days: all checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
