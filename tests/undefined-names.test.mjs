// ชื่อที่เรียกใช้แต่ไม่ได้ import — next build ไม่จับ และจะพังตอนเปิดใช้จริงเท่านั้น
// เคสจริง: app/export/route.js ขาด import thaiMonth ทำให้ปุ่ม Excel พังตั้งแต่ 26 ธ.ค. 2569
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { parseSync } = require('next/dist/compiled/babel/core');
const traverse = require('next/dist/compiled/babel/traverse').default;

const KNOWN = new Set([...Object.getOwnPropertyNames(globalThis), 'undefined', 'arguments', 'process', 'window', 'document',
  'localStorage', 'sessionStorage', 'location', 'history', 'navigator', 'alert', 'confirm', 'requestAnimationFrame',
  'cancelAnimationFrame', 'FileReader', 'Image', 'HTMLElement', 'getComputedStyle']);

function undefinedNames(code, filename) {
  const ast = parseSync(code, { filename, babelrc: false, configFile: false, sourceType: 'module', parserOpts: { plugins: ['jsx'] } });
  let globals = [];
  traverse(ast, { Program(path) { globals = Object.keys(path.scope.globals); path.stop(); } });
  return globals.filter((name) => !KNOWN.has(name));
}

test('จับชื่อที่ไม่ได้ import ได้ทั้งฟังก์ชันและ component', () => {
  assert.deepEqual(undefinedNames('export const a = (x) => <Icon n={thaiMonth(x)} />;', 'a.js').sort(), ['Icon', 'thaiMonth']);
  assert.deepEqual(undefinedNames("import { b } from './b'; export const a = (x) => b(x);", 'a.js'), []);
});

test('ทุกไฟล์ใน app lib components ไม่มีชื่อที่ลืม import', () => {
  const bad = ['app', 'lib', 'components'].flatMap((dir) => readdirSync(dir, { recursive: true })
    .filter((f) => f.endsWith('.js'))
    .map((f) => `${dir}/${f}`.replaceAll('\\', '/'))
    .map((f) => [f, undefinedNames(readFileSync(f, 'utf8'), f)]))
    .filter(([, names]) => names.length);
  assert.deepEqual(bad, []);
});
