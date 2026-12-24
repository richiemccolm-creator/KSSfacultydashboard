/**
 * Unit tests for the leadership dashboard's planning, cover and capture logic.
 * Run: node fh-dashboard-core.test.mjs
 */
import assert from 'node:assert/strict';
import console from 'node:console';
import { readFileSync } from 'node:fs';
import { URL } from 'node:url';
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
test('repeating tasks are read, and made once a week on an open day', () => {
  assert.deepEqual(cap('Check registers every friday !'), { title: 'Check registers', date: '', high: true, repeat: 5 });
  assert.equal(cap('Every friday').repeat, undefined);
  assert.equal(cap('Rest every sunday').repeat, undefined);
  const r = [{ id: 'a', title: 'A', day: 5, last: '' }, { id: 'b', title: 'B', day: 1, last: '' }, { id: 'c', title: 'C', day: 5, last: '2027-01-15' }, { id: 'd', title: 'D', day: 2, last: '2027-01-05' }];
  assert.deepEqual(plain(C.dueRepeats(r, TUE, () => true)).map(x => [x.id, x.date]), [['a', '2027-01-15'], ['d', '2027-01-12']]);
  assert.equal(C.dueRepeats(r, TUE, () => false).length, 0);
  assert.equal(C.dueRepeats(r, new Date(2027, 0, 17), () => true).length, 0, 'Sunday belongs to the week just gone');
});
test('weeks ahead', () => {
  const ev = ['2027-01-11', '2027-01-17', '2027-01-13', '2027-01-18', '2027-02-01'].map(date => ({ date, k: 'x' }));
  const w = plain(C.weekLoad(ev, new Date(2027, 0, 11), 4, e => e.k, d => C.ymd(d) >= '2027-01-25' && C.ymd(d) <= '2027-01-29'));
  assert.deepEqual(w.map(x => [x.from, x.events.length, x.shut, x.busy]), [['2027-01-11', 3, 0, true], ['2027-01-18', 1, 0, false], ['2027-01-25', 0, 5, false], ['2027-02-01', 1, 0, false]]);
  assert.equal(w[0].events[1].date, '2027-01-13');
});
test('a time everyone is free', () => {
  const s = [{ short: 'One', week: { Monday: { 1: '1A' } } }, { short: 'Two', week: { Monday: { 2: '' }, Friday: { 1: '2B' } } }];
  const f = plain(C.commonFree(s, ['Monday', 'Friday'], () => 2));
  assert.deepEqual(f.Monday, { 1: { busy: ['One'], free: 1, all: false }, 2: { busy: [], free: 2, all: true } });
  assert.deepEqual(plain(C.emptyDays(s, ['Monday', 'Friday'])), [{ short: 'One', day: 'Friday' }, { short: 'Two', day: 'Monday' }]);
  assert.equal(C.commonFree([], ['Monday'], () => 1).Monday[1].all, false);
});
test('agendas and minutes', () => {
  assert.deepEqual(plain(C.agendaItems('• Results\n\n- Review time (30 min) quietly\nAdmin 5 mins')), [{ title: 'Results', minutes: 0 }, { title: 'Review time quietly', minutes: 30 }, { title: 'Admin 5 mins', minutes: 5 }]);
  assert.equal(C.minutesText({ title: 'DM 9', date: 'Today', items: [{ title: 'Results', notes: 'Good', actions: 'Print\nSend' }, { title: 'AOB' }] }), 'DM 9\nToday\n\n1. Results\nGood\nActions:\n- Print\n- Send\n\n2. AOB');
});

vm.runInNewContext(readFileSync(new URL('./fh-dashboard-week.js', import.meta.url), 'utf8'), context);
const W = context.window.FHDashboardWeek;
const mon = '2027-01-11', tue = '2027-01-12', wed = '2027-01-13', thu = '2027-01-14';
const days = [
  { iso: mon, live: true, mins: 613, periods: [{ p: 1, past: true }, { p: 2, to: 620 }, { p: 3, code: 'cover' }, { p: 4 }, { p: 5 }] },
  { iso: tue, closed: 'In-service', periods: [{ p: 1 }] },
  { iso: wed, periods: [{ p: 1, code: 'meeting' }, { p: 2 }, { p: 3 }] },
  { iso: thu, periods: [{ p: 1 }] }
];
const slots = w => plain(w.proposals.map(p => [p.job.id, p.iso, p.p]));
test('week: skip elapsed, short, teaching, cover, closed and occupied periods', () => {
  const plan = { [mon]: { 4: ['x'] }, [thu]: { 1: ['y'] } };
  const w = W.prepare(days, [{ id: 'x' }, { id: 'y' }, { id: 'z', status: 'completed' }, { id: 'a', dueDate: tue }], [], plan, mon);
  assert.deepEqual(slots(w), [['a', mon, 5]]);
  assert.equal(w.jobs.length, 1);
  assert.deepEqual(plan[mon], { 4: ['x'] });
});
test('week: honour school work dates and deadlines, keep closed-day jobs in the queue', () => {
  const w = W.prepare(days, [{ id: 'a', dueDate: tue }], [{ id: 'b', date: mon }, { id: 'c', date: tue }, { id: 'd', date: wed, completed: true }], { [mon]: { 4: ['x'] } }, mon);
  assert.deepEqual(slots(w), [['sw:b', mon, 5]]);
  assert.deepEqual(plain(w.waiting.map(j => j.id)), ['sw:c', 'a']);
});
test('week: a private holiday prevents suggestions without changing the school timetable', () => {
  const holiday = { ...days[0], personalHoliday: true };
  const w = W.prepare([holiday, days[2]], [{ id: 'a' }], [{ id: 'b', date: mon }], {}, mon);
  assert.deepEqual(slots(w), [['a', wed, 2]]);
  assert.equal(w.waiting[0].id, 'sw:b');
  assert.equal(holiday.periods.length, 5);
  assert.equal(holiday.closed, undefined);
});
test('week: late first, spread flexible work, avoid tasks already planned on a different week', () => {
  const w = W.prepare(days, [{ id: 'a' }, { id: 'b' }, { id: 'c', dueDate: '2027-01-02' }, { id: 'd' }], [], { '2027-01-21': { 1: ['d'] } }, mon);
  assert.deepEqual(slots(w), [['c', mon, 4], ['a', wed, 2], ['b', thu, 1]]);
});
test('week: refuse the entire stale plan, including a conflict on a second device', () => {
  const picks = W.prepare(days, [{ id: 'a' }, { id: 'b' }], [], {}, mon).proposals;
  for (const plan of [{ [wed]: { 2: ['someone-else'] } }, { [thu]: { 1: ['b'] } }]) {
    const old = JSON.stringify(plan);
    assert.throws(() => W.assign(plan, picks, mon, () => true), /Stale/);
    assert.equal(JSON.stringify(plan), old);
  }
  assert.throws(() => W.assign({}, picks, mon, p => p.p !== 2), /Stale/);
  assert.throws(() => W.assign({}, picks, tue, () => true), /Stale/);
  assert.throws(() => W.assign({}, [picks[0], picks[0]], mon, () => true), /Stale/);
});
test('week: undo preserves unrelated changes, even in the same period', () => {
  const picks = W.prepare(days, [{ id: 'a' }, { id: 'b' }], [], {}, mon).proposals;
  const plan = {};
  W.assign(plan, picks, mon, () => true);
  plan[mon][4].push('x');
  plan[wed][3] = ['y'];
  W.undo(plan, picks);
  assert.deepEqual(plain(plan), { [mon]: { 4: ['x'] }, [wed]: { 3: ['y'] } });
});

test('week: move work out of a cover slot, preserving other items on save and undo', () => {
  const plan = { [mon]: { 3: ['a', 'other'] } };
  const week = W.prepare(days, [{ id: 'a' }], [], plan, mon);
  assert.equal(week.jobs.length, 0);
  const move = [{ iso: wed, p: 2, job: week.planned[0] }];
  W.assign(plan, move, mon, () => true);
  assert.deepEqual(plain(plan[mon][3]), ['other']);
  assert.deepEqual(plain(plan[wed][2]), ['a']);
  plan[wed][2].push('new');
  W.undo(plan, move);
  assert.deepEqual(plain(plan[mon][3]), ['other', 'a']);
  assert.deepEqual(plain(plan[wed][2]), ['new']);
});
test('week: a stale move cannot duplicate work already moved on another device', () => {
  const plan = { [mon]: { 4: ['a'] } };
  const move = [{ iso: wed, p: 2, job: W.prepare(days, [{ id: 'a' }], [], plan, mon).planned[0] }];
  plan[mon][5] = ['a'];
  assert.equal(W.prepare(days, [{ id: 'a' }], [], plan, mon).planned.length, 0);
  assert.throws(() => W.assign(plan, move, mon, () => true), /Stale/);
  delete plan[mon][4];
  assert.throws(() => W.assign(plan, move, mon, () => true), /Stale/);
  assert.deepEqual(plan, { [mon]: { 5: ['a'] } });
});

console.log(passed + ' passed');
