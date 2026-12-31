// changeCalendarEvent must touch one entry at a time, and private entries must stay private.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

function setup({ shared = [], mine = [], failInsert = false, conflictOnce = false } = {}) {
  const db = { shared_calendar_events: shared.map((e) => ({ ...e })), notification_reads: [], pupil_data: [{ user_id: 'u1', data_type: 'academicCalendarEvents', data: mine, updated_at: 'v0' }] };
  const log = [];
  let v = 0;
  function from(table) {
    const q = { op: 'select', where: [], row: null };
    const run = () => {
      const hit = (r) => q.where.every(([k, x]) => r[k] === x);
      if (q.op !== 'select') log.push(q.op + ' ' + table);
      if (q.op === 'insert') {
        if (failInsert && table === 'shared_calendar_events') return { error: new Error('insert failed') };
        const rows = [].concat(q.row).map((r) => ({ id: 'new' + ++v, updated_at: 'v' + v, ...r }));
        db[table].push(...rows); return { data: rows };
      }
      if (q.op === 'upsert') { db[table].push(...[].concat(q.row)); return { data: [] }; }
      if (conflictOnce && q.op === 'update' && table === 'pupil_data') { conflictOnce = false; db[table][0].updated_at = 'other'; return { data: [] }; }
      const rows = db[table].filter(hit);
      if (q.op === 'update') rows.forEach((r) => Object.assign(r, q.row, table === 'pupil_data' ? { updated_at: 'v' + ++v } : {}));
      if (q.op === 'delete') db[table] = db[table].filter((r) => !hit(r));
      return { data: rows.map((r) => ({ ...r })) };
    };
    const api = {
      select: () => api, order: () => api, eq: (k, x) => (q.where.push([k, x]), api),
      insert: (r) => (q.op = 'insert', q.row = r, api), update: (r) => (q.op = 'update', q.row = r, api),
      upsert: (r) => (q.op = 'upsert', q.row = r, api), delete: () => (q.op = 'delete', api),
      maybeSingle: () => { const r = run(); return Promise.resolve(r.error ? r : { data: r.data[0] || null }); },
      then: (a, b) => Promise.resolve(run()).then(a, b)
    };
    return api;
  }
  const session = { user: { id: 'u1', email: 'test@example.com' }, access_token: 't', expires_at: Date.now() / 1000 + 9999 };
  const store = {};
  const ls = { getItem: (k) => store[k] ?? null, setItem: (k, x) => { store[k] = x; }, removeItem: (k) => { delete store[k]; } };
  const auth = { getSession: async () => ({ data: { session } }), refreshSession: async () => ({ data: { session } }), getUser: async () => ({ data: { user: session.user } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) };
  const window = { supabase: { from, auth, rpc: async () => ({}) }, localStorage: ls, sessionStorage: ls, addEventListener() {}, location: { href: 'http://localhost/', hostname: 'localhost' } };
  const ctx = vm.createContext({ window, localStorage: ls, sessionStorage: ls, document: { addEventListener() {} }, console, setTimeout, clearTimeout, setInterval: () => 0, navigator: { onLine: true }, Promise, Date });
  vm.runInContext(readFileSync(new URL('./data-service.js', import.meta.url), 'utf8'), ctx);
  const list = () => JSON.parse(JSON.stringify(db.pupil_data[0].data));
  return { DS: window.DataService, db, log, mine: list };
}
const A = { id: 'a', title: 'Parents evening', date: '2027-01-20', category: 'general', description: null };
const B = { id: 'b', title: 'Reports', date: '2027-01-13', category: 'reporting', description: null };
const P = { title: 'Dentist', date: '2027-01-14', category: 'general' };
const as = (e, source) => ({ ...e, source });

{ // adding a private entry never touches the shared table
  const t = setup({ shared: [A, B], mine: [P] });
  await t.DS.changeCalendarEvent(null, { title: ' Optician ', date: '2027-02-01', category: 'general' });
  assert.deepEqual(t.mine().map((e) => e.title), ['Dentist', 'Optician']);
  assert.equal(t.log.filter((l) => l.includes('shared')).length, 0);
}
{ // sharing inserts one row, leaves the rest and their ids alone, and marks it read for me
  const t = setup({ shared: [A, B] });
  await t.DS.changeCalendarEvent(null, as({ title: 'Trip', date: '2027-02-02' }, 'shared'));
  assert.deepEqual(t.db.shared_calendar_events.map((e) => e.id).slice(0, 2), ['a', 'b']);
  assert.equal(t.db.shared_calendar_events.length, 3);
  assert.deepEqual(t.mine(), []);
  assert.equal(t.db.notification_reads.length, 1);
}
{ // editing and deleting a shared entry changes that one only
  const t = setup({ shared: [A, B] });
  await t.DS.changeCalendarEvent(as(A, 'shared'), as({ ...A, title: 'Parents night' }, 'shared'));
  assert.deepEqual(t.db.shared_calendar_events.map((e) => e.title), ['Parents night', 'Reports']);
  await t.DS.changeCalendarEvent(as(B, 'shared'), null);
  assert.deepEqual(t.db.shared_calendar_events.map((e) => e.id), ['a']);
}
{ // private to shared and back
  const t = setup({ shared: [A], mine: [P] });
  await t.DS.changeCalendarEvent(as(P, 'personal'), as(P, 'shared'));
  assert.deepEqual(t.mine(), []);
  assert.equal(t.db.shared_calendar_events.length, 2);
  await t.DS.changeCalendarEvent(as(A, 'shared'), as(A, 'personal'));
  assert.deepEqual(t.mine().map((e) => e.title), ['Parents evening']);
  assert.deepEqual(t.db.shared_calendar_events.map((e) => e.title), ['Dentist']);
}
{ // a failed share leaves both lists as they were
  const t = setup({ shared: [A], mine: [P], failInsert: true });
  await assert.rejects(t.DS.changeCalendarEvent(as(P, 'personal'), as(P, 'shared')));
  assert.equal(t.mine().length, 1);
  assert.equal(t.db.shared_calendar_events.length, 1);
}
{ // saved elsewhere in between: read again, then save, losing nothing
  const t = setup({ mine: [P], conflictOnce: true });
  await t.DS.changeCalendarEvent(null, { title: 'Optician', date: '2027-02-01' });
  assert.equal(t.mine().length, 2);
}
{ // missing details, gone entries and old page copies are refused
  const t = setup({ shared: [A] });
  await assert.rejects(t.DS.changeCalendarEvent(null, { title: '', date: '2027-02-01' }));
  await assert.rejects(t.DS.changeCalendarEvent(as({ ...A, id: 'zz' }, 'shared'), null));
  await assert.rejects(t.DS.setSharedCalendarEvents([]));
  assert.equal(t.db.shared_calendar_events.length, 1);
}

{ // Legacy and already corrected calendars both show Tuesday once.
  const holiday = { title: 'Holiday – Christmas & New Year', category: 'holiday', date: '2027-01-05' };
  const back = { title: 'Pupils Return', category: 'general', date: '2027-01-06' };
  const tue = { ...back, date: '2027-01-05' };
  for (const entries of [[holiday, back], [holiday, back, tue], [tue]]) {
    const t = setup({ shared: [...entries, { ...holiday, date: '2027-01-04' }, { ...A, date: back.date }] });
    const events = await t.DS.getCalendarMerged();
    assert.equal(events.map(e => e.date + ' ' + e.title).join('|'),
      '2027-01-04 Holiday – Christmas & New Year|2027-01-05 Pupils Return|2027-01-06 Parents evening');
  }
}
console.log('calendar-change: 8 tests passed');
