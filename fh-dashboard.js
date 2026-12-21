/**
 * Leadership dashboard: the admin's home page (faculty_head_hub.html).
 * Every panel reads a service the hub already has. A source that fails says so in
 * its own panel and never blanks the page.
 *
 * It is meant to be left open: the clock and board repaint every 30 seconds, and
 * the data reloads every 10 minutes while the page is on screen. The online tracker
 * scores load once and on Refresh only, because each read is written to the audit log.
 */
(function () {
  'use strict';

  var RELOAD_MS = 10 * 60000;
  var MINUTES_LOOKBACK_DAYS = 45;
  var WEEKS_AHEAD = 6;
  // Subject colours: bright on the dark board, stronger on white.
  var SUBJECTS = [
    { code: 'drama', name: 'Drama', color: 'var(--drama-500)' },
    { code: 'art_design', name: 'Art & Design', color: 'var(--art-500)' },
    { code: 'photography', name: 'Photography', color: 'var(--photo-500)' }
  ];
  var DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
  var MONTH_KEYS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'June', '', 'Aug', 'Sept', 'Oct', 'Nov', 'Dec'];

  // null = that source failed, undefined = still loading.
  var data = {};
  var tasksKnown = null;
  var pickedDay = null;
  var pickedPeriod = null;
  var lastLoad = 0;
  var loading = false;

  /* ---- Helpers ---- */

  function $(id) { return document.getElementById(id); }
  function esc(v) {
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function href(h) { return esc(window.fhNavHref ? window.fhNavHref(h) : h); }
  function pad(n) { return String(n).padStart(2, '0'); }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseYmd(s) { var p = String(s).slice(0, 10).split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); }
  function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function daysUntil(iso) { return Math.round((parseYmd(iso) - parseYmd(ymd(new Date()))) / 86400000); }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : (many || one + 's')); }
  function money(n) { return '£' + Number(n || 0).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function shortDate(d) { return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }); }
  function longDate(d) { return d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }); }
  function dayLabel(iso) {
    var n = daysUntil(iso);
    return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : shortDate(parseYmd(iso));
  }
  function whenLabel(iso) {
    var d = new Date(iso);
    return isNaN(d.getTime()) ? '' : dayLabel(ymd(d)) + ', ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function minutesOf(hhmm) { var p = String(hhmm || '').split(':'); return Number(p[0]) * 60 + Number(p[1]); }
  function safe(fn) {
    try { return Promise.resolve(fn()).catch(function () { return null; }); }
    catch (e) { return Promise.resolve(null); }
  }
  var toastTimer = null;
  function toast(msg) {
    var t = $('dbToast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 3600);
  }
  var TICK = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7"/></svg>';

  /* ---- School days ---- */

  function terms() { return (window.SchoolWorkHome && window.SchoolWorkHome.TERMS) || []; }
  function calendarEvents() {
    return data.events && data.events.length ? data.events : (window.ACADEMIC_CALENDAR_DEFAULT_EVENTS || []);
  }
  function isHolidayEvent(e) {
    return String(e.category || '').toLowerCase() === 'holiday' || /^holiday\b/i.test(e.title || '');
  }
  function closedReason(d) {
    var iso = ymd(d);
    var hit = calendarEvents().filter(function (e) {
      return String(e.date || '').slice(0, 10) === iso && (isHolidayEvent(e) || e.category === 'inset');
    })[0];
    if (!hit) return '';
    return String(hit.title).replace(/^holiday\s*[–\-:·]?\s*/i, '').trim() || 'Holiday';
  }
  function isSchoolDay(d) {
    if (d.getDay() === 0 || d.getDay() === 6 || closedReason(d)) return false;
    var iso = ymd(d);
    var all = terms();
    return !all.length || all.some(function (t) { return iso >= t.start && iso <= t.end; });
  }
  function nextSchoolDay(from) {
    for (var i = 0; i < 90; i++) {
      var d = addDays(from, i);
      if (isSchoolDay(d)) return d;
    }
    return null;
  }
  function mondayOf(d) { return addDays(d, d.getDay() === 0 ? -6 : 1 - d.getDay()); }

  /* ---- Head ---- */

  function renderHead() {
    var now = new Date();
    var greeting = now.getHours() < 12 ? 'Good morning' : now.getHours() < 18 ? 'Good afternoon' : 'Good evening';
    $('dbGreeting').textContent = greeting + (data.firstName ? ', ' + data.firstName : '');

    var today = ymd(now);
    var where = '';
    terms().forEach(function (t) {
      if (today >= t.start && today <= t.end) {
        where = t.name + ', week ' + (Math.round((mondayOf(parseYmd(today)) - mondayOf(parseYmd(t.start))) / 604800000) + 1);
      }
    });
    if (now.getDay() > 0 && now.getDay() < 6 && !isSchoolDay(now)) {
      var back = nextSchoolDay(now);
      where = (closedReason(now) || 'Out of term') + (back ? '. Next school day is ' + longDate(back) : '');
    }
    $('dbDate').textContent = longDate(now) + (where ? '. ' + where + '.' : '.');

    var list = terms();
    var spans = list.map(function (t) { return Math.max(1, (parseYmd(t.end) - parseYmd(t.start)) / 86400000); });
    $('dbYear').style.gridTemplateColumns = spans.map(function (s) { return s + 'fr'; }).join(' ');
    $('dbYear').innerHTML = list.map(function (t, i) {
      var done = Math.max(0, Math.min(1, (now - parseYmd(t.start)) / (spans[i] * 86400000)));
      var current = today >= t.start && today <= t.end;
      var next = !current && today < t.start && (i === 0 || today > list[i - 1].end);
      var left = daysUntil(current ? t.end : t.start);
      var text = current ? plural(left, 'day') + ' left' : next ? 'starts in ' + plural(left, 'day') : done === 1 ? 'finished' : '';
      return '<div class="db-term' + (current || next ? ' is-now' : '') + '"><div class="db-term-track"><i style="width:' + (done * 100).toFixed(1) + '%"></i></div>' +
        '<div class="db-term-label">' + esc(t.name) + (text ? ' <span>' + text + '</span>' : '') + '</div></div>';
    }).join('');
  }

  /* ---- Right now ---- */

  // A ring that fills clockwise. frac is 0 to 1.
  function ring(frac, big, small, cls, label) {
    var len = 2 * Math.PI * 42;
    var f = Math.max(0, Math.min(1, frac));
    return '<div class="db-ring ' + (cls || '') + '" role="img" aria-label="' + esc(label) + '"><svg viewBox="0 0 100 100" aria-hidden="true"><circle class="r-track" cx="50" cy="50" r="42"/>' +
      (f > 0 ? '<circle class="r-fill" cx="50" cy="50" r="42" stroke-dasharray="' + (f * len).toFixed(2) + ' ' + len.toFixed(2) + '" transform="rotate(-90 50 50)"/>' : '') +
      '</svg><div class="db-ring-in" aria-hidden="true"><b>' + big + '</b><small>' + small + '</small></div></div>';
  }

  function renderNow() {
    var FT = window.FacultyTimetableData;
    var me = FT && FT.getStaffByName(FT.FACULTY_HEAD_NAME);
    if (!me) { $('dbNow').hidden = true; return; }
    var now = new Date();
    var date = boardDate(true);
    var isToday = ymd(date) === ymd(now);
    var day = FT.dayNameFromDate(date);
    var max = FT.periodsForDay(day);
    var times = FT.periodTimesForDay(day) || {};
    var mins = now.getHours() * 60 + now.getMinutes();
    var nowP = 0;
    var nextP = 0;
    var p;
    if (isToday) {
      for (p = 1; p <= max; p++) {
        if (mins >= minutesOf(times[p].start) && mins < minutesOf(times[p].end)) nowP = p;
        if (!nextP && mins < minutesOf(times[p].start)) nextP = p;
      }
    }
    function mine(q) {
      var code = codeAt(me, day, q);
      return !code ? 'free' : FT.slotKind(code) === 'meeting' ? code : 'teaching ' + code;
    }
    var dial, title, line, after = '';
    if (nowP) {
      var from = minutesOf(times[nowP].start);
      var to = minutesOf(times[nowP].end);
      dial = ring((mins - from) / (to - from), to - mins, 'min left', '', (to - mins) + ' minutes left in period ' + nowP);
      title = codeAt(me, day, nowP) ? (FT.slotKind(codeAt(me, day, nowP)) === 'meeting' ? codeAt(me, day, nowP) : 'Teaching ' + codeAt(me, day, nowP)) : 'You’re free';
      line = 'Period ' + nowP + ', until ' + times[nowP].end;
      after = nextP ? 'Next, period ' + nextP + ': ' + mine(nextP) : 'Last period of the day';
    } else if (nextP) {
      var wait = minutesOf(times[nextP].start) - mins;
      var gap = nextP > 1 ? minutesOf(times[nextP].start) - minutesOf(times[nextP - 1].end) : 0;
      dial = ring(gap ? 1 - wait / gap : 0, wait > 99 ? Math.floor(wait / 60) + 'h' : wait, wait > 99 ? 'to go' : 'min to go', '', wait + ' minutes until period ' + nextP);
      title = nextP === 1 ? 'Before school' : gap >= 30 ? 'Lunch' : 'Break';
      line = 'Period ' + nextP + ' starts at ' + times[nextP].start;
      after = 'You’re ' + mine(nextP);
    } else {
      var n = daysUntil(ymd(date));
      dial = ring(1, n, n === 1 ? 'day' : 'days', '', plural(n, 'day') + ' until the next school day');
      title = closedReason(now) || (now.getDay() === 0 || now.getDay() === 6 ? 'Weekend' : 'Finished for today');
      line = 'Back in school on ' + longDate(date);
    }
    var cells = '';
    for (p = 1; p <= max; p++) {
      var code = codeAt(me, day, p);
      var kind = FT.slotKind(code);
      var subj = kind === 'free' ? 'free' : kind === 'meeting' ? 'other' : FT.inferSubject(code, me.department);
      cells += '<li class="s-' + subj + (p === nowP ? ' is-now' : '') + (isToday && mins >= minutesOf(times[p].end) ? ' is-past' : '') + '"' + (p === nowP ? ' aria-current="true"' : '') + '>' +
        '<small>P' + p + '</small><b>' + (esc(code) || 'Free') + '</b><small>' + esc(times[p].start) + '</small></li>';
    }
    $('dbNow').innerHTML = '<div class="db-now-top">' + dial + '<div><h2>' + esc(title) + '</h2><p>' + esc(line) + '</p>' + (after ? '<p class="db-now-next">' + esc(after) + '</p>' : '') + '</div></div>' +
      '<ol class="db-myday" aria-label="My periods on ' + esc(longDate(date)) + '">' + cells + '</ol>';
  }

  /* ---- Tiles ---- */

  function upcoming(test) {
    var today = ymd(new Date());
    return calendarEvents().filter(function (e) {
      return String(e.date || '').slice(0, 10) >= today && !isHolidayEvent(e) && test(e);
    }).sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
  }
  function kindOf(e) {
    var c = String(e.category || '');
    if (c === 'reporting' || c === 'deadline') return 'reporting';
    if (c === 'meeting' || /\b(DM|MOD)\s?\d/i.test(e.title || '')) return 'meeting';
    return 'other';
  }
  function countdown(iso) {
    var n = daysUntil(iso);
    if (n === 0) return '<div class="db-tile-num is-word">Today</div>';
    return '<div class="db-tile-num">' + n + '<small>' + (n === 1 ? 'day' : 'days') + '</small></div>';
  }
  function tile(tone, link, num, label, text, alert) {
    return '<a class="db-tile t-' + tone + (alert ? ' is-alert' : '') + '" href="' + link + '">' + num +
      '<div><div class="db-tile-label">' + label + '</div><div class="db-tile-text">' + esc(text) + '</div></div></a>';
  }
  function word(s) { return '<div class="db-tile-num is-word">' + s + '</div>'; }
  function renderTiles() {
    var html = '';
    var due = upcoming(function (e) { return kindOf(e) === 'reporting'; })[0];
    html += due
      ? tile('coral', href('fh_calendar.html'), countdown(due.date), 'Next deadline, ' + esc(shortDate(parseYmd(due.date))), due.title)
      : tile('coral', href('fh_calendar.html'), word('None'), 'Next deadline', 'Nothing on the calendar');

    var m = nextMeeting();
    html += m
      ? tile('blue', 'faculty-hub.html?panel=embed-dm-planner', countdown(m.date), esc(m.code || 'Meeting') + ', ' + esc(shortDate(parseYmd(m.date))), m.title)
      : tile('blue', 'faculty-hub.html?panel=embed-dm-planner', word(data.planner === undefined ? '…' : data.planner === null ? '?' : 'None'), 'Next faculty meeting', data.planner === null ? 'The DM Planner did not load' : 'Nothing planned');

    if (data.tasks) {
      var today = ymd(new Date());
      var open = data.tasks;
      var late = open.filter(function (t) { return t.dueDate && t.dueDate < today; }).length;
      var now = open.filter(function (t) { return t.dueDate === today; }).length;
      html += tile('amber', '#dbTasksTitle', '<div class="db-tile-num">' + open.length + '<small>open</small></div>', 'My tasks',
        late || now ? [late ? late + ' overdue' : '', now ? now + ' due today' : ''].filter(Boolean).join(', ') : 'Nothing overdue', late > 0);
    } else {
      html += tile('amber', '#dbTasksTitle', word(data.tasks === null ? '?' : '…'), 'My tasks', data.tasks === null ? 'Tasks did not load' : 'Loading');
    }

    if (data.budgets && data.budgets.length) {
      var left = data.budgets.reduce(function (s, b) { return s + b.budget_gbp - b.spent_gbp - b.committed_gbp; }, 0);
      var over = data.budgets.filter(isOver);
      html += tile('teal', href('fh_procurement.html'), word((left < 0 ? '-' : '') + '£' + Math.abs(Math.round(left)).toLocaleString('en-GB')), 'Budget left, all subjects',
        over.length ? over.map(subjectName).join(' and ') + ' over budget' : 'Every subject within budget', over.length > 0);
    } else {
      html += tile('teal', href('fh_procurement.html'), word(data.budgets === undefined ? '…' : data.budgets === null ? '?' : 'None'), 'Budget left', data.budgets === null ? 'Budgets did not load' : 'No budgets set');
    }
    $('dbTiles').innerHTML = html;
  }

  /* ---- Faculty board ---- */

  function boardDate(ignorePick) {
    if (pickedDay && !ignorePick) return pickedDay;
    var now = new Date();
    var FT = window.FacultyTimetableData;
    var d = nextSchoolDay(now);
    // Once today's last bell has gone, look ahead to the next school day.
    if (d && ymd(d) === ymd(now)) {
      var name = FT.dayNameFromDate(now);
      var last = FT.periodTimesForDay(name)[FT.periodsForDay(name)];
      if (last && now.getHours() * 60 + now.getMinutes() >= minutesOf(last.end)) d = nextSchoolDay(addDays(now, 1));
    }
    return d || addDays(mondayOf(now), 7);
  }
  function codeAt(row, day, p) { var c = (row.tt && row.tt[day]) || {}; return c[p] || ''; }

  function renderBoard() {
    var FT = window.FacultyTimetableData;
    if (!FT) { $('dbBoard').innerHTML = '<p>The timetable did not load.</p>'; return; }
    var now = new Date();
    var date = boardDate();
    var isToday = ymd(date) === ymd(now);
    var day = FT.dayNameFromDate(date);
    var max = FT.periodsForDay(day);
    var times = FT.periodTimesForDay(day) || {};
    var mins = now.getHours() * 60 + now.getMinutes();
    var live = isToday && isSchoolDay(now);
    var nowP = 0;
    var nextP = 0;
    var p;
    for (p = 1; p <= max; p++) {
      if (!times[p]) continue;
      if (live && mins >= minutesOf(times[p].start) && mins < minutesOf(times[p].end)) nowP = p;
      if (live && !nextP && mins < minutesOf(times[p].start)) nextP = p;
    }
    var shown = pickedPeriod && pickedPeriod <= max ? pickedPeriod : nowP || nextP || 1;

    var closed = closedReason(date);
    $('dbBoardTitle').textContent = isToday ? 'Faculty today' : 'Faculty on ' + longDate(date);
    var sub;
    if (closed) sub = closed + '. Usual ' + day + ' timetable shown.';
    else if (nowP) sub = 'Period ' + nowP + ' now, ' + plural(minutesOf(times[nowP].end) - mins, 'minute') + ' left';
    else if (live && nextP) sub = 'Period ' + nextP + ' starts at ' + times[nextP].start;
    else if (!pickedDay && !isToday) sub = 'The next school day';
    else sub = 'Usual ' + day + ' timetable';
    $('dbBoardSub').textContent = sub;

    var monday = mondayOf(date);
    $('dbDays').innerHTML = DAY_NAMES.map(function (n, i) {
      return '<button type="button" data-day="' + ymd(addDays(monday, i)) + '" aria-pressed="' + (n === day) + '" aria-label="' + n + '">' + n.slice(0, 3) + '</button>';
    }).join('');

    var rows = FT.dramaDisplayRows().concat(FT.artStaff());
    var teachers = FT.allStaff();
    // The cover row only matters on days that have classes going out to cover.
    rows = rows.filter(function (r) {
      return teachers.indexOf(r) !== -1 || Object.keys((r.tt && r.tt[day]) || {}).length > 0;
    });
    var head = '';
    for (p = 1; p <= max; p++) {
      head += '<th scope="col"' + (p === nowP ? ' class="is-now"' : '') + '><button type="button" data-period="' + p + '" aria-pressed="' + (p === shown) + '" title="Who is free in period ' + p + '">' +
        '<b>P' + p + '</b><span>' + esc(times[p] ? times[p].start : '') + '</span></button></th>';
    }
    var body = rows.map(function (r) {
      var cover = teachers.indexOf(r) === -1;
      var cells = '';
      for (var q = 1; q <= max; q++) {
        var code = codeAt(r, day, q);
        var kind = FT.slotKind(code);
        var subj = kind === 'free' ? 'free' : kind === 'meeting' ? 'other' : FT.inferSubject(code, r.department);
        var past = live && times[q] && mins >= minutesOf(times[q].end);
        cells += '<td class="s-' + subj + (q === shown ? ' is-picked' : '') + (past ? ' is-past' : '') + '" title="' +
          esc((r.name || 'Cover') + ', period ' + q + ': ' + (code || (cover ? 'no cover' : 'free')) + (code && r.room ? ', ' + r.room : '')) + '">' + (esc(code) || (cover ? '' : 'Free')) + '</td>';
      }
      return '<tr' + (cover ? ' class="is-cover"' : '') + '><th scope="row">' + esc(r.short || r.name) + '<small>' + esc(r.room || (cover ? 'Out to cover' : '')) + '</small></th>' + cells + '</tr>';
    }).join('');
    $('dbBoard').innerHTML = '<table class="db-tt"><colgroup><col class="c-name"><col span="' + max + '"></colgroup><thead><tr><td></td>' + head + '</tr></thead><tbody>' + body + '</tbody></table>';

    var free = teachers.filter(function (s) { return !codeAt(s, day, shown); });
    $('dbBoardFoot').innerHTML = '<b>Free in period ' + shown + '</b>' +
      (free.length ? free.map(function (s) { return '<span class="db-free">' + esc(s.short) + '</span>'; }).join('') : '<span>Nobody</span>') +
      '<span class="db-legend" aria-hidden="true"><span style="--c:var(--b-drama)">Drama</span><span style="--c:var(--b-art)">Art</span><span style="--c:var(--b-photo)">Photography</span><span style="--c:var(--b-other)">Other</span></span>';
  }

  /* ---- Needs your attention ---- */

  var ICON = {
    urgent: '<path d="M12 8v5M12 16.5v.01"/><circle cx="12" cy="12" r="9"/>',
    warn: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17v.01"/>',
    info: '<path d="M5 12h14M13 6l6 6-6 6"/>'
  };
  function subjectName(row) {
    var hit = SUBJECTS.filter(function (s) { return s.code === row.subject_code; })[0];
    return hit ? hit.name : row.subject_code;
  }
  function isOver(b) { return b.budget_gbp > 0 && b.spent_gbp + b.committed_gbp > b.budget_gbp; }
  function linkBtn(url, label) { return '<a class="db-btn db-btn-sm" href="' + url + '">' + label + '</a>'; }

  function renderTodo() {
    var items = [];
    var failed = [];
    function add(level, title, detail, actions) { items.push({ level: level, title: title, detail: detail, actions: actions }); }
    function check(key, label) { if (data[key] === null) failed.push(label); return data[key] || []; }

    check('requests', 'calendar requests').forEach(function (r) {
      var who = (data.requesters || {})[r.requester_id] || 'A member of staff';
      var dates = dayLabel(r.date) + (r.end_date && r.end_date !== r.date ? ' to ' + dayLabel(r.end_date) : '');
      add('urgent', 'Calendar request: ' + r.title, who + ', ' + dates,
        '<button class="db-btn db-btn-sm db-btn-primary" type="button" data-approve="' + esc(r.id) + '">Approve</button>' +
        '<button class="db-btn db-btn-sm" type="button" data-decline="' + esc(r.id) + '">Decline</button>');
    });

    var submitted = check('submitted', 'purchase requests');
    if (submitted.length) add('urgent', plural(submitted.length, 'purchase request') + ' to approve', 'Oldest sent ' + whenLabel(submitted[0].submitted_at || submitted[0].created_at), linkBtn(href('fh_procurement.html'), 'Review'));

    check('budgets', 'budgets').filter(isOver).forEach(function (b) {
      add('urgent', subjectName(b) + ' is ' + money(b.spent_gbp + b.committed_gbp - b.budget_gbp) + ' over budget',
        money(b.spent_gbp + b.committed_gbp) + ' spent or committed, from ' + money(b.budget_gbp), linkBtn(href('fh_procurement.html'), 'Open procurement'));
    });

    var today = ymd(new Date());
    var since = ymd(addDays(new Date(), -MINUTES_LOOKBACK_DAYS));
    check('meetings', 'meetings').filter(function (m) {
      var md = String(m.meeting_date || '').slice(0, 10);
      return md && md < today && md >= since && m.minutes_recording_status !== 'complete';
    }).slice(0, 3).forEach(function (m) {
      add('warn', 'Minutes not finished: ' + (m.title || 'Department meeting'), 'Meeting on ' + shortDate(parseYmd(m.meeting_date)), linkBtn(href('fh_department_meetings.html'), 'Open minutes'));
    });

    var approved = data.approved || [];
    if (approved.length) add('warn', plural(approved.length, 'approved order') + ' waiting on the office', 'Mark as processed once the order has gone through.', linkBtn(href('fh_procurement.html'), 'Open orders'));

    var gaps = check('tracking', 'online tracker scores').filter(function (t) { return t.scored < t.total; });
    if (gaps.length) {
      add('warn', plural(gaps.length, 'class', 'classes') + ' with pupils missing online scores',
        gaps.slice(0, 3).map(function (t) { return t.label + ' (' + t.scored + ' of ' + t.total + ')'; }).join(', ') + (gaps.length > 3 ? ' and ' + (gaps.length - 3) + ' more' : ''),
        linkBtn(href('fh_tracking_online.html'), 'Open tracking'));
    }

    var anns = check('announcements', 'announcements');
    var drafts = anns.filter(function (a) { return a.state === 'draft'; });
    if (drafts.length) add('info', plural(drafts.length, 'announcement draft') + ' not posted yet', drafts.slice(0, 2).map(function (a) { return a.title; }).join(', ') + (drafts.length > 2 ? ' and ' + (drafts.length - 2) + ' more' : ''), linkBtn(href('fh_announcements.html?tab=draft'), 'Review drafts'));
    if (data.announcements && !anns.some(function (a) { return a.state === 'live'; })) add('info', 'Nothing is live on the staff home page', 'Staff see an empty announcements card.', linkBtn(href('fh_announcements.html?new=1'), 'Post one'));

    var rank = { urgent: 0, warn: 1, info: 2 };
    items.sort(function (a, b) { return rank[a.level] - rank[b.level]; });
    $('dbTodoCount').hidden = !items.length;
    $('dbTodoCount').textContent = items.length;
    $('dbTodoCount').setAttribute('aria-label', plural(items.length, 'item'));
    var html = items.length
      ? '<ul class="db-list db-todo">' + items.map(function (it) {
        return '<li><span class="db-mark is-' + it.level + '" aria-hidden="true"><svg viewBox="0 0 24 24">' + ICON[it.level] + '</svg></span><div>' +
          '<div class="db-todo-title">' + esc(it.title) + '</div><div class="db-todo-detail">' + esc(it.detail) + '</div>' +
          '<div class="db-todo-actions">' + it.actions + '</div></div></li>';
      }).join('') + '</ul>'
      : failed.length ? '' : '<div class="db-clear"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 13l4 4L19 7"/></svg>You’re all caught up</div>';
    if (failed.length) html += '<p class="db-note">Couldn’t check ' + esc(failed.join(', ')) + '. Use Refresh to try again.</p>';
    $('dbTodo').innerHTML = html;
  }

  /* ---- My tasks ----
     The service saves the whole list at once, so every change reads the account copy
     first. A failed read stops the change; it must never save over the list. */

  function readTasks() {
    var S = window.TeacherTasksService;
    if (!S) return Promise.reject(new Error('Tasks did not load.'));
    return window.supabase.auth.getSession().then(function (r) {
      var session = r && r.data && r.data.session;
      if (!session) throw new Error('Sign in again to use your tasks.');
      return window.supabase.from('pupil_data').select('updated_at').eq('user_id', session.user.id).eq('data_type', S.DATA_KEY).maybeSingle();
    }).then(function (res) {
      if (res.error) throw new Error('Your tasks could not be read. Nothing was changed.');
      var exists = !!res.data;
      return S.load().then(function (st) {
        if (exists && !st.tasks.length && tasksKnown !== 0) throw new Error('Your tasks could not be read. Nothing was changed.');
        tasksKnown = st.tasks.length;
        return st;
      });
    });
  }
  function takeTasks() {
    data.allTasks = window.TeacherTasksService.getState().tasks;
    tasksKnown = data.allTasks.length;
    data.tasks = window.TeacherTasksService.getHomePreviewTasks({ limit: 500 });
  }
  function changeTasks(fn, done) {
    return readTasks().then(fn).then(function () {
      takeTasks();
      renderTasks(); renderTiles(); renderMeeting(); renderQuality();
      if (done) toast(done);
      return true;
    }).catch(function (err) {
      toast((err && err.message) || 'That didn’t save. Try again.');
      return false;
    });
  }
  function renderTasks() {
    var el = $('dbTasks');
    if (data.tasks === undefined) return;
    if (data.tasks === null) { el.innerHTML = '<p class="db-note">Your tasks didn’t load. Use Refresh to try again.</p>'; return; }
    if (!data.tasks.length) { el.innerHTML = '<p class="db-note">No open tasks. Add one above.</p>'; return; }
    el.innerHTML = '<ul class="db-list">' + data.tasks.slice(0, 12).map(function (t) {
      var n = t.dueDate ? daysUntil(t.dueDate) : null;
      var cls = n == null ? '' : n < 0 ? ' is-late' : n <= 3 ? ' is-soon' : '';
      var due = n == null ? (t.priority === 'high' ? 'High' : '') : n < 0 ? plural(-n, 'day') + ' late' : dayLabel(t.dueDate);
      return '<li class="db-task"><button type="button" class="db-tick" data-done="' + esc(t.id) + '" aria-label="Mark done: ' + esc(t.title) + '">' + TICK + '</button>' +
        '<span class="db-task-title">' + esc(t.title) + '</span>' + (due ? '<span class="db-due' + cls + '">' + esc(due) + '</span>' : '') + '</li>';
    }).join('') + '</ul>' + (data.tasks.length > 12 ? '<p class="db-note">and ' + (data.tasks.length - 12) + ' more on your board</p>' : '');
  }
  function taskLine(text, title) {
    var added = (data.allTasks || []).some(function (t) { return t.title === title; });
    return '<li class="db-line"><span>' + esc(text) + '</span><button type="button" class="db-link-btn" data-add-task="' + esc(title) + '"' + (added ? ' disabled' : '') +
      ' aria-label="' + (added ? 'In my tasks: ' : 'Add to my tasks: ') + esc(text) + '">' + (added ? 'In my tasks' : 'Add task') + '</button></li>';
  }

  /* ---- Next meeting ---- */

  function nextMeeting() {
    var today = ymd(new Date());
    return ((data.planner && data.planner.meetings) || []).filter(function (m) {
      return String(m.date || '') >= today;
    }).sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); })[0] || null;
  }
  function renderMeeting() {
    var el = $('dbMeet');
    if (data.planner === undefined) return;
    if (data.planner === null) { el.innerHTML = '<p class="db-note">The DM Planner didn’t load.</p>'; return; }
    var m = nextMeeting();
    if (!m) { el.innerHTML = '<p class="db-note">No more meetings in the DM Planner this session.</p>'; return; }
    var d = parseYmd(m.date);
    var prep = String(m.preparation || '').split(/[;\n]+/).map(function (s) { return s.replace(/^[•\-\s]+/, '').trim(); }).filter(Boolean);
    var n = daysUntil(m.date);
    el.innerHTML = '<div class="db-meet-top"><div class="db-datebox"><small>' + d.toLocaleDateString('en-GB', { weekday: 'short' }) + '</small><b>' + d.getDate() + '</b><small>' + d.toLocaleDateString('en-GB', { month: 'short' }) + '</small></div>' +
      '<div><div class="db-meet-title">' + esc(m.title) + '</div><div class="db-meet-meta">' + esc(m.code || '') + (n === 0 ? ', today' : ', in ' + plural(n, 'day')) + (m.lead ? ', led by ' + esc(m.lead) : '') + '</div></div></div>' +
      '<h3 class="db-sub">To prepare</h3>' +
      (prep.length ? '<ul class="db-list">' + prep.slice(0, 5).map(function (x) { return taskLine(x, 'Prepare for ' + (m.code || 'meeting') + ': ' + x); }).join('') + '</ul>'
        : '<p class="db-note">Nothing listed in the planner for this one yet.</p>');
  }

  /* ---- Quality focus ---- */

  function renderQuality() {
    var el = $('dbQuality');
    var list = window.QualityCalendarQiFocus || [];
    var now = new Date();
    var month = now;
    // Out of term, show the month the school comes back in.
    var next = nextSchoolDay(now);
    if (next && next.getMonth() !== now.getMonth()) month = next;
    var row = list.filter(function (r) { return r.month === MONTH_KEYS[month.getMonth()]; })[0];
    var name = month.toLocaleDateString('en-GB', { month: 'long' });
    $('dbQualityTitle').textContent = 'Quality focus, ' + name;
    var lines = [];
    ((row && row.categories) || []).forEach(function (c) {
      c.items.forEach(function (item) { lines.push(taskLine(item, item + ' (' + name + ')')); });
    });
    var year = schoolYear();
    var visits = data.visits ? data.visits.filter(function (v) { return !v.metadata || v.metadata.status !== 'draft'; }).length : null;
    el.innerHTML = (lines.length ? '<ul class="db-list">' + lines.join('') + '</ul>' : '<p class="db-note">Nothing on the Quality Calendar for ' + name + '.</p>') +
      (visits == null ? '' : '<p class="db-note" style="margin-top:12px">' + (visits ? plural(visits, 'class visit') : 'No class visits') + ' recorded in ' + year + '. <a href="faculty-hub.html?panel=embed-class-visit">Class Visits</a></p>');
  }
  function schoolYear() { return window.PurchaseOrderService.getCurrentAcademicYear(); }

  /* ---- Six weeks ---- */

  function renderWeeks() {
    if (data.events === undefined) return;
    var start = mondayOf(new Date());
    if (new Date().getDay() === 0) start = addDays(start, 7);
    var today = ymd(new Date());
    var html = '';
    for (var w = 0; w < WEEKS_AHEAD; w++) {
      var mon = addDays(start, w * 7);
      var from = ymd(mon);
      var to = ymd(addDays(mon, 6));
      var inWeek = calendarEvents().filter(function (e) { var d = String(e.date || '').slice(0, 10); return d >= from && d <= to; })
        .sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
      var openDays = [0, 1, 2, 3, 4].filter(function (n) { return isSchoolDay(addDays(mon, n)); }).length;
      var rows = inWeek.filter(function (e) { return !isHolidayEvent(e) && String(e.date).slice(0, 10) >= today; }).map(function (e) {
        return '<div class="db-ev k-' + kindOf(e) + '"><small>' + esc(dayLabel(e.date)) + '</small>' + esc(e.title) + '</div>';
      }).join('');
      html += '<div class="db-week' + (openDays ? '' : ' is-holiday') + (w === 0 ? ' is-this' : '') + '"><h3>' + (w === 0 && from <= today ? 'This week' : mon.getDate() + ' ' + mon.toLocaleDateString('en-GB', { month: 'short' })) +
        (openDays === 0 ? ' <span>Holiday</span>' : openDays < 5 ? ' <span>' + plural(openDays, 'school day') + '</span>' : '') + '</h3>' +
        (rows || (openDays ? '<p class="db-note">Nothing planned</p>' : '')) + '</div>';
    }
    $('dbWeeks').innerHTML = '<div class="db-weeks">' + html + '</div>';
  }

  /* ---- Budgets, announcements, scores ---- */

  function renderBudget() {
    var el = $('dbBudget');
    if (data.budgets === undefined) return;
    if (data.budgets === null) { el.innerHTML = '<p class="db-note">Budgets didn’t load.</p>'; return; }
    if (!data.budgets.length) { el.innerHTML = '<p class="db-note">No budgets set for ' + schoolYear() + '.</p>'; return; }
    el.innerHTML = SUBJECTS.map(function (s) {
      var b = data.budgets.filter(function (x) { return x.subject_code === s.code; })[0];
      if (!b) return '';
      var used = b.spent_gbp + b.committed_gbp;
      var left = b.budget_gbp - used;
      var pct = b.budget_gbp > 0 ? Math.round(used / b.budget_gbp * 100) : 0;
      return '<div class="db-bud" style="--c:' + s.color + '">' + ring(pct / 100, pct + '%', 'used', left < 0 ? 'is-over' : '', s.name + ': ' + pct + '% of the budget used') +
        '<div><h3>' + esc(s.name) + '</h3><div class="db-bud-left' + (left < 0 ? ' is-over' : '') + '">' + (left < 0 ? money(-left) + ' over' : money(left) + ' left') + '</div>' +
        '<div class="db-bud-meta">' + money(b.spent_gbp) + ' spent' + (b.committed_gbp ? ', ' + money(b.committed_gbp) + ' committed' : '') + ', of ' + money(b.budget_gbp) + '</div></div></div>';
    }).join('');
  }

  function renderAnnouncements() {
    var el = $('dbAnn');
    var anns = data.announcements;
    if (anns === undefined) return;
    if (anns === null) { el.innerHTML = '<p class="db-note">Announcements didn’t load.</p>'; return; }
    function by(s) { return anns.filter(function (a) { return a.state === s; }); }
    var live = by('live').sort(function (a, b) { return String(b.posted_at).localeCompare(String(a.posted_at)); });
    var scheduled = by('scheduled').sort(function (a, b) { return String(a.publish_at).localeCompare(String(b.publish_at)); });
    function stat(n, label, tab) { return '<a href="' + href('fh_announcements.html?tab=' + tab) + '"><b>' + n + '</b>' + label + '</a>'; }
    var rows = scheduled.slice(0, 2).map(function (a) { return [a.title, 'Goes live ' + whenLabel(a.publish_at)]; })
      .concat(live.slice(0, 3).map(function (a) { return [a.title, 'Live since ' + whenLabel(a.posted_at)]; })).slice(0, 4);
    el.innerHTML = '<div class="db-stats">' + stat(live.length, 'Live', 'live') + stat(scheduled.length, 'Scheduled', 'scheduled') + stat(by('draft').length, 'Drafts', 'draft') + '</div>' +
      (rows.length ? '<ul class="db-list">' + rows.map(function (r) { return '<li class="db-item"><div class="db-item-title">' + esc(r[0]) + '</div><div class="db-item-meta">' + esc(r[1]) + '</div></li>'; }).join('') + '</ul>'
        : '<p class="db-note">No live or scheduled announcements.</p>');
  }

  // One entry per class: how many of its pupils have any score entered online.
  function trackingByClass(rows) {
    var out = [];
    (rows || []).forEach(function (r) {
      if (!r || (r.data_type !== 'drama-v3' && r.data_type !== 'art-v2')) return;
      var subj = r.data_type === 'drama-v3' ? 'Drama' : 'Art';
      var pupils = (r.data && r.data.pupils) || {};
      var scores = (r.data && r.data.scores) || {};
      Object.keys(pupils).forEach(function (yg) {
        Object.keys(pupils[yg] || {}).forEach(function (cls) {
          var list = Array.isArray(pupils[yg][cls]) ? pupils[yg][cls] : [];
          if (!list.length) return;
          var scored = list.filter(function (p) {
            var s = p && p.id && scores[yg] && scores[yg][p.id];
            return s && Object.keys(s).length;
          }).length;
          out.push({ cls: cls, subject: subj, label: cls + ' ' + subj, teacher: r.teacherName && r.teacherName !== 'Unknown' ? r.teacherName : '', scored: scored, total: list.length });
        });
      });
    });
    return out.sort(function (a, b) { return a.scored / a.total - b.scored / b.total || a.label.localeCompare(b.label); });
  }
  function renderTracking() {
    var el = $('dbTrack');
    if (data.tracking === undefined) return;
    if (data.tracking === null) { el.innerHTML = '<p class="db-note">The scores didn’t load.</p>'; return; }
    if (!data.tracking.length) { el.innerHTML = '<p class="db-note">No classes in the online trackers yet.</p>'; return; }
    var done = data.tracking.filter(function (c) { return c.scored >= c.total; }).length;
    el.innerHTML = '<div class="db-track-top"><b>' + done + '<span> of ' + data.tracking.length + '</span></b><p>classes have a score for every pupil. Darker is more complete.</p></div>' +
      ['Drama', 'Art'].map(function (subj) {
        var list = data.tracking.filter(function (c) { return c.subject === subj; }).sort(function (a, b) { return a.cls.localeCompare(b.cls); });
        if (!list.length) return '';
        return '<h3 class="db-sub">' + subj + '</h3><div class="db-heat">' + list.map(function (c) {
          var pct = Math.floor(c.scored / c.total * 100);
          var step = pct === 0 ? 0 : pct < 50 ? 1 : pct < 80 ? 2 : pct < 100 ? 3 : 4;
          return '<span class="h' + step + '" title="' + esc(c.label + (c.teacher ? ', ' + c.teacher : '') + ': ' + c.scored + ' of ' + c.total + ' pupils') + '">' + esc(c.cls) + '<small>' + pct + '%</small></span>';
        }).join('') + '</div>';
      }).join('');
  }

  /* ---- Load ---- */

  function renderAll() {
    renderHead(); renderNow(); renderTiles(); renderBoard(); renderTodo(); renderTasks(); renderMeeting();
    renderQuality(); renderWeeks(); renderBudget(); renderAnnouncements(); renderTracking();
  }

  // On a phone the board scrolls sideways; start at the period that is on now.
  function revealNow() {
    var now = $('dbBoard').querySelector('th.is-now');
    var box = $('dbBoard');
    if (now && box.scrollWidth > box.clientWidth) box.scrollLeft = Math.max(0, now.offsetLeft - 104);
  }

  function load(full) {
    if (loading) return Promise.resolve();
    loading = true;
    $('dbRefresh').classList.add('is-busy');
    var ds = window.DataService;
    var po = window.PurchaseOrderService;
    var cr = window.CalendarRequestService;
    function into(key, fn) { return safe(fn).then(function (v) { data[key] = v === undefined ? null : v; }); }
    var jobs = [
      into('announcements', function () { return ds.getAnnouncementsForManage(); }),
      into('events', function () { return ds.getSharedCalendarEvents(); }),
      into('meetings', function () { return ds.listDepartmentMeetings(); }),
      into('budgets', function () { return po.getDashboardStats(po.getCurrentAcademicYear()); }),
      into('submitted', function () { return po.listSubmittedForAdmin(); }),
      into('approved', function () { return po.listApprovedForAdmin(); }),
      into('planner', function () { return window.DmPlannerService.loadPlanner(); }),
      into('visits', function () { return window.ClassVisitService.getVisits(po.getCurrentAcademicYear()); }),
      readTasks().then(takeTasks).catch(function () { data.tasks = null; }),
      safe(function () { return cr.listPendingForReview(); }).then(function (list) {
        data.requests = list;
        if (!list || !list.length) return null;
        return safe(function () { return cr.getRequesterProfiles(list.map(function (r) { return r.requester_id; })); }).then(function (p) { data.requesters = p || {}; });
      })
    ];
    if (full) jobs.push(into('tracking', function () { return ds.getAllForMonitoring().then(trackingByClass); }));
    return Promise.all(jobs).then(function () {
      var first = !lastLoad;
      lastLoad = Date.now();
      loading = false;
      $('dbRefresh').classList.remove('is-busy');
      var d = new Date();
      $('dbUpdated').textContent = 'Updated ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
      renderAll();
      if (first) {
        revealNow();
        setTimeout(function () { $('dbTiles').classList.add('is-in'); }, 700);
      }
      if (window.fhNavPatchPageLinks) window.fhNavPatchPageLinks($('dashboard'));
      if (window.fhEmbedPatchLinks) window.fhEmbedPatchLinks();
    });
  }

  /* ---- Events ---- */

  // schoolwork-home.js opens School work with showPanel, which only the staff hub has.
  if (typeof window.showPanel !== 'function') {
    window.showPanel = function (id) {
      (window.fhNavIsEmbed && window.fhNavIsEmbed() ? window.top : window).location.href = 'faculty-hub.html?panel=' + encodeURIComponent(id);
    };
  }

  $('dbRefresh').addEventListener('click', function () { load(true); });

  $('dbDays').addEventListener('click', function (e) {
    var b = e.target.closest('[data-day]');
    if (!b) return;
    var iso = b.getAttribute('data-day');
    pickedDay = null;
    pickedPeriod = null;
    if (iso !== ymd(boardDate())) pickedDay = parseYmd(iso);
    renderBoard();
    var again = $('dbDays').querySelector('[data-day="' + iso + '"]');
    if (again) again.focus();
  });
  $('dbBoard').addEventListener('click', function (e) {
    var b = e.target.closest('[data-period]');
    if (!b) return;
    pickedPeriod = Number(b.getAttribute('data-period'));
    var left = $('dbBoard').scrollLeft;
    renderBoard();
    $('dbBoard').scrollLeft = left;
    $('dbBoard').querySelector('[data-period="' + pickedPeriod + '"]').focus({ preventScroll: true });
  });

  $('dashboard').addEventListener('click', function (e) {
    var add = e.target.closest('[data-add-task]');
    var done = e.target.closest('[data-done]');
    if (add) {
      add.disabled = true;
      changeTasks(function () { return window.TeacherTasksService.addTask('todo', { title: add.getAttribute('data-add-task') }); }, 'Added to your tasks.')
        .then(function (ok) { if (!ok) add.disabled = false; });
    } else if (done) {
      done.disabled = true;
      changeTasks(function () {
        // Set it done rather than toggling: it may already be ticked on another device.
        return window.TeacherTasksService.updateTask(done.getAttribute('data-done'), { status: 'completed' });
      }, 'Done.').then(function (ok) { if (!ok) done.disabled = false; });
    }
  });
  $('dbTaskForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var input = $('dbTaskInput');
    var title = input.value.trim();
    if (!title || input.readOnly) return;
    input.readOnly = true;
    changeTasks(function () { return window.TeacherTasksService.addTask('todo', { title: title }); }).then(function (ok) {
      input.readOnly = false;
      if (ok) input.value = '';
      input.focus();
    });
  });

  $('dbTodo').addEventListener('click', function (e) {
    var approve = e.target.closest('[data-approve]');
    var btn = approve || e.target.closest('[data-decline]');
    if (!btn) return;
    var action;
    if (approve) {
      action = window.CalendarRequestService.approveRequest(btn.getAttribute('data-approve'));
    } else {
      var reason = window.prompt('Reason for declining (optional, shown to the teacher):', '');
      if (reason === null) return;
      action = window.CalendarRequestService.rejectRequest(btn.getAttribute('data-decline'), reason);
    }
    var buttons = btn.closest('li').querySelectorAll('button');
    buttons.forEach(function (b) { b.disabled = true; });
    action.then(function () {
      toast(approve ? 'Approved. It’s on the shared calendar.' : 'Request declined.');
      return load(false);
    }).catch(function (err) {
      buttons.forEach(function (b) { b.disabled = false; });
      toast((err && err.message) || 'That didn’t work. Try again.');
    });
  });

  function keepFresh() {
    if (document.visibilityState === 'hidden') return;
    renderHead();
    renderNow();
    // Repainting the board would drop keyboard focus from its buttons.
    if (!$('dbBoard').contains(document.activeElement) && !$('dbDays').contains(document.activeElement)) {
      var left = $('dbBoard').scrollLeft;
      renderBoard();
      $('dbBoard').scrollLeft = left;
    }
    if (lastLoad && Date.now() - lastLoad > RELOAD_MS) load(false);
  }

  function loadName() {
    return safe(function () {
      return window.supabase.auth.getSession().then(function (res) {
        var user = res && res.data && res.data.session && res.data.session.user;
        if (!user) return;
        return window.PurchaseOrderService.getMyProfile().catch(function () { return null; }).then(function (p) {
          var name = String((p && p.display_name) || '').trim().split(/\s+/)[0] || String(user.email || '').split('@')[0].split(/[._-]/)[0];
          data.firstName = name ? name.charAt(0).toUpperCase() + name.slice(1) : '';
          renderHead();
        });
      });
    });
  }

  var started = false;
  function start() {
    if (started) return;
    started = true;
    loadName();
    load(true);
    if (window.SchoolWorkHome) window.SchoolWorkHome.render();
    setInterval(keepFresh, 30000);
    document.addEventListener('visibilitychange', keepFresh);
  }
  renderHead();
  renderNow();
  renderTiles();
  renderBoard();
  renderQuality();
  if (window.__authReady) start();
  else window.addEventListener('auth-guard-ready', start);
})();
