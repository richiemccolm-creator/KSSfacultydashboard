/**
 * Leadership dashboard, second set of tools: the 12 weeks ahead, starting and closing
 * the day, finding a time, running a meeting, repeating tasks, the big screen and
 * choosing which panels show. Works through window.FHDash like fh-dashboard-tools.js.
 */
(function () {
  'use strict';

  var D = window.FHDash;
  var C = window.FHDashboardCore;
  var FT = window.FacultyTimetableData;
  var esc = D.esc;
  var WEEKS = 12;

  function $(id) { return document.getElementById(id); }
  function today() { return D.ymd(new Date()); }
  function btn(attr, text, cls) { return '<button type="button" class="db-btn db-btn-sm ' + (cls || 'db-btn-well') + '" ' + attr + '>' + text + '</button>'; }
  function onDay(e) { return String(e.date).slice(0, 10); }
  function schoolDayAfter(iso) { return D.ymd(D.nextSchoolDay(D.addDays(D.parseYmd(iso), 1)) || D.addDays(D.parseYmd(iso), 1)); }

  /* ---- The next 12 weeks: what lands in each, by name ---- */

  var SHOWN = 5;

  var ahead = [];
  function renderAhead() {
    if (D.data.events === undefined) return;
    var monday = D.mondayOf(new Date());
    var events = D.calendarEvents().filter(function (e) { return !D.isHolidayEvent(e); });
    if (D.aheadKind) events = events.filter(function (e) { return D.kindOf(e) === D.aheadKind; });
    ahead = C.weekLoad(events, monday, WEEKS, D.kindOf, function (d) { return !!D.closedReason(d); });
    if (D.onWeeks) D.onWeeks(ahead);
    var busy = ahead.filter(function (w) { return w.busy; }).sort(function (a, b) { return b.events.length - a.events.length; });
    $('dbAheadSub').textContent = D.desk ? 'Choose a week to set preparation tasks' :
      busy.length ? 'Busiest is the week of ' + D.parseYmd(busy[0].from).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }) + ', with ' + busy[0].events.length + ' things on' : 'Nothing out of the ordinary';
    D.paint($('dbAhead'), '<ol class="db-weeks">' + ahead.map(function (w, i) {
      var d = D.parseYmd(w.from);
      var shut = w.shut === 5;
      var over = w.events.length > SHOWN ? w.events.length - SHOWN + 1 : 0;
      var rows = w.events.slice(0, over ? SHOWN - 1 : SHOWN).map(function (e) {
        return '<span class="db-wk-ev k-' + D.kindOf(e) + (e.mine ? ' is-mine' : '') + '"><small>' + D.parseYmd(e.date).toLocaleDateString('en-GB', { weekday: 'short' }) + '</small><span>' + esc(e.title) + '</span></span>';
      }).join('') + (over ? '<span class="db-wk-more">' + over + ' more</span>' : '');
      return '<li><button type="button" class="db-wk' + (i === 0 ? ' is-now' : '') + (shut ? ' is-shut' : '') + (w.busy ? ' is-busy' : '') + '" data-wk="' + i + '" data-fk="wk' + i + '">' +
        '<span class="db-wk-date"><span class="db-sr">Week of </span>' + d.getDate() + ' ' + d.toLocaleDateString('en-GB', { month: 'short' }) + (i === 0 ? '<b>This week</b>' : '') + (w.busy ? '<em>Busy</em>' : '') + '</span>' +
        (rows || '<span class="db-wk-none">' + (shut ? 'Holiday' : D.aheadKind ? 'No matching dates' : 'Nothing planned') + '</span>') + '</button></li>';
    }).join('') + '</ol>');
  }
  function openWeek(i) {
    var w = ahead[i];
    var from = D.parseYmd(w.from);
    // Get ready by the last school day of the week before, or today if that has gone.
    var ready = D.addDays(from, -1);
    for (var n = 0; n < 30 && !D.isSchoolDay(ready); n++) ready = D.addDays(ready, -1);
    var due = D.ymd(ready) < today() ? today() : D.ymd(ready);
    function has(e) { return (D.data.allTasks || []).some(function (t) { return t.title === 'Get ready for ' + e.title; }); }
    function draw() {
      D.noForm();
      D.openDialog(D.frame('Week of ' + from.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }), w.events.length ? D.plural(w.events.length, 'thing') + ' on. “Get ready” adds a task due ' + D.dayLabel(due).replace(/^T/, 't') + '.' : w.shut === 5 ? 'School is closed.' : 'Nothing on the calendar yet.',
        w.events.length ? '<ul class="db-list db-rows">' + w.events.map(function (e, k) {
          return '<li class="k-' + D.kindOf(e) + '"><span class="db-ag-date">' + esc(D.shortDate(D.parseYmd(e.date))) + '</span><span>' + esc(e.title) + (e.mine ? ' <small>Only you</small>' : '') + '</span>' + (has(e) ? '<small>In my tasks</small>' : btn('data-ready="' + k + '" data-fk="ready' + k + '"', 'Get ready')) + '</li>';
        }).join('') + '</ul>' : '', btn('data-show', 'Show in calendar') ),
      function (ev) {
        var r = ev.target.closest('[data-ready]');
        if (r) {
          r.disabled = true;
          D.changeTasks(function () { return window.TeacherTasksService.addTask('todo', { title: 'Get ready for ' + w.events[r.getAttribute('data-ready')].title, dueDate: due }); }, 'Task added.').then(draw);
        } else if (ev.target.closest('[data-show]')) {
          $('dbDialog').close();
          D.showDate(w.events[0] ? onDay(w.events[0]) : w.from);
        }
      });
    }
    draw();
  }
  $('dbAhead').addEventListener('click', function (e) {
    var b = e.target.closest('[data-wk]');
    if (b) openWeek(Number(b.getAttribute('data-wk')));
  });

  /* ---- Start my day and Wrap up ---- */

  D.dayButton = function (d) {
    if (!D.data.store || !D.data.tasks || !d.live && d.iso === today()) return '';
    var iso = today();
    var now = new Date();
    var school = D.isSchoolDay(now);
    if (!school) return '';
    var FTd = FT.dayNameFromDate(now);
    var times = FT.periodTimesForDay(FTd);
    var last = times[FT.periodsForDay(FTd)];
    var late = now.getHours() * 60 + now.getMinutes() >= D.minutesOf(last.start);
    var kind = late ? 'wrap' : 'start';
    if (D.data.store[late ? 'wrapped' : 'started'] === iso) return '';
    return '<button type="button" class="db-btn db-btn-sm db-btn-lime" data-ritual="' + kind + '" data-fk="ritual">' + (late ? 'Wrap up' : 'Start my day') + '</button>';
  };
  function openRitual(kind) {
    if (!D.data.store || !D.data.tasks) { D.toast('Your tasks haven’t loaded yet. Use Refresh to try again.'); return; }
    if (kind === 'wrap') openWrap(); else openStart();
  }
  function section(title, html) { return '<section class="db-rit"><h3>' + title + '</h3>' + html + '</section>'; }
  function none(text) { return '<p class="db-note">' + text + '</p>'; }

  // One job with the things you might do about it. Works for tasks and School work.
  function jobRow(j, buttons) {
    return '<li><span>' + esc(j.title) + (j.note ? '<small>' + esc(j.note) + '</small>' : '') + '</span><span class="db-row-btns">' + buttons.map(function (b) {
      return btn('data-do="' + b[0] + '" data-id="' + esc(j.id) + '" aria-label="' + esc(b[1] + ': ' + j.title) + '"', b[1], b[2]);
    }).join('') + '</span></li>';
  }
  function doJob(what, id, tomorrow) {
    var sw = id.indexOf('sw:') === 0;
    var raw = sw ? id.slice(3) : id;
    var S = window.SchoolWorkHome;
    if (what === 'done') {
      if (!sw) return D.finishTask(raw);
      S.setDone(raw, true);
      return Promise.resolve(true);
    }
    var to = what === 'today' ? today() : what === 'next' ? D.ymd(D.nextSchoolDay(D.addDays(D.mondayOf(new Date()), 7)) || D.addDays(new Date(), 7)) : tomorrow;
    if (!sw) return D.updateTask(raw, { dueDate: to }, 'Moved to ' + D.dayLabel(to).replace(/^T/, 't') + '.');
    S.moveTo(raw, to);
    return Promise.resolve(true);
  }
  function leftOver() {
    var iso = today();
    var floor = D.ymd(D.addDays(new Date(), -21));
    return (D.data.tasks || []).filter(function (t) { return t.dueDate && t.dueDate < iso; }).map(function (t) { return { id: t.id, title: t.title, note: 'Was due ' + D.dayLabel(t.dueDate).replace(/^Y/, 'y') }; })
      .concat(D.schoolWork().filter(function (t) { return !t.completed && t.date && t.date < iso && t.date >= floor; }).map(function (t) { return { id: 'sw:' + t.id, title: t.title, note: 'School work, ' + D.dayLabel(t.date).replace(/^Y/, 'y') }; }));
  }
  function eventRows(iso) {
    var list = D.calendarEvents().filter(function (e) { return onDay(e) === iso && !D.isHolidayEvent(e); });
    return list.length ? '<ul class="db-list db-rows">' + list.map(function (e) { return '<li class="k-' + D.kindOf(e) + '"><span class="db-ag-title">' + esc(e.title) + '</span></li>'; }).join('') + '</ul>' : '';
  }

  function openStart() {
    function draw() {
      var d = D.myDay();
      var old = leftOver();
      var slots = d.free.filter(function (s) { return !s.past; });
      var same = d.iso === today();
      var due = (D.data.tasks || []).filter(function (t) { return t.dueDate === d.iso; });
      var wants = $('dbTodo').querySelectorAll('.db-todo li').length;
      D.noForm();
      D.openDialog(D.frame(same ? 'Start my day' : 'Get ready for ' + d.day, D.longDate(D.parseYmd(d.iso)) + '. ' + (d.periods.length - d.free.length) + ' periods teaching or in meetings, ' + D.plural(slots.length, 'free period') + ' to use.',
        section('Left over from before', old.length ? '<ul class="db-list db-rows">' + old.map(function (j) { return jobRow(j, [['done', 'Done']].concat(same ? [['today', 'Today']] : [], [['tomorrow', D.dayLabel(schoolDayAfter(today()))], ['next', 'Next week']])); }).join('') + '</ul>' : none('Nothing. You’re starting clean.')) +
        section('Your free periods', slots.length ? '<ul class="db-list db-rows">' + slots.map(function (s) {
          return '<li><b class="db-when">P' + s.p + ' ' + s.start + '</b><span>' + (s.items.length ? esc(s.items.map(function (i) { return i.title; }).join(', ')) : '<em>Nothing planned</em>') + '</span>' + btn('data-slot="' + s.p + '"', s.items.length ? 'Change' : 'Plan') + '</li>';
        }).join('') + '</ul>' : none('No free periods left.')) +
        section(esc(same ? 'Today' : D.longDate(D.parseYmd(d.iso))), (eventRows(d.iso) || none('Nothing on the calendar.')) + (due.length ? '<p>' + D.plural(due.length, 'task') + ' due: ' + esc(due.map(function (t) { return t.title; }).join(', ')) + '.</p>' : '') +
          (wants ? '<p>' + D.plural(wants, 'item') + ' waiting under Needs your attention.</p>' : '')),
        (slots.some(function (s) { return !s.items.length; }) ? btn('data-fill data-fk="fill"', 'Suggest a plan') : '') + '<button type="button" class="db-btn db-btn-primary" data-finish data-fk="finish">' + (same ? 'Start the day' : 'Done') + '</button>'), click, true);
    }
    function click(e) {
      var job = e.target.closest('[data-do]');
      var slot = e.target.closest('[data-slot]');
      if (job) { job.disabled = true; doJob(job.getAttribute('data-do'), job.getAttribute('data-id'), schoolDayAfter(today())).then(draw); }
      else if (slot) {
        D.openPlan(Number(slot.getAttribute('data-slot')));
        // Come back here once the period is planned, unless a focus timer was started.
        $('dbDialog').addEventListener('close', function () { if (!$('dbFocus').open) draw(); }, { once: true });
      }
      else if (e.target.closest('[data-fill]')) {
        if (D.desk) D.desk.suggestToday();
        else D.suggestDay().then(draw);
      }
      else if (e.target.closest('[data-finish]')) { if (D.myDay().iso === today()) finishRitual('started', 'Have a good day.'); else $('dbDialog').close(); }
    }
    draw();
  }
  function finishRitual(key, msg) {
    D.changeStore(function (st) { st[key] = today(); }).then(function (ok) {
      if (!ok) return;
      $('dbDialog').close();
      D.toast(msg);
    });
  }

  function openWrap() {
    var iso = today();
    var next = schoolDayAfter(iso);
    function planned() {
      var plan = D.planFor(iso);
      return Object.keys(plan).reduce(function (all, p) { return all.concat(plan[p]); }, []).map(D.planItem).filter(Boolean);
    }
    function draw() {
      // A finished task carries the time it was last changed, which is when it was ticked.
      var done = (D.data.allTasks || []).filter(function (t) { return t.status === 'completed' && D.ymd(new Date(t.updatedAt)) === iso; }).map(function (t) { return t.title; })
        .concat(D.schoolWork().filter(function (t) { return t.date === iso && t.completed; }).map(function (t) { return t.title; }));
      var seen = {};
      var later = {};
      (D.data.tasks || []).forEach(function (t) { if (t.dueDate > iso) later[t.id] = true; });
      D.schoolWork().forEach(function (t) { if (t.date > iso) later['sw:' + t.id] = true; });
      var open = planned().filter(function (i) { return !i.done && !later[i.id]; })
        .concat((D.data.tasks || []).filter(function (t) { return t.dueDate && t.dueDate <= iso; }).map(function (t) { return { id: t.id, title: t.title }; }))
        .concat(D.schoolWork().filter(function (t) { return t.date === iso && !t.completed; }).map(function (t) { return { id: 'sw:' + t.id, title: t.title, note: 'School work' }; }))
        .filter(function (i) { if (seen[i.id] || moved[i.id]) return false; seen[i.id] = true; return true; });
      var me = FT.getStaffByName(FT.FACULTY_HEAD_NAME);
      var nd = D.parseYmd(next);
      var day = FT.dayNameFromDate(nd);
      var codes = [];
      var free = 0;
      for (var p = 1; p <= FT.periodsForDay(day); p++) { var c = D.codeAt(me, day, p); if (c) codes.push('P' + p + ' ' + c); else free++; }
      D.noForm();
      D.openDialog(D.frame('Wrap up', done.length ? 'You finished ' + D.plural(done.length, 'job') + ' today.' : D.longDate(new Date()),
        section('Done today', done.length ? '<ul class="db-list db-done">' + done.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>' : none('Nothing ticked off today.')) +
        section('Still open', open.length ? '<ul class="db-list db-rows">' + open.map(function (j) { return jobRow(j, [['done', 'Done'], ['tomorrow', D.dayLabel(next)], ['next', 'Next week']]); }).join('') + '</ul>' : none('Nothing left over.')) +
        section(esc(D.dayLabel(next) === 'Tomorrow' ? 'Tomorrow' : D.longDate(nd)), '<p>' + esc(codes.length ? codes.join(', ') + '. ' : 'No classes. ') + D.plural(free, 'free period') + '.</p>' + eventRows(next)),
        (open.length > 1 ? btn('data-all data-fk="all"', 'Move all to ' + esc(D.dayLabel(next).replace(/^T/, 't'))) : '') + '<button type="button" class="db-btn db-btn-primary" data-finish data-fk="finish">Finish</button>'),
      function (e) {
        var job = e.target.closest('[data-do]');
        if (job) {
          job.disabled = true;
          var what = job.getAttribute('data-do');
          var id = job.getAttribute('data-id');
          doJob(what, id, next).then(function (ok) { if (ok && what !== 'done') moved[id] = true; draw(); });
        } else if (e.target.closest('[data-all]')) {
          e.target.closest('[data-all]').disabled = true;
          moveAll(open).then(draw);
        } else if (e.target.closest('[data-finish]')) finishRitual('wrapped', 'All set for ' + D.dayLabel(next).replace(/^T/, 't') + '.');
      }, true);
    }
    var moved = {};
    function moveAll(list) {
      var tasks = list.filter(function (j) { return j.id.indexOf('sw:') !== 0; });
      list.forEach(function (j) { if (j.id.indexOf('sw:') === 0) { window.SchoolWorkHome.moveTo(j.id.slice(3), next); moved[j.id] = true; } });
      if (!tasks.length) return Promise.resolve();
      return D.changeTasks(function () {
        return tasks.reduce(function (chain, j) { return chain.then(function () { return window.TeacherTasksService.updateTask(j.id, { dueDate: next }); }); }, Promise.resolve());
      }, 'Moved.').then(function (ok) { if (ok) tasks.forEach(function (j) { moved[j.id] = true; }); });
    }
    draw();
  }

  /* ---- Find a time ---- */

  var chosen = null;
  function openFind() {
    var staff = FT.allStaff().map(function (s) { return { name: s.name, short: s.short, week: s.tt }; });
    if (!chosen) chosen = staff.map(function (s) { return s.name; });
    function draw() {
      var who = staff.filter(function (s) { return chosen.indexOf(s.name) !== -1; });
      var grid = C.commonFree(who, D.days, FT.periodsForDay);
      var hits = [];
      var rows = D.days.map(function (day) {
        var cells = '';
        for (var p = 1; p <= 7; p++) {
          var g = grid[day][p];
          if (!g) { cells += '<td class="is-none"></td>'; continue; }
          var t = FT.periodTimesForDay(day)[p];
          if (g.all) hits.push(day + ' period ' + p + ', ' + t.start + ' to ' + t.end);
          cells += '<td class="' + (g.all ? 'is-all' : g.busy.length <= 2 && who.length > 2 ? 'is-near' : '') + '" title="' + esc(day + ' period ' + p + ', ' + t.start + ': ' + (g.busy.length ? 'busy: ' + g.busy.join(', ') : who.length ? 'everyone free' : '')) + '">' +
            (!who.length ? '' : g.all ? 'All free' : g.busy.length <= 2 && who.length > 2 ? 'Not ' + esc(g.busy.join(', ')) : '<span>' + g.free + ' of ' + who.length + '</span>') + '</td>';
        }
        return '<tr><th scope="row">' + day + '</th>' + cells + '</tr>';
      }).join('');
      var gone = C.emptyDays(who, D.days);
      D.noForm();
      D.openDialog(D.frame('Find a time', who.length ? (hits.length ? D.plural(hits.length, 'period') + ' a week when ' + (who.length === 1 ? 'they’re' : 'all ' + who.length + ' are') + ' free.' : 'No period suits all ' + who.length + '. The closest ones name who is busy.') : 'Choose who needs to be there.',
        '<div class="db-chips">' + [['all', 'Everyone'], ['drama', 'Drama'], ['art', 'Art'], ['none', 'Clear']].map(function (g) { return '<button type="button" class="db-link-btn" data-group="' + g[0] + '" data-fk="g-' + g[0] + '">' + g[1] + '</button>'; }).join('') + '</div>' +
        '<div class="db-chips db-find-who">' + staff.map(function (s) { return '<button type="button" class="db-pill" data-who="' + esc(s.name) + '" data-fk="w-' + esc(s.name) + '" aria-pressed="' + (chosen.indexOf(s.name) !== -1) + '">' + esc(s.short) + '</button>'; }).join('') + '</div>' +
        '<div class="db-board-scroll"><table class="db-tt db-week db-find"><thead><tr><td></td>' + [1, 2, 3, 4, 5, 6, 7].map(function (p) { return '<th scope="col">P' + p + '</th>'; }).join('') + '</tr></thead><tbody>' + rows + '</tbody></table></div>' +
        (gone.length ? '<p class="db-note">No classes that day, so check they’re in: ' + esc(gone.map(function (g) { return g.short + ' on ' + g.day; }).join(', ')) + '.</p>' : ''),
        '<button type="button" class="db-btn db-btn-primary" data-copy data-fk="copy"' + (hits.length ? '' : ' disabled') + '>Copy the times</button>'),
      function (e) {
        var w = e.target.closest('[data-who]');
        var g = e.target.closest('[data-group]');
        if (w) {
          var n = w.getAttribute('data-who');
          chosen = chosen.indexOf(n) === -1 ? chosen.concat(n) : chosen.filter(function (x) { return x !== n; });
        } else if (g) {
          var k = g.getAttribute('data-group');
          chosen = (k === 'all' ? FT.allStaff() : k === 'none' ? [] : FT.allStaff().filter(function (s) { return s.department === k; })).map(function (s) { return s.name; });
        } else if (e.target.closest('[data-copy]')) { D.copy('Times when ' + who.map(function (s) { return s.short; }).join(', ') + ' are free:\n' + hits.join('\n'), 'Times copied.'); return; }
        else return;
        draw();
      }, true);
    }
    draw();
  }

  /* ---- Repeating tasks ---- */

  D.addRepeat = function (got) {
    return D.changeStore(function (st) {
      st.repeats.push({ id: 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), title: got.title, day: got.repeat, high: got.high, last: '' });
    }).then(function (ok) {
      if (ok) D.toast('Set. “' + got.title + '” will appear every ' + D.days[got.repeat - 1] + ' in term.');
      if (ok) makeRepeats();
      return ok;
    });
  };
  var making = false;
  /* The saved copy is marked first, so two open devices can't both make this week's task. */
  function makeRepeats() {
    if (making || !D.data.store || !D.data.tasks) return;
    var now = new Date();
    if (!C.dueRepeats(D.data.store.repeats || [], now, D.isSchoolDay).length) return;
    making = true;
    var due = [];
    D.changeStore(function (st) {
      due = C.dueRepeats(st.repeats, now, D.isSchoolDay);
      due.forEach(function (r) { st.repeats = st.repeats.map(function (x) { return x.id === r.id ? Object.assign({}, x, { last: r.date }) : x; }); });
    }).then(function (ok) {
      if (!ok || !due.length) return true;
      return D.changeTasks(function () {
        return due.reduce(function (chain, r) { return chain.then(function () { return window.TeacherTasksService.addTask('todo', { title: r.title, dueDate: r.date, priority: r.high ? 'high' : 'normal' }); }); }, Promise.resolve());
      }).then(function (added) {
        // Give the mark back so the next refresh tries again.
        if (!added) return D.changeStore(function (st) { st.repeats = st.repeats.map(function (x) { return due.some(function (r) { return r.id === x.id; }) ? Object.assign({}, x, { last: '' }) : x; }); });
        return true;
      });
    }).then(function () { making = false; });
  }
  function openRepeats() {
    if (!D.data.store) { D.toast('Your saved settings haven’t loaded. Use Refresh to try again.'); return; }
    function draw() {
      var list = D.data.store.repeats || [];
      D.noForm();
      D.openDialog(D.frame('Repeating tasks', 'Each one is added to My tasks every week, on its day, in term time.',
        '<form class="db-add"><input type="text" name="title" maxlength="200" autocomplete="off" data-fk="rep-new" placeholder="Check registers" aria-label="Repeating task"><select name="day" aria-label="Day">' + D.days.map(function (d, i) { return '<option value="' + (i + 1) + '">Every ' + d + '</option>'; }).join('') + '</select><button type="submit" class="db-btn db-btn-primary">Add</button></form>' +
        (list.length ? '<ul class="db-list db-rows">' + list.map(function (r) { return '<li><span>' + esc(r.title) + '<small>Every ' + D.days[r.day - 1] + '</small></span>' + btn('data-drop="' + esc(r.id) + '" aria-label="Stop repeating: ' + esc(r.title) + '"', 'Stop') + '</li>'; }).join('') + '</ul>'
          : none('None yet. You can also type “check registers every friday” in the search bar.')), ''),
      function (e) {
        var b = e.target.closest('[data-drop]');
        if (!b) return;
        b.disabled = true;
        D.changeStore(function (st) { st.repeats = st.repeats.filter(function (r) { return r.id !== b.getAttribute('data-drop'); }); }).then(function () { draw(); D.toast('Stopped. Tasks already made are still in your list.'); });
      });
      $('dbDialog').onsubmit = function (e) {
        e.preventDefault();
        var f = e.target.elements;
        if (!f.title.value.trim()) { f.title.focus(); return; }
        D.addRepeat({ title: f.title.value.trim(), repeat: Number(f.day.value), high: false }).then(function (ok) { if (ok) { f.title.value = ''; draw(); } });
      };
    }
    draw();
  }

  /* ---- Run a meeting ----
     Notes are kept in this browser as you type, until they are saved to Meetings & Minutes. */

  var MEET_KEY = 'fh-meeting';
  var meet = null;
  var meetTimer = null;
  function loadMeet() { try { return JSON.parse(D.kept(MEET_KEY)); } catch (e) { return null; } }
  function saveMeet() { D.keep(MEET_KEY, JSON.stringify(meet)); }
  function openMeeting() {
    var m = D.nextMeeting();
    var kept = loadMeet();
    var wrote = kept && kept.items.some(function (i) { return i.notes || i.actions; });
    if (wrote && (!m || kept.date !== m.date || kept.code !== (m.code || ''))) meet = kept;
    else if (!m) { D.toast(D.data.planner ? 'There are no more meetings in the PLI Planner.' : 'The PLI Planner didn’t load. Use Refresh to try again.'); return; }
    else if (wrote) meet = kept;
    else {
      // A published agenda in Meetings & Minutes wins over the planner's outline.
      var row = (D.data.meetings || []).filter(function (x) { return String(x.meeting_date).slice(0, 10) === m.date && x.status === 'published' && Array.isArray(x.agenda_rows) && x.agenda_rows.length; })[0];
      var items = row ? row.agenda_rows.map(function (r) {
        var t = C.agendaItems(String(r.time_allocated || ''))[0];
        return { title: r.agenda_item || 'Item', details: r.details || '', minutes: (t && (t.minutes || parseInt(t.title, 10))) || 0, notes: r.minutes || '', actions: r.action_items || '', spent: 0 };
      }) : C.agendaItems(m.agenda).map(function (i) { return { title: i.title, details: '', minutes: i.minutes, notes: '', actions: '', spent: 0 }; });
      if (!items.length) items = [{ title: m.title, details: '', minutes: 0, notes: '', actions: '', spent: 0 }];
      meet = { date: m.date, code: m.code || '', title: (m.code ? m.code + ', ' : '') + m.title, rowId: row ? row.id : null, stamp: row ? row.updated_at : null, items: items, at: 0 };
    }
    meet.running = false;
    drawMeet();
    $('dbMeeting').showModal();
  }
  function drawMeet() {
    var box = $('dbMeeting');
    var it = meet.items[meet.at];
    var total = meet.items.reduce(function (n, i) { return n + i.minutes; }, 0);
    var lastOne = meet.at === meet.items.length - 1;
    box.innerHTML = '<div class="db-meet-side"><h2 id="dbMeetingTitle">' + esc(meet.title) + '</h2><p>' + esc(D.longDate(D.parseYmd(meet.date))) + (total ? '. ' + total + ' minutes of timed items' : '') + '</p><ol>' + meet.items.map(function (i, n) {
      return '<li><button type="button" data-item="' + n + '" data-fk="item' + n + '"' + (n === meet.at ? ' aria-current="step"' : '') + ' class="' + (i.notes || i.actions ? 'is-noted' : '') + '"><span>' + esc(i.title) + '</span>' + (i.minutes ? '<small>' + i.minutes + ' min</small>' : '') + '</button></li>';
    }).join('') + '</ol></div>' +
      '<div class="db-meet-main"><div class="db-meet-clock"><span role="timer"></span>' + btn('data-run', meet.running ? 'Pause' : 'Start the clock', meet.running ? 'db-btn-well' : 'db-btn-lime') + '<button type="button" class="db-btn db-btn-icon db-btn-well" data-close aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>' +
      '<h3>' + esc(it.title) + '</h3>' + (it.details ? '<p class="db-meet-details">' + esc(it.details) + '</p>' : '') +
      '<label>Notes<textarea data-field="notes" rows="6">' + esc(it.notes) + '</textarea></label><label>Actions, one on each line<textarea data-field="actions" rows="3">' + esc(it.actions) + '</textarea></label>' +
      '<div class="db-dlg-foot">' + btn('data-mine', 'Add my actions to My tasks') + btn('data-copy', 'Copy minutes') + btn('data-save', meet.rowId ? 'Save minutes' : 'Save as draft minutes') +
      '<button type="button" class="db-btn db-btn-primary" data-next' + (lastOne ? ' disabled' : '') + '>Next item</button></div></div>';
    tickMeet();
  }
  function tickMeet() {
    var it = meet && meet.items[meet.at];
    var el = $('dbMeeting').querySelector('[role="timer"]');
    if (!it || !el) return;
    var left = it.minutes ? it.minutes * 60 - it.spent : it.spent;
    var over = it.minutes && left < 0;
    var s = Math.abs(left);
    el.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') + (over ? ' over' : it.minutes ? ' left' : '');
    el.className = over ? 'is-over' : '';
  }
  function runMeet(on) {
    clearInterval(meetTimer);
    meet.running = on;
    var from = Date.now() - meet.items[meet.at].spent * 1000;
    if (on) meetTimer = setInterval(function () { meet.items[meet.at].spent = Math.floor((Date.now() - from) / 1000); tickMeet(); }, 1000);
  }
  function minutes() { return C.minutesText({ title: meet.title, date: D.longDate(D.parseYmd(meet.date)), items: meet.items }); }
  $('dbMeeting').addEventListener('input', function (e) {
    var f = e.target.getAttribute('data-field');
    if (f) { meet.items[meet.at][f] = e.target.value; saveMeet(); }
  });
  $('dbMeeting').addEventListener('click', function (e) {
    var go = e.target.closest('[data-item]');
    var save = e.target.closest('[data-save]');
    if (go || e.target.closest('[data-next]')) {
      var on = meet.running;
      runMeet(false);
      meet.at = go ? Number(go.getAttribute('data-item')) : meet.at + 1;
      runMeet(on);
      saveMeet();
      drawMeet();
      $('dbMeeting').querySelector('[data-field="notes"]').focus();
    } else if (e.target.closest('[data-run]')) { runMeet(!meet.running); drawMeet(); }
    else if (e.target.closest('[data-copy]')) D.copy(minutes(), 'Minutes copied.');
    else if (e.target.closest('[data-mine]')) addActions();
    else if (save) saveMinutes(save);
  });
  function addActions() {
    var mine = {};
    (D.data.allTasks || []).forEach(function (t) { mine[t.title] = true; });
    var lines = meet.items[meet.at].actions.split(/\n+/).map(function (l) { return l.replace(/^[\s•*\-–]+/, '').trim(); }).filter(Boolean);
    var fresh = lines.map(function (l) { return C.parseCapture(l, new Date()); }).filter(function (g) { return !mine[g.title]; });
    if (!fresh.length) { D.toast(lines.length ? 'Those are already in your tasks.' : 'Write an action for this item first.'); return; }
    D.changeTasks(function () {
      return fresh.reduce(function (chain, g) { return chain.then(function () { return window.TeacherTasksService.addTask('todo', { title: g.title, dueDate: g.date || null, priority: g.high ? 'high' : 'normal' }); }); }, Promise.resolve());
    }, D.plural(fresh.length, 'action') + ' added to your tasks.');
  }
  function saveMinutes(button) {
    button.disabled = true;
    var ds = window.DataService;
    var job = meet.rowId
      ? ds.patchDepartmentMeetingMinutes(meet.rowId, meet.items.map(function (i) { return { minutes: i.notes, action_items: i.actions }; }), false, meet.stamp)
      : ds.createDepartmentMeeting({ meeting_date: meet.date, title: meet.title, status: 'draft', agenda_rows: meet.items.map(function (i) { return { agenda_item: i.title, details: i.details, time_allocated: i.minutes ? i.minutes + ' min' : '', minutes: i.notes, action_items: i.actions }; }) });
    job.then(function () {
      runMeet(false);
      try { localStorage.removeItem(MEET_KEY); } catch (e) { /* storage blocked: nothing was kept */ }
      $('dbMeeting').close();
      D.toast('Minutes saved in Meetings & Minutes.');
      D.load();
    }).catch(function (err) { button.disabled = false; D.toast(((err && err.message) || 'That didn’t save.') + ' Your notes are still here.'); });
  }
  $('dbMeeting').addEventListener('close', function () { if (meet) runMeet(false); });
  $('dbMeet').addEventListener('click', function (e) { if (e.target.closest('[data-run-meeting]')) openMeeting(); });

  /* ---- Big screen: for a wall or a second monitor. Nothing private on it. ---- */

  var wallTimer = null;
  var lock = null;
  function drawWall() {
    var now = new Date();
    var date = D.boardDate(true);
    var iso = D.ymd(date);
    var live = iso === today();
    var day = FT.dayNameFromDate(date);
    var times = FT.periodTimesForDay(day);
    var max = FT.periodsForDay(day);
    var mins = now.getHours() * 60 + now.getMinutes();
    var cur = 0;
    var next = 0;
    for (var p = 1; live && p <= max; p++) {
      if (mins >= D.minutesOf(times[p].start) && mins < D.minutesOf(times[p].end)) cur = p;
      if (!next && mins < D.minutesOf(times[p].start)) next = p;
    }
    var show = cur || next || 1;
    var cover = D.coverOn(iso);
    var say = cur ? 'Period ' + cur + ', ' + D.plural(D.minutesOf(times[cur].end) - mins, 'minute') + ' left' : next ? 'Period ' + next + ' starts at ' + times[next].start : 'School is back ' + D.longDate(date);
    var tiles = FT.allStaff().map(function (s) {
      var code = D.codeAt(s, day, show) || D.coverCode(cover, s.name, show);
      var kind = FT.slotKind(code);
      return '<li class="' + (kind === 'free' ? 'is-free' : 's-' + (kind === 'meeting' ? 'other' : FT.inferSubject(code, s.department))) + '"><span>' + esc(s.short) + '</span><b>' + (esc(code) || 'Free') + '</b><small>' + esc(s.room) + '</small></li>';
    }).join('');
    // On show to the room: never the user's own entries.
    var events = D.upcoming(function (e) { return !e.mine; }).slice(0, 4);
    var focus = D.data.focus && D.data.focus.focus;
    $('dbWall').querySelector('.db-wall-in').innerHTML = '<div class="db-wall-top"><div class="db-wall-time">' + String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0') + '</div><div><h2>' + esc(D.longDate(now)) + '</h2><p>' + esc(say) + '</p>' + (focus ? '<p class="db-wall-focus">' + esc(focus) + '</p>' : '') + '</div></div>' +
      '<h3>' + (cur ? 'Where everyone is now' : live && next ? 'Next, in period ' + next : esc(day) + ', period ' + show) + '</h3><ul class="db-wall-staff">' + tiles + '</ul>' +
      '<h3>Coming up</h3><ul class="db-wall-events">' + events.map(function (e) { return '<li class="k-' + D.kindOf(e) + '"><b>' + esc(D.dayLabel(onDay(e))) + '</b><span>' + esc(e.title) + '</span></li>'; }).join('') + '</ul>';
  }
  function openWall() {
    var box = $('dbWall');
    box.innerHTML = '<div class="db-wall-in"></div><button type="button" class="db-btn db-btn-icon" data-close aria-label="Close the big screen"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>';
    drawWall();
    box.showModal();
    wallTimer = setInterval(drawWall, 10000);
    if (box.requestFullscreen) box.requestFullscreen().catch(function () { /* it still fills the window */ });
    if (navigator.wakeLock) navigator.wakeLock.request('screen').then(function (l) { if (box.open) lock = l; else l.release(); }).catch(function () { /* the screen may sleep as usual */ });
  }
  $('dbWall').addEventListener('close', function () {
    clearInterval(wallTimer);
    if (lock) { lock.release(); lock = null; }
    if (document.fullscreenElement) document.exitFullscreen();
  });
  [$('dbMeeting'), $('dbWall')].forEach(function (d) {
    d.addEventListener('click', function (e) { if (e.target.closest('[data-close]')) d.close(); });
    var toastBox = $('dbToast');
    d.addEventListener('close', function () { document.body.appendChild(toastBox); });
  });

  /* ---- Choose panels, remembered in this browser ---- */

  var PANELS = [['ahead', 'The next 12 weeks'], ['work', 'School work'], ['tasks', 'My tasks'], ['sticky', 'Sticky notes'], ['calendar', 'Calendar'], ['meeting', 'Next meeting'], ['announcements', 'Announcements'], ['quality', 'Quality focus'], ['budgets', 'Budgets']];
  function hiddenPanels() { try { return JSON.parse(D.kept('fh-hidden-panels')) || []; } catch (e) { return []; } }
  function applyPanels() {
    var off = hiddenPanels();
    document.querySelectorAll('#dashboard [data-panel]').forEach(function (p) { p.hidden = off.indexOf(p.getAttribute('data-panel')) !== -1; });
    document.querySelectorAll('#dashboard .db-stack').forEach(function (s) { s.hidden = !s.querySelector('[data-panel]:not([hidden])'); });
    document.querySelectorAll('#dashboard .db-row:not(.db-row-top)').forEach(function (r) {
      var n = Array.prototype.filter.call(r.children, function (c) { return !c.hidden; }).length;
      r.hidden = !n;
      r.setAttribute('data-n', n);
    });
  }
  function openPanels() {
    var off = hiddenPanels();
    D.openDialog(D.frame('Choose panels', 'Remembered in this browser. My day, the faculty board and ' + (D.desk ? 'Inbox' : 'Needs your attention') + ' always show.',
      '<ul class="db-list db-choose">' + PANELS.map(function (p) { return '<li><label><input type="checkbox" value="' + p[0] + '"' + (off.indexOf(p[0]) === -1 ? ' checked' : '') + '><span>' + p[1] + '</span></label></li>'; }).join('') + '</ul>', '<button type="button" class="db-btn db-btn-primary" data-close>Done</button>'));
    $('dbDialog').onsubmit = null;
    $('dbDialog').onchange = function () {
      D.keep('fh-hidden-panels', JSON.stringify(Array.prototype.map.call($('dbDialog').querySelectorAll('.db-choose input:not(:checked)'), function (i) { return i.value; })));
      applyPanels();
    };
  }
  applyPanels();

  /* ---- The Tools menu, and the same tools in search ---- */

  var TOOLS = [
    ['Add to calendar', 'Just for you, or for everyone', function () { D.openEvent(); }, 'event date private diary', 'M4 5h16v15H4zM4 10h16M9 3v4M15 3v4M12 12.5v5M9.5 15h5'],
    ['Start my day', 'Clear what’s left over and plan your free periods', function () { openRitual('start'); }, 'morning routine', 'M12 3v3M5 7l2 2M19 7l-2 2M3 17h18M7 17a5 5 0 0 1 10 0'],
    ['Wrap up', 'See what got done and move the rest', function () { openRitual('wrap'); }, 'end of day finish review', 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z'],
    ['Find a time', 'When everyone you need is free', openFind, 'meeting availability common free slot', 'M4 5h16v15H4zM4 10h16M9 3v4M15 3v4M9 15l2 2 4-4'],
    ['Cover', 'Who is off, and who can take their classes', function () { D.openCover(); }, '', 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 12-5M16 19h6M19 16v6'],
    ['Meeting notes', 'Your own private log of meetings you go to', function () { window.location.href = window.fhNavHref('fh_notes.html?new=1'); }, 'pt meeting write log minutes', 'M5 3h10l4 4v14H5zM9 10h6M9 14h6M9 18h3'],
    ['Run a meeting', 'Agenda, clock, notes and actions', openMeeting, 'dm department minutes agenda', 'M4 5h16M4 10h10M4 15h7M18 13v4l2 2'],
    ['Announcement notes', 'Jot them down all week, then write them up', function () { D.openAnnNotes(); }, 'staff update post jot', 'M5 4h14v11l-5 5H5zM14 20v-5h5M8.5 8.5h7M8.5 12h4'],
    ['Weekly briefing', 'Draft an update for staff', D.openBriefing, '', 'M4 4h16v12H9l-5 4z'],
    ['Repeating tasks', 'Jobs that come round every week', openRepeats, 'recurring every weekly', 'M4 12a8 8 0 0 1 14-5l2 2M20 4v5h-5M20 12a8 8 0 0 1-14 5l-2-2M4 20v-5h5'],
    ['Focus timer', 'One job, one clock', function () { D.focusOn(null); }, '', 'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 9v4l3 2M9 2h6'],
    ['Big screen', 'A clock and staff board for a second monitor', openWall, 'wall display fullscreen monitor kiosk', 'M3 5h18v12H3zM8 21h8M12 17v4'],
    ['Choose panels', 'Show only what you use', openPanels, 'layout hide customise', 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z']
  ];
  D.moreActions = TOOLS.filter(function (t) { return ['Cover', 'Weekly briefing', 'Focus timer'].indexOf(t[0]) === -1; }).map(function (t) { return { label: t[0], more: t[3] + ' ' + t[1], hint: 'Tool', run: t[2] }; });
  $('dbToolsOpen').addEventListener('click', function () {
    D.noForm();
    D.openDialog(D.frame('Tools', '', '<ul class="db-list db-tools">' + TOOLS.map(function (t, i) {
      return '<li><button type="button" data-tool="' + i + '"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + t[4] + '"/></svg><span><b>' + t[0] + '</b>' + t[1] + '</span></button></li>';
    }).join('') + '</ul>'), function (e) {
      var b = e.target.closest('[data-tool]');
      if (!b) return;
      $('dbDialog').close();
      TOOLS[b.getAttribute('data-tool')][2]();
    }, true);
  });

  D.openRitual = openRitual;
  D.openFind = openFind;
  D.openWall = openWall;
  D.openWeek = openWeek;
  D.renderAhead = renderAhead;
  D.openPanels = openPanels;
  D.loaded = function () { renderAhead(); makeRepeats(); };
  D.redraw = renderAhead;
  renderAhead();
  D.renderNow();
})();
