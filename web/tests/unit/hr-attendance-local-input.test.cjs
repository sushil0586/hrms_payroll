const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const ts = require('typescript');
function load(file, dependencies = {}) {
  const source = fs.readFileSync(path.resolve(__dirname, '../../src', file), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const exports = {};
  vm.runInNewContext(code, { exports, Intl, Date, Set, Number, Error, require: name => dependencies[name] });
  return exports;
}
const time = load('lib/ui/attendance-date-time.ts');
const { attendanceRecordToFormValue } = load('app/hr-admin/attendance-records/form-values.ts', { '@/lib/ui/attendance-date-time': time });
const item = { status: 'present', source: 'manual', shift_id: null, check_in_at: '2028-02-09T03:30:12.345678Z', check_out_at: null, work_duration_hours: '1', overtime_hours: '0', late_minutes: 0, early_exit_minutes: 0, is_regularized: false, is_locked: false, notes: '' };
for (const [zone, local, expected] of [
  ['Asia/Kolkata', '2028-02-09T09:00', '2028-02-09T03:30:00.000Z'],
  ['UTC', '2028-02-09T03:30', '2028-02-09T09:00:00.000Z'],
  ['America/New_York', '2028-02-08T22:30', '2028-02-09T14:00:00.000Z'],
]) {
  test(`${zone}: format stored instant and convert edited time`, () => {
    assert.equal(attendanceRecordToFormValue(item, zone).check_in_at, local);
    assert.equal(time.attendanceInputToUtc('2028-02-09T09:00', zone), expected);
  });
}
test('DST gap and fold are rejected', () => {
  assert.throws(() => time.attendanceInputToUtc('2028-03-12T02:30', 'America/New_York'), /does not exist/);
  assert.throws(() => time.attendanceInputToUtc('2028-11-05T01:30', 'America/New_York'), /occurs twice/);
});
test('unavailable company timezone cannot yield an assumed input', () => {
  assert.equal(attendanceRecordToFormValue(item).check_in_at, null);
});
