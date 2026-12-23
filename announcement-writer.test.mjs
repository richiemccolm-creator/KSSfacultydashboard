/**
 * Unit tests for turning notes into announcements.
 * Run: node announcement-writer.test.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const context = { window: {} };
vm.runInNewContext(readFileSync(new URL('./announcement-writer.js', import.meta.url), 'utf8'), context);
const W = context.window.AnnouncementWriter;
const plain = v => JSON.parse(JSON.stringify(v));
const TUE = new Date(2027, 0, 12, 9); // Tuesday 12 January 2027
const w = (body, made = TUE, now = TUE) => plain(W.write({ id: 'n', body, createdAt: made.toISOString() }, now));
let passed = 0;
function test(name, fn) { fn(); passed++; console.log('ok -', name); }

test('a title, and what staff have to do', () => {
  const a = w('S4 folio deadline moved to Fri 15 Jan, remind staff to check Teams');
  assert.equal(a.title, 'S4 folio deadline moved to Friday 15 January');
  assert.equal(a.body, 'Please check Teams.');
  assert.equal(a.expires, '2027-01-15');
  assert.equal(a.priority, 'low');
  assert.deepEqual(a.checks, []);
});
test('lead-ins go, the message stays', () => {
  assert.equal(w('remind staff about the fire drill').title, 'The fire drill');
  assert.equal(w('tell everyone that the kiln is broken').title, 'The kiln is broken');
  assert.equal(w('ask all staff to return props to the store').title, 'Return props to the store');
  assert.equal(w('let staff know the hall is booked').title, 'The hall is booked');
  assert.equal(w('Thank staff for a great open evening').title, 'Thank staff for a great open evening');
});
test('days are counted from when the note was written', () => {
  const monday = new Date(2027, 0, 11, 9);
  assert.equal(w('Dept mtg tomorrow in D12', monday, TUE).title, 'Department meeting on Tuesday 12 January in D12');
  assert.equal(w('Department meeting Thursday 3.30 in D12, bring tracking').title, 'Department meeting Thursday 14 January, 3.30 in D12');
  assert.equal(w('Cover needed Thursday period 3').title, 'Cover needed Thursday 14 January, period 3');
  assert.equal(w('Hall closed Tuesday').expires, '2027-01-12');
});
test('other ways to write a date', () => {
  assert.equal(w('Show on Friday 15th').title, 'Show on Friday 15 January');
  assert.equal(w('Show on Fri 15/1').title, 'Show on Friday 15 January');
  assert.equal(w('Prelims 18 to 29 January').title, 'Prelims 18 to 29 January');
  assert.equal(w('Panto starts the week of 18 Jan').expires, '2027-01-22');
  assert.equal(w('Show on 3 Feb').title, 'Show on Wednesday 3 February');
});
test('words that only look like dates are left alone', () => {
  for (const t of ['S5/6 classes 3 may need cover', 'Pupils sat well', 'Rota runs every Friday', 'Check 5/6 numbers']) assert.equal(w(t).title, t);
});
test('anything unsure is flagged, never guessed', () => {
  assert.equal(w('Meeting on Thu 15 Jan').checks.length, 1);
  assert.match(w('Meeting on Thu 15 Jan').title, /Thu 15 Jan/);
  assert.equal(w('Folders in next Friday').checks.length, 1);
  assert.equal(w('Reports due Fri 8 Jan').checks.length, 1);
  assert.equal(w('Reports due Fri 8 Jan').expires, '');
});
test('first line as a title, bullets kept', () => {
  const a = w('Showcase jobs\nWe still need:\n- front of house\n- two people on lights');
  assert.equal(a.title, 'Showcase jobs');
  assert.equal(a.body, 'We still need:\n- Front of house\n- Two people on lights');
});
test('urgent and long notes', () => {
  const a = w('URGENT: the drama store is flooded. Do not go in.');
  assert.equal(a.priority, 'high');
  assert.equal(a.title, 'The drama store is flooded');
  assert.equal(a.body, 'Do not go in.');
  const long = w('The new booking system for every studio and practical space in the faculty goes live after the holidays and replaces the paper diary');
  assert.ok(long.title.length <= 80 && long.title.endsWith('…'));
  assert.match(long.body, /paper diary\.$/);
});
test('round-up and pasted lists', () => {
  const r = plain(W.roundUp([w('Reports due Fri 29 Jan'), w('Kiln is broken')], new Date(2027, 0, 18)));
  assert.equal(r.title, 'Staff update, week of 18 January');
  assert.equal(r.expires, '2027-01-29');
  assert.deepEqual(r.ids, ['n', 'n']);
  assert.deepEqual(plain(W.splitNotes('- one\n- two')), ['one', 'two']);
  assert.deepEqual(plain(W.splitNotes('one\n- two')), ['one\n- two']);
});
test('days spelled out from the day of the meeting', () => {
  const told = W.fullDates('Prelim marks due Friday 3.30', new Date(2027, 0, 5));
  assert.equal(told, 'Prelim marks due Friday 8 January, 3.30');
  assert.equal(W.fullDates(told, TUE), told);
});
console.log(`announcement-writer: ${passed} tests passed`);
