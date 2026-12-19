const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const ts = require('typescript');
const root = path.resolve(__dirname, '../../src');
function compile(file) { return ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX } }).outputText; }
const time = {}; vm.runInNewContext(compile('lib/ui/attendance-date-time.ts'), { exports: time, Intl, Date, Set, Number, Error });
function harness(zone) {
  const state = []; let index = 0; let sent;
  const react = { useSyncExternalStore(_subscribe, getSnapshot) { return getSnapshot(); }, useState(initial) { const i = index++; if (!(i in state)) state[i] = initial; return [state[i], value => { state[i] = typeof value === 'function' ? value(state[i]) : value; }]; }, useRef(initial) { const i = index++; if (!(i in state)) state[i] = { current: initial }; return state[i]; } };
  const jsx = (type, props) => ({ type, props: props || {} });
  const modules = { react, 'react/jsx-runtime': { jsx, jsxs: jsx }, 'next/navigation': { useRouter: () => ({}) }, '@/components/patterns/action-feedback-provider': { useActionFeedback: () => null }, '@/components/patterns/action-feedback-receipt': { rememberActionSuccess: () => {} }, '@/lib/ui/api-error-message': { mutationErrorMessage: () => 'error' }, '@/components/patterns/form-section': { FormSection: 'section' }, '@/lib/ui/attendance-date-time': time };
  const exports = {};
  vm.runInNewContext(compile('app/hr-admin/attendance-records/attendance-record-form.tsx'), { exports, require: name => { if (!modules[name]) throw Error(name); return modules[name]; }, fetch: async (_url, options) => { sent = JSON.parse(options.body); return { ok: true, json: async () => ({}) }; }, JSON, Error });
  const initial = { status: 'present', source: 'manual', shift_id: null, check_in_at: '2028-02-09T09:00', check_out_at: '2028-02-09T17:00', work_duration_hours: '8', overtime_hours: '0', late_minutes: 0, early_exit_minutes: 0, is_regularized: false, is_locked: false, notes: '' };
  const props = { initialValue: initial, options: { timezone: zone, attendance_statuses: [], attendance_sources: [], shifts: [] }, itemId: 'synthetic', onSaved: async () => true };
  const render = () => { index = 0; return exports.AttendanceRecordForm(props); };
  const find = (node, predicate) => { if (!node || typeof node !== 'object') return null; if (predicate(node)) return node; for (const child of [].concat(node.props?.children || [])) { const result = find(child, predicate); if (result) return result; } return null; };
  return { render, find, getSent: () => sent };
}
for (const [zone, expected] of [['Asia/Kolkata', '2028-02-09T04:30:00.000Z'], ['UTC', '2028-02-09T10:00:00.000Z'], ['America/New_York', '2028-02-09T15:00:00.000Z']]) {
  test(`${zone} form submits edited time once and omits unchanged time`, async () => {
    const h = harness(zone); let tree = h.render(); const input = h.find(tree, x => x.type === 'input' && x.props.type === 'datetime-local'); input.props.onChange({ target: { value: '2028-02-09T10:00' } }); tree = h.render(); await tree.props.onSubmit({ preventDefault() {} }); assert.equal(h.getSent().check_in_at, expected); assert.equal('check_out_at' in h.getSent(), false);
  });
}
test('DST gap stops form submission', async () => {
  const h = harness('America/New_York'); let tree = h.render(); const input = h.find(tree, x => x.type === 'input' && x.props.type === 'datetime-local'); input.props.onChange({ target: { value: '2028-03-12T02:30' } }); tree = h.render(); await tree.props.onSubmit({ preventDefault() {} }); assert.equal(h.getSent(), undefined); tree = h.render(); assert.ok(h.find(tree, x => x.type === 'span' && typeof x.props.children === 'string' && x.props.children.includes('does not exist')));
});
test('DST fold stops form submission', async () => {
  const h = harness('America/New_York'); let tree = h.render(); const input = h.find(tree, x => x.type === 'input' && x.props.type === 'datetime-local'); input.props.onChange({ target: { value: '2028-11-05T01:30' } }); tree = h.render(); await tree.props.onSubmit({ preventDefault() {} }); assert.equal(h.getSent(), undefined); tree = h.render(); assert.ok(h.find(tree, x => x.type === 'span' && typeof x.props.children === 'string' && x.props.children.includes('occurs twice')));
});
test('unchanged fields are omitted rather than reserialized', async () => {
  const h = harness('Asia/Kolkata'); const tree = h.render(); await tree.props.onSubmit({ preventDefault() {} }); assert.equal('check_in_at' in h.getSent(), false); assert.equal('check_out_at' in h.getSent(), false);
});
