/* A week is planned against real timetable slots. No dates or task records are
   changed here. The existing day-plan store owns every assignment. */
(function (global) {
  'use strict';

  function scheduled(plan, from) {
    var ids = new Map();
    Object.keys(plan || {}).filter(function (iso) { return iso >= from; }).forEach(function (iso) {
      Object.keys(plan[iso]).forEach(function (p) {
        plan[iso][p].forEach(function (id) {
          // A task deliberately split over several periods has no single
          // source. Keep those assignments for the individual period editor.
          ids.set(id, ids.has(id) ? null : { iso: iso, p: Number(p) });
        });
      });
    });
    return ids;
  }

  // Keep School work on the date the user gave it. A task may be brought
  // forward but never knowingly pushed past its deadline. Already late tasks
  // are offered the first remaining space in the week.
  function prepare(days, tasks, work, plan, today) {
    var taken = scheduled(plan, today);
    var slots = [];
    var jobs = [];
    var proposals = [];
    var waiting = [];
    var load = {};
    days.forEach(function (day) {
      if (day.closed || day.personalHoliday || day.iso < today) return;
      load[day.iso] = 0;
      day.periods.forEach(function (s) {
        if (s.code || s.past || (day.live && s.to - day.mins < 10)) return;
        if (((plan[day.iso] || {})[s.p] || []).length) { load[day.iso]++; return; }
        slots.push({ iso: day.iso, p: s.p, start: s.start });
      });
    });
    work.forEach(function (item) {
      if (!item.completed && days.some(function (d) { return d.iso === item.date && d.iso >= today; })) {
        jobs.push({ id: 'sw:' + item.id, title: item.title, date: item.date, school: true, high: item.priority === 'important' });
      }
    });
    tasks.forEach(function (item) {
      if (item.status !== 'completed') {
        jobs.push({ id: item.id, title: item.title, date: item.dueDate || '', school: false, high: item.priority === 'high' });
      }
    });
    var planned = [];
    jobs.forEach(function (j) {
      var at = taken.get(j.id);
      if (!at || !days.some(function (d) { return d.iso === at.iso; })) return;
      planned.push(Object.assign({ from: at }, j));
    });
    planned.sort(function (a, b) { return a.from.iso.localeCompare(b.from.iso) || a.from.p - b.from.p; });
    jobs = jobs.filter(function (j) { return !taken.has(j.id); }).sort(function (a, b) {
      return Number(b.school) - Number(a.school) || (a.date || 'z').localeCompare(b.date || 'z') || Number(b.high) - Number(a.high);
    });
    jobs.forEach(function (j) {
      // Urgent work goes first. Spread flexible jobs across lighter days.
      var i = -1;
      slots.forEach(function (s, k) {
        if (j.school ? s.iso !== j.date : j.date && j.date >= today && s.iso > j.date) return;
        if (i < 0 || (!j.high && (!j.date || j.date > today) && load[s.iso] < load[slots[i].iso])) i = k;
      });
      if (i === -1) waiting.push(j);
      else {
        load[slots[i].iso]++;
        proposals.push(Object.assign({ job: j }, slots.splice(i, 1)[0]));
      }
    });
    proposals.sort(function (a, b) { return a.iso.localeCompare(b.iso) || a.p - b.p; });
    return { jobs: jobs, planned: planned, proposals: proposals, waiting: waiting };
  }

  // These checks run against the latest account copy, including on a retry.
  // Refuse a stale preview as a whole so it can be reviewed again.
  function assign(plan, picks, today, available) {
    var taken = scheduled(plan, today);
    var used = new Set();
    var valid = picks.every(function (pick) {
      var key = pick.iso + '/' + pick.p;
      var at = taken.get(pick.job.id);
      var from = pick.job.from;
      if (from ? (!at || from.iso !== at.iso || from.p !== at.p) : taken.has(pick.job.id)) return false;
      if (used.has(key) || pick.iso < today ||
          ((plan[pick.iso] || {})[pick.p] || []).length || !available(pick)) return false;
      used.add(key);
      taken.set(pick.job.id, null);
      return true;
    });
    if (!valid) {
      var err = new Error('Stale week plan');
      err.planMessage = 'The plan has changed. Refresh and review the free periods again.';
      throw err;
    }
    picks.forEach(function (pick) {
      if (pick.job.from) removeItem(plan, pick.job.from, pick.job.id);
      var day = plan[pick.iso] = plan[pick.iso] || {};
      day[pick.p] = [pick.job.id];
    });
  }

  function removeItem(plan, at, id) {
    var day = plan[at.iso];
    if (!day || !day[at.p] || !day[at.p].includes(id)) return false;
    day[at.p] = day[at.p].filter(function (x) { return x !== id; });
    if (!day[at.p].length) delete day[at.p];
    return true;
  }

  function undo(plan, picks) {
    picks.forEach(function (pick) {
      var from = pick.job.from;
      if (!removeItem(plan, pick, pick.job.id) || !from) return;
      var day = plan[from.iso] = plan[from.iso] || {};
      var previous = day[from.p] = day[from.p] || [];
      if (!previous.includes(pick.job.id)) previous.push(pick.job.id);
    });
  }

  global.FHDashboardWeek = { prepare: prepare, assign: assign, undo: undo };
})(typeof window !== 'undefined' ? window : this);
