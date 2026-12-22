/**
 * Unit tests for the leadership dashboard's planning, cover and capture logic.
 * Run: node fh-dashboard-core.test.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const context = { window: {} };
vm.runInNewContext(readFileSync(new URL('./fh-dashboard-core.js', import.meta.url), 'utf8'), context);
const C = context.window.FHDashboardCore;
const plain = v => JSON.parse(JSON.stringify(v));
let passed = 0;
function test(name, fn) { fn(); passed++; console.log('ok -', name); }

const TUE = new Date(2027, 0, 12); // Tuesday 12 January 2027
const cap = s => plain(C.parseCapture(s, TUE));

test('typed dates', () => {
  const dates = {
    'Order rails today': '2027-01-12', 'Order rails tomorrow': '2027-01-13', 'Order rails friday': '2027-01-15',
    'Order rails by fri': '2027-01-15', 'Order rails tuesday': '2027-01-19', 'Order rails next friday': '2027-01-22',
    'Order rails next week': '2027-01-18', 'Order rails in 3 days': '2027-01-15', 'Order rails in 2 weeks': '2027-01-26',
    'Order rails 14 jan': '2027-01-14', 'Order rails on fri 15 january': '2027-01-15', 'Order rails 3 Sept 2027': '2027-09-03',
    'Order rails 5/2': '2027-02-05', 'Order rails 4 jan': '2028-01-04', 'Order rails next sunday': '2027-01-24'
  };
  for (const [text, date] of Object.entries(dates)) assert.deepEqual(cap(text), { title: 'Order rails', date, high: false }, text);
});
test('words that only look like dates stay in the title', () => {
  for (const t of ['Plan May ball', 'Friday', 'Email about march', 'Book room 31/2', 'Second reading', 'Check 5/6 classes', 'Buy monitor'])
    assert.deepEqual(cap(t), { title: t, date: '', high: false }, t);
});
test('importance mark anywhere', () => {
  assert.deepEqual(cap('! Call office friday'), { title: 'Call office', date: '2027-01-15', high: true });
  assert.deepEqual(cap('Call office friday !'), { title: 'Call office', date: '2027-01-15', high: true });
  assert.equal(cap('Say hello! to class').high, false);
});

const tasks = [
  { id: 'none', title: 'n' }, { id: 'later', dueDate: '2027-02-20' }, { id: 'late', dueDate: '2027-01-08' },
  { id: 'today', dueDate: '2027-01-12' }, { id: 'fri', dueDate: '2027-01-15' }, { id: 'high', priority: 'high' }
];
test('tasks group by when they are due', () => {
  const g = plain(C.groupTasks(tasks, '2027-01-12')).map(x => [x.key, x.tasks.map(t => t.id)]);
  assert.deepEqual(g, [['late', ['late']], ['today', ['today']], ['week', ['fri']], ['later', ['later']], ['none', ['high', 'none']]]);
});
test('a suggested plan keeps what is there and never repeats a task', () => {
  assert.deepEqual(plain(C.suggestPlan([2, 4, 6], { 4: ['late'] }, tasks, '2027-01-12')), { 2: ['today'], 4: ['late'], 6: ['fri'] });
  assert.deepEqual(plain(C.suggestPlan([2, 4], {}, [], '2027-01-12')), {});
});

const staff = [
  { name: 'A. One', short: 'One', department: 'drama', room: 'F1', codes: { 1: '1A', 2: '1B', 3: '' } },
  { name: 'B. Two', short: 'Two', department: 'drama', codes: { 3: '2A' } },
  { name: 'C. Three', short: 'Three', department: 'art', codes: { 1: '3A' } },
  { name: 'D. Four', short: 'Four', department: 'art', codes: {} }
];
test('cover: who is needed, who can do it, and a fair share', () => {
  const absent = ['A. One'];
  const slots = C.coverSlots(staff, absent, null, 3);
  assert.deepEqual(plain(slots.map(s => s.key)), ['A. One|1', 'A. One|2']);
  assert.deepEqual(plain(C.coverOptions(slots[1], staff, absent, {}).map(o => o.short)), ['Two', 'Three', 'Four']);
  assert.deepEqual(plain(C.suggestCover(slots, staff, absent, {})), { 'A. One|1': 'B. Two', 'A. One|2': 'C. Three' });
  assert.match(C.coverText('Tuesday', slots, staff, absent, { 'A. One|1': 'B. Two' }), /Period 1: 1A, F1 - Two\nPeriod 2: 1B, F1 - cover needed/);
});
test('cover: nobody takes two classes at once, and absent staff are never offered', () => {
  const absent = ['A. One', 'C. Three'];
  const slots = C.coverSlots(staff, absent, null, 3);
  const picks = plain(C.suggestCover(slots, staff, absent, {}));
  assert.deepEqual(picks, { 'A. One|1': 'B. Two', 'A. One|2': 'B. Two' });
  assert.ok(!C.coverOptions(slots[1], staff, absent, picks).some(o => o.name === 'B. Two' || o.name === 'A. One'));
});

test('class visits match on surname and ignore drafts', () => {
  const v = plain(C.visitCoverage(staff, [
    { data: { teacher: 'Mr One', date: '2026-10-02' } }, { data: { teacher: 'A One', date: '2026-11-02' } },
    { data: { teacher: 'Two' }, metadata: { status: 'draft' } }, { data: { teacher: 'Threepwood' } }
  ]));
  assert.deepEqual(v.map(x => [x.short, x.count, x.last]), [['One', 2, '2026-11-02'], ['Two', 0, ''], ['Three', 0, ''], ['Four', 0, '']]);
});
test('briefing', () => {
  const t = C.briefingText({ focus: 'Calm starts', events: [{ date: '2027-01-12', title: 'Prelims' }], later: [], meeting: { date: '2027-01-19', code: 'DM 9', title: 'Priorities', prep: ['Data'] } });
  assert.equal(t, 'Focus this week: Calm starts\n\nThis week\n- Tuesday 12 January: Prelims\n\nNext meeting\n- Tuesday 19 January: DM 9, Priorities\nPlease bring or prepare:\n- Data');
  assert.match(C.briefingText({ events: [], later: [] }), /Nothing is on/);
});
test('search', () => {
  const items = [{ label: 'Open calendar' }, { label: 'Calendar' }, { label: 'Tasks', more: 'calendar' }];
  assert.deepEqual(plain(C.search(items, 'calendar').map(i => i.label)), ['Calendar', 'Open calendar', 'Tasks']);
  assert.equal(C.search(items, 'calendar zebra').length, 0);
});
console.log(passed + ' passed');
