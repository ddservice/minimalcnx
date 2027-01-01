import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseStartupCost, summarizeStartupCosts } from '../lib/startup-costs.js';

const base = { grp: 'setup', item_name: ' โต๊ะ ' };

test('ยอดรวมที่กรอกชนะการคูณ เพราะบิลจริงมีค่าส่ง', () => {
  assert.equal(parseStartupCost({ ...base, quantity: '5', unit_price: '139', total_amount: '745' }).row.total_amount, 745);
  assert.equal(parseStartupCost({ ...base, quantity: '7', unit_price: '2,400' }).row.total_amount, 16800);
  assert.equal(parseStartupCost({ ...base, quantity: '7', unit_price: '2400', total_amount: '0' }).row.total_amount, 0);
  assert.equal(parseStartupCost(base).row.total_amount, 0);
  assert.equal(parseStartupCost(base).row.item_name, 'โต๊ะ');
});

test('ปฏิเสธค่าที่ผิดรูป', () => {
  for (const bad of [{ grp: 'x' }, { item_name: ' ' }, { total_amount: '-5' }, { total_amount: '1e9' }, { quantity: 'abc' },
    { purchased_on: '2025-02-30' }, { link: 'javascript:alert(1)' }, { total_amount: '99999999999' }]) {
    assert.ok(parseStartupCost({ ...base, ...bad }).error, JSON.stringify(bad));
  }
});

test('รวมยอดแยกกลุ่มไม่มีเศษเพี้ยน', () => {
  const s = summarizeStartupCosts([
    { grp: 'setup', total_amount: '0.10' }, { grp: 'setup', total_amount: 0.2 },
    { grp: 'supplies', total_amount: 7655.57 }, { grp: 'supplies', total_amount: 0 },
  ]);
  assert.deepEqual(s, { total: 7655.87, setup: 0.3, supplies: 7655.57, count: { setup: 2, supplies: 2 }, blank: 1 });
});

test('หน้า, action, เมนู และ RLS ล็อกเฉพาะ admin', () => {
  const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  assert.match(read('app/admin/costs/page.js'), /if \(!isAdmin\) redirect/);
  assert.match(read('app/admin/costs/actions.js'), /if \(!a\.isAdmin\)/);
  const sql = read('sql/add_startup_costs.sql');
  assert.match(sql, /p\.role = 'admin' and p\.is_active/);
  assert.doesNotMatch(sql, /'co-admin'/);
  const before = read('components/sidebar.js').split("href: '/admin/costs'")[0];
  assert.ok(before.lastIndexOf('? [') > before.lastIndexOf('docTab =') && /const tabs = isAdmin/.test(before));
});
