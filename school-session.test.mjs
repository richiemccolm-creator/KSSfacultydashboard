// Council reference https://www.glasgow.gov.uk/article/4276/School-Term-Dates
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const read = file => readFileSync(new URL(file,import.meta.url),'utf8');
const ctx = vm.createContext({window:{}});
vm.runInContext(read('academic-calendar-defaults.js'),ctx);
const events = ctx.window.ACADEMIC_CALENDAR_DEFAULT_EVENTS;
const dates = predicate => Array.from(events.filter(predicate),e=>e.date).sort().join(' ');
assert.equal(dates(e=>e.category==='inset'),'2026-08-10 2026-08-11 2026-10-09 2027-02-17 2027-05-06');
assert.equal(dates(e=>e.title.startsWith('School Closes')), '2026-12-18 2027-04-02 2027-06-25');
const returns = [], holidays = [];
let off = true;
for(let d=new Date('2026-08-10');d<=new Date('2027-06-25');d.setUTCDate(d.getUTCDate()+1)){
  if([0,6].includes(d.getUTCDay())) continue;
  const iso=d.toISOString().slice(0,10);
  if(ctx.window.schoolClosureOn(iso)){
    off=true;
    if(ctx.window.schoolClosureOn(iso).category==='holiday') holidays.push(iso);
  } else {
    if(off) returns.push(iso);
    off=false;
  }
}
assert.equal(holidays.length,35);
assert.equal(returns.join(' '),'2026-08-12 2026-09-29 2026-10-19 2027-01-05 2027-02-18 2027-03-30 2027-04-19 2027-05-04 2027-05-07 2027-06-01');
assert.equal(dates(e=>e.title==='Pupils Return'),returns.join(' '));
const source=read('my-week/app.js');
for(const pattern of [/var TERMS = \[[\s\S]*?\n  \];/,/var Dates = \{[\s\S]*?\n  \};/,/function termLabel\(monday\)[\s\S]*?\n  \}/]) vm.runInContext(source.match(pattern)[0],ctx);
for(const [monday,n] of Object.entries({'2026-08-10':1,'2026-10-19':2,'2027-01-04':3,'2027-04-19':4})) assert.equal(ctx.termLabel(ctx.Dates.parse(monday)), 'Term '+n+' · Week 1');
console.log('School session checks passed');
