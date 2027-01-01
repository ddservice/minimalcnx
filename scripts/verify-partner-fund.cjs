// ทดสอบ sql/add_partner_fund.sql บน PGlite แยก (ไม่แตะข้อมูลจริง) — ตั้ง PGLITE_MODULE_PATH
// ใส่ path ไฟล์ SQL อื่นเป็น argument เพื่อทดสอบไฟล์นำเข้าข้อมูลได้
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { PGlite } = require(process.env.PGLITE_MODULE_PATH || '@electric-sql/pglite');
const U = { admin: 1, off: 2, 'co-admin': 3, manager: 4, staff: 5, loyalty_staff: 6 };
const uid = (k) => `00000000-0000-0000-0000-00000000000${U[k]}`;

(async () => {
  const db = new PGlite();
  await db.exec(`create role authenticated; create role anon; create schema auth;
    grant usage on schema auth to authenticated, anon;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
    create table profiles(id uuid primary key, role text, is_active boolean);
    grant select on profiles to authenticated;
    create table audit_log(table_name text, action text);
    create function fn_audit_log() returns trigger language plpgsql security definer as $$
      begin insert into audit_log values (tg_table_name, tg_op); return coalesce(new, old); end $$;`);
  for (const k of Object.keys(U)) await db.query('insert into profiles values ($1,$2,$3)', [uid(k), k === 'off' ? 'admin' : k, k !== 'off']);
  const sql = readFileSync(process.argv[2] || 'sql/add_partner_fund.sql', 'utf8');
  await db.exec(sql); const n0 = (await db.query('select count(*)::int n from partner_fund_entries')).rows[0].n;
  await db.exec(sql); const n1 = (await db.query('select count(*)::int n from partner_fund_entries')).rows[0].n;
  assert.equal(n0, n1, 'รันซ้ำต้องไม่เพิ่มแถว');
  const totals = (await db.query('select kind, count(*)::int n, sum(amount)::float t from partner_fund_entries group by kind order by kind')).rows;

  const as = async (k) => { await db.exec('reset role'); await db.query("select set_config('app.uid',$1,false)", [k ? uid(k) : '']); await db.exec('set role authenticated'); };
  const ins = () => db.query("insert into partner_fund_entries(kind,entry_date,amount,profit_year) values ('payout','2027-01-01',10,2026) returning id");
  await as('admin');
  const id = (await ins()).rows[0].id;
  assert.equal((await db.query('select * from partner_fund_entries')).rows.length, n1 + 1);
  for (const k of ['co-admin', 'manager', 'staff', 'loyalty_staff', 'off', null]) {
    await as(k);
    assert.equal((await db.query('select * from partner_fund_entries')).rows.length, 0, `${k} ต้องไม่เห็น`);
    await assert.rejects(ins(), /row-level security/, `${k} ต้องเพิ่มไม่ได้`);
    assert.equal((await db.query('update partner_fund_entries set amount=1 returning id')).rows.length, 0);
    assert.equal((await db.query('delete from partner_fund_entries returning id')).rows.length, 0);
  }
  await db.exec('reset role; set role anon');
  await assert.rejects(db.query('select * from partner_fund_entries'), /permission denied/);
  await as('admin');
  assert.equal((await db.query('update partner_fund_entries set amount=20 where id=$1 returning id', [id])).rows.length, 1);
  await assert.rejects(db.query('update partner_fund_entries set amount=-1 where id=$1', [id]));
  for (const bad of ["('payout','2027-01-01',10,null)", "('balance','2027-01-01',10,2026)", "('topup','2027-01-01',0,null)", "('x','2027-01-01',1,null)"])
    await assert.rejects(db.query(`insert into partner_fund_entries(kind,entry_date,amount,profit_year) values ${bad}`), /check constraint/);
  assert.equal((await db.query('delete from partner_fund_entries where id=$1 returning id', [id])).rows.length, 1);
  // partner_shares: ล็อกแบบเดียวกัน
  const addShare = (n) => db.query('insert into partner_shares(name,capital) values ($1,100) returning id', [n]);
  await as('admin');
  await addShare('ทดสอบ');
  await assert.rejects(addShare('ทดสอบ'), /unique/);
  await assert.rejects(db.query("insert into partner_shares(name,capital) values ('ข',0)"), /check constraint/);
  for (const k of ['co-admin', 'manager', 'staff', 'loyalty_staff', 'off', null]) {
    await as(k);
    assert.equal((await db.query('select * from partner_shares')).rows.length, 0, `${k} ต้องไม่เห็นหุ้นส่วน`);
    await assert.rejects(addShare('x'), /row-level security/);
    assert.equal((await db.query('update partner_shares set capital=1 returning id')).rows.length, 0);
    assert.equal((await db.query('delete from partner_shares returning id')).rows.length, 0);
  }
  await db.exec('reset role; set role anon');
  await assert.rejects(db.query('select * from partner_shares'), /permission denied/);
  await as('admin');
  assert.equal((await db.query("update partner_shares set name='ใหม่' where name='ทดสอบ' returning id")).rows.length, 1);
  assert.equal((await db.query("delete from partner_shares where name='ใหม่' returning id")).rows.length, 1);
  const shares = (await db.query('select name, capital::float capital from partner_shares order by created_at, id')).rows;

  await db.exec('reset role');
  assert.equal((await db.query("select count(*)::int n from audit_log where table_name='partner_shares' and action<>'INSERT'")).rows[0].n, 2);
  const log = (await db.query("select action, count(*)::int n from audit_log group by action order by action")).rows;
  assert.deepEqual(log.map((r) => r.action), ['DELETE', 'INSERT', 'UPDATE']);
  console.log('partner-fund: all checks passed', JSON.stringify(totals), JSON.stringify(shares));
})().catch((e) => { console.error(e); process.exit(1); });
