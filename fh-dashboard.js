/**
 * Leadership dashboard: the admin's home page (faculty_head_hub.html).
 * Every panel reads a service the hub already has. A source that fails says so in
 * its own panel and never blanks the page.
 *
 * It is meant to be left open: the clock and board repaint every 30 seconds, and
 * the data reloads every 10 minutes while the page is on screen.
 *
 * fh-dashboard-core.js does the working out. fh-dashboard-tools.js holds everything that
 * opens over the page (search, cover, briefing, planning, focus) and talks to this file
 * through window.FHDash.
 */
(function () {
  'use strict';

  var RELOAD_MS = 10 * 60000;
  var MINUTES_LOOKBACK_DAYS = 45;
  var COMING_UP = 12;
  var STORE_KEY = 'fhDashboardV1';
  var SUBJECTS = [
    { code: 'drama', name: 'Drama' },
    { code: 'art_design', name: 'Art & Design' },
    { code: 'photography', name: 'Photography' }
  ];
  var DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
  var MONTH_KEYS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'June', '', 'Aug', 'Sept', 'Oct', 'Nov', 'Dec'];

  // null = that source failed, undefined = still loading.
  var data = {};
  var C = window.FHDashboardCore;
  var openTask = null;
  var showHidden = false;
  var tasksKnown = null;
  var pickedDay = null;
  var pickedPeriod = null;
  var calMonth = null;
  var calDay = null;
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
  /* Redraws a panel without losing the keyboard, or words half typed in it. */
  function paint(el, html) {
    var on = el.contains(document.activeElement) ? document.activeElement : null;
    var key = on && on.getAttribute('data-fk');
    var typed = {};
    el.querySelectorAll('input[data-fk],textarea[data-fk]').forEach(function (f) {
      if (f.type !== 'checkbox' && f.value !== f.defaultValue) typed[f.getAttribute('data-fk')] = f.value;
    });
    var at = on && on.type === 'text' ? on.selectionStart : null;
    var scroll = el.scrollTop;
    el.innerHTML = html;
    el.scrollTop = scroll;
    Object.keys(typed).forEach(function (k) {
      var f = el.querySelector('[data-fk="' + CSS.escape(k) + '"]');
      if (f) f.value = typed[k];
    });
    var back = key && el.querySelector('[data-fk="' + CSS.escape(key) + '"]');
    if (back) {
      back.focus({ preventScroll: true });
      if (at != null && back.type === 'text') back.setSelectionRange(at, at);
    }
  }
  var toastTimer = null;
  var toastBox = $('dbToast');
  // undo is optional: a function that puts things back.
  function toast(msg, undo) {
    var t = toastBox;
    // A modal dialog makes the rest of the page inert, so the message has to sit inside it.
    (document.querySelector('dialog[open]') || document.body).appendChild(t);
    t.textContent = msg;
    if (undo) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = 'Undo';
      b.addEventListener('click', function () { t.classList.remove('show'); undo(); });
      t.appendChild(b);
    }
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, undo ? 7000 : 3600);
  }
  var TICK = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7"/></svg>';

  /* ---- School days ---- */

  function terms() { return (window.SchoolWorkHome && window.SchoolWorkHome.TERMS) || []; }
  // Everyone's dates plus the user's own. Own entries carry mine: keep them out of anything staff see.
  function calendarEvents() {
    var shared = data.events && data.events.length ? data.events : (window.ACADEMIC_CALENDAR_DEFAULT_EVENTS || []);
    return shared.concat(data.mine || []);
  }
  function isHolidayEvent(e) {
    if (e.mine) return false; // a private day off doesn't shut the school
    return String(e.category || '').toLowerCase() === 'holiday' || /^holiday\b/i.test(e.title || '');
  }
  function closedReason(d) {
    var iso = ymd(d);
    var hit = calendarEvents().filter(function (e) {
      return String(e.date || '').slice(0, 10) === iso && !e.mine && (isHolidayEvent(e) || e.category === 'inset');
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
      where = closedReason(now) || 'Out of term';
    }
    $('dbDate').textContent = longDate(now) + (where ? '. ' + where + '.' : '.');
  }

  // The school year as one tick per week: gone, this week, still to come, holiday.
  function yearCell() {
    var now = new Date();
    var today = ymd(now);
    var list = terms();
    if (!list.length) return '';
    var thisWeek = ymd(mondayOf(now));
    var html = '';
    for (var d = mondayOf(parseYmd(list[0].start)); ymd(d) <= list[list.length - 1].end; d = addDays(d, 7)) {
      var from = ymd(d);
      var to = ymd(addDays(d, 4));
      var open = list.some(function (t) { return to >= t.start && from <= t.end; });
      html += '<i class="' + (from === thisWeek ? 'is-now' : from < thisWeek ? 'is-gone' : '') + (open ? '' : ' is-off') + '"></i>';
    }
    var term = list.filter(function (t) { return today <= t.end; })[0];
    var big = !term ? num('Done') : num(daysUntil(today >= term.start ? term.end : term.start), 'days');
    var label = !term ? 'School year finished' : esc(term.name) + (today >= term.start ? ', days left' : ' starts');
    return '<div class="db-kpi db-year">' + big + '<div><div class="db-kpi-label">' + label + '</div><div class="db-ticks" aria-hidden="true" title="Each mark is a week of the school year">' + html + '</div></div></div>';
  }

  /* ---- Right now ---- */

  // A bar made of small marks. parts is a list of [count, class].
  function ticks(parts, label) {
    return '<div class="db-ticks" role="img" aria-label="' + esc(label) + '">' + parts.map(function (p) {
      return new Array(Math.max(0, p[0]) + 1).join('<i class="' + p[1] + '"></i>');
    }).join('') + '</div>';
  }

  /* Cover is worked out for one day in fh-dashboard-tools.js. This is what it changes on screen. */
  function coverOn(iso) {
    var c = window.FHDash && window.FHDash.cover;
    return c && c.iso === iso ? c : null;
  }
  function coverCode(cover, name, p) {
    if (!cover) return '';
    var hit = Object.keys(cover.picks).filter(function (k) { return cover.picks[k] === name && Number(k.split('|').pop()) === p; })[0];
    return hit ? cover.codes[hit] || '' : '';
  }

  /* A planned item is a task, or School work with "sw:" in front of its id. */
  function planItem(id) {
    var row;
    if (id.indexOf('sw:') === 0) {
      row = schoolWork().filter(function (t) { return 'sw:' + t.id === id; })[0];
      return row ? { id: id, title: row.title, done: !!row.completed } : null;
    }
    row = (data.allTasks || []).filter(function (t) { return t.id === id; })[0];
    return row ? { id: id, title: row.title, done: row.status === 'completed' } : null;
  }
  function schoolWork() { return window.SchoolWorkHome && window.SchoolWorkHome.list ? window.SchoolWorkHome.list() : []; }
  function planFor(iso) { return (data.store && data.store.plan && data.store.plan[iso]) || {}; }

  /* My day, or the next school day once today's last bell has gone. */
  function myDay(onDate) {
    var FT = window.FacultyTimetableData;
    var me = FT && FT.getStaffByName(FT.FACULTY_HEAD_NAME);
    if (!me) return null;
    var now = new Date();
    var date = onDate || boardDate(true);
    var iso = ymd(date);
    var day = FT.dayNameFromDate(date);
    var times = FT.periodTimesForDay(day) || {};
    var live = iso === ymd(now);
    var mins = now.getHours() * 60 + now.getMinutes();
    var cover = coverOn(iso);
    var plan = planFor(iso);
    var out = { me: me, date: date, iso: iso, day: day, live: live, mins: mins, nowP: 0, nextP: 0, periods: [], free: [] };
    for (var p = 1; p <= FT.periodsForDay(day); p++) {
      var covering = coverCode(cover, me.name, p);
      var code = codeAt(me, day, p) || covering;
      var kind = FT.slotKind(code);
      var slot = {
        p: p, code: code, covering: !!covering, start: times[p].start, end: times[p].end, from: minutesOf(times[p].start), to: minutesOf(times[p].end),
        subj: kind === 'free' ? 'free' : kind === 'meeting' ? 'other' : FT.inferSubject(code, me.department),
        items: (plan[p] || []).map(planItem).filter(Boolean)
      };
      slot.past = iso < ymd(now) || (live && mins >= slot.to);
      if (live && mins >= slot.from && mins < slot.to) out.nowP = p;
      if (live && !out.nextP && mins < slot.from) out.nextP = p;
      out.periods.push(slot);
      if (!code) out.free.push(slot);
    }
    return out;
  }

  function renderNow() {
    var d = myDay();
    if (!d) { $('dbNow').hidden = true; return; }
    var desk = window.FHDash && window.FHDash.desk;
    var FT = window.FacultyTimetableData;
    var now = new Date();
    var at = function (p) { return d.periods[p - 1]; };
    function doing(slot) {
      if (!slot.code) return slot.items.length ? slot.items.filter(function (i) { return !i.done; }).map(function (i) { return i.title; })[0] || 'free' : 'free';
      return (slot.covering ? 'covering ' : FT.slotKind(slot.code) === 'meeting' ? '' : 'teaching ') + slot.code;
    }
    var big, unit, title, line, after = '';
    if (d.nowP) {
      var cur = at(d.nowP);
      var todo = cur.items.filter(function (i) { return !i.done; })[0];
      big = cur.to - d.mins;
      unit = big === 1 ? 'minute left' : 'minutes left';
      title = cur.code ? doing(cur).replace(/^./, function (c) { return c.toUpperCase(); }) : todo ? todo.title : 'You’re free';
      line = 'Period ' + d.nowP + ', until ' + cur.end;
      after = d.nextP ? 'Next: ' + doing(at(d.nextP)) : 'Last period of the day';
    } else if (d.nextP) {
      var next = at(d.nextP);
      var wait = next.from - d.mins;
      var gap = d.nextP > 1 ? next.from - at(d.nextP - 1).to : 0;
      big = wait > 99 ? Math.floor(wait / 60) : wait;
      unit = wait > 99 ? 'hours to go' : wait === 1 ? 'minute to go' : 'minutes to go';
      title = d.nextP === 1 ? 'Before school' : gap >= 30 ? 'Lunch' : 'Break';
      line = 'Period ' + d.nextP + ' starts at ' + next.start;
      after = 'Next: ' + doing(next);
    } else {
      big = daysUntil(d.iso);
      unit = big === 1 ? 'day until school' : 'days until school';
      title = closedReason(now) || (now.getDay() === 0 || now.getDay() === 6 ? 'Weekend' : 'Finished for today');
      line = 'Showing ' + longDate(d.date);
    }
    if (desk && d.live) {
      var nextBusy = d.periods.find(function (s) {
        return s.from > d.mins && (s.code || s.items.some(function (it) { return !it.done; }));
      });
      if (nextBusy) {
        after = 'Next at ' + nextBusy.start + ' · ' + (nextBusy.code || doing(nextBusy));
      } else if (d.nextP) after = 'Free until ' + d.periods[d.periods.length - 1].end;
      if (d.nowP) line = 'Until ' + at(d.nowP).end;
    }

    var first = d.periods[0].from;
    var span = d.periods[d.periods.length - 1].to - first;
    var pct = function (m) { return ((m - first) / span * 100).toFixed(3) + '%'; };
    var blocks = d.periods.map(function (s) {
      var cls = 'db-slot s-' + s.subj + (s.p === d.nowP ? ' is-now' : '') + (s.past ? ' is-past' : '');
      var pos = 'left:' + pct(s.from) + ';width:' + ((s.to - s.from) / span * 100).toFixed(3) + '%';
      var top = '<span class="db-slot-top"><b>P' + s.p + '</b> ' + esc(s.start) + '</span>';
      if (s.code) {
        if (desk && s.code === 'PT meeting') return '<li style="' + pos + '"' + (s.p === d.nowP ? ' aria-current="true"' : '') + '>' +
          '<a href="' + desk.ptLink(d.iso) + '" class="' + cls + '" data-fk="pt-' + s.p + '" title="Open my private PT meeting notes">' +
          top + '<strong>PT meeting</strong></a></li>';
        var lesson = desk && FT.slotKind(s.code) === 'teaching';
        return '<li style="' + pos + '"' + (s.p === d.nowP ? ' aria-current="true"' : '') + '>' +
          (lesson ? '<button type="button" data-class="' + esc(s.code) + '" data-fk="class-' + s.p + '" class="' + cls + '">' : '<div class="' + cls + '">') +
          top + '<strong>' + esc(s.code) + '</strong>' + (s.covering ? '<span>Cover</span>' : '') + (lesson ? '</button>' : '</div>') + '</li>';
      }
      var details = s.items.map(function (item) { return item.title; }).join(', ');
      var shownItems = s.items.slice(0, 2);
      if (desk && s.items.length > 1) {
        var first = s.items.find(function (item) { return !item.done; }) || s.items[0];
        shownItems = [first];
        top += '<b class="ds-extra">+' + (s.items.length - 1) + '</b>';
      }
      return '<li style="' + pos + '"' + (s.p === d.nowP ? ' aria-current="true"' : '') + '><button type="button" class="' + cls + '"' + (desk && s.past ? ' disabled' : '') + (desk && details ? ' title="' + esc(details) + '"' : '') + ' data-plan="' + s.p + '" data-fk="plan-' + s.p + '" aria-label="' +
        esc('Period ' + s.p + ', free' + (s.items.length ? ', planned: ' + s.items.map(function (i) { return i.title + (i.done ? ' (done)' : ''); }).join(', ') : '') + '. Plan this period') + '">' + top +
        (s.items.length ? shownItems.map(function (i) { return '<span class="db-slot-item' + (i.done ? ' is-done' : '') + '">' + esc(i.title) + '</span>'; }).join('') + (!desk && s.items.length > 2 ? '<span>+' + (s.items.length - 2) + ' more</span>' : '')
          : '<strong>Free</strong>' + (desk && s.past ? '' : '<span class="db-slot-add">Plan it</span>')) + '</button></li>';
    }).join('');
    var left = d.free.filter(function (s) { return !s.past; });
    var mins = left.reduce(function (n, s) { return n + s.to - Math.max(s.from, d.live ? d.mins : 0); }, 0);
    var open = left.filter(function (s) { return !s.items.length; }).length;
    var planned = d.free.reduce(function (n, s) { return n.concat(s.items); }, []);
    var done = planned.filter(function (i) { return i.done; }).length;
    var summary = (left.length ? plural(left.length, 'free period') + (d.live ? ' left' : '') + ', ' + mins + ' minutes' : d.live ? 'No free periods left today' : 'No free periods') +
      (planned.length ? '. ' + done + ' of ' + planned.length + ' planned ' + (planned.length === 1 ? 'job' : 'jobs') + ' done' : '') + '.';
    if (desk && planned.length) {
      var spare = left.reduce(function (n, s) { return n + (s.items.length ? 0 : s.to - Math.max(s.from, d.live ? d.mins : 0)); }, 0);
      summary = (spare ? plural(spare, 'minute') + ' unplanned' : 'No unplanned time left') +
        ' · ' + done + ' of ' + planned.length + ' planned ' + (planned.length === 1 ? 'job' : 'jobs') + ' done';
    }
    var showHead = d.live && d.mins >= first && d.mins <= first + span;
    var oldStrip = $('dbNow').querySelector('.db-track ol');
    var keepOffset = desk && oldStrip && oldStrip.dataset.period === String(d.nowP) ? oldStrip.scrollLeft : null;
    paint($('dbNow'), '<div class="db-now"><div class="db-big">' + big + '<small>' + unit + '</small></div>' +
      '<div class="db-now-text"><h2>' + esc(title) + '</h2><p>' + esc(line) + '</p>' + (after ? '<p>' + esc(after) + '</p>' : '') + '</div></div>' +
      '<div class="db-hours"><div class="db-line-head"><h2>' + (d.live ? 'My day' : 'My ' + esc(d.day)) + '</h2><p>' + esc(summary) + '</p>' +
      '<span class="db-line-btns">' + (open && data.store && data.tasks ? '<button type="button" class="db-btn db-btn-sm" data-suggest data-fk="suggest">Suggest a plan</button>' : '') +
      (window.FHDash ? window.FHDash.dayButton(d) : '') + '</span></div>' +
      '<div class="db-track"><div class="db-ruler" aria-hidden="true" style="--n:' + span / 5 + '"></div><ol>' + blocks + '</ol>' +
      (showHead ? '<div class="db-playhead" aria-hidden="true" style="left:' + pct(d.mins) + '"><span>' + pad(now.getHours()) + ':' + pad(now.getMinutes()) + '</span></div>' : '') + '</div></div>');
    if (desk) desk.drawDay(d, keepOffset);
    if (window.FHDash) window.FHDash.tick(d);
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
    if (c === 'meeting' || /\b(DM|PLI|MOD)\s?\d/i.test(e.title || '')) return 'meeting';
    return 'other';
  }
  function num(n, unit) { return '<div class="db-num">' + n + (unit ? '<small>' + unit + '</small>' : '') + '</div>'; }
  function countdown(iso) {
    var n = daysUntil(iso);
    return n === 0 ? num('Today') : num(n, n === 1 ? 'day' : 'days');
  }
  function tile(link, number, label, text, alert) {
    return '<a class="db-kpi" href="' + link + '">' + number +
      '<div><div class="db-kpi-label">' + label + '</div><div class="db-kpi-text' + (alert ? ' is-alert' : '') + '">' + esc(text) + '</div></div></a>';
  }
  function word(s) { return num(s); }
  function renderTiles() {
    var html = yearCell();
    var due = upcoming(function (e) { return kindOf(e) === 'reporting'; })[0];
    html += due
      ? tile(href('fh_calendar.html'), countdown(due.date), 'Next deadline, ' + esc(shortDate(parseYmd(due.date))), due.title)
      : tile(href('fh_calendar.html'), word('None'), 'Next deadline', 'Nothing on the calendar');

    var m = nextMeeting();
    html += m
      ? tile(href('fh_dm_planner.html'), countdown(m.date), esc(m.code || 'Meeting') + ', ' + esc(shortDate(parseYmd(m.date))), m.title)
      : tile(href('fh_dm_planner.html'), word(data.planner === undefined ? '…' : data.planner === null ? '?' : 'None'), 'Next faculty meeting', data.planner === null ? 'The PLI Planner did not load' : 'Nothing planned');

    if (data.tasks) {
      var today = ymd(new Date());
      var open = data.tasks;
      var late = open.filter(function (t) { return t.dueDate && t.dueDate < today; }).length;
      var now = open.filter(function (t) { return t.dueDate === today; }).length;
      html += tile('#dbTasksTitle', num(open.length, 'open'), 'My tasks',
        late || now ? [late ? late + ' overdue' : '', now ? now + ' due today' : ''].filter(Boolean).join(', ') : 'Nothing overdue', late > 0);
    } else {
      html += tile('#dbTasksTitle', word(data.tasks === null ? '?' : '…'), 'My tasks', data.tasks === null ? 'Tasks did not load' : 'Loading');
    }

    if (data.budgets && data.budgets.length) {
      var left = data.budgets.reduce(function (s, b) { return s + b.budget_gbp - b.spent_gbp - b.committed_gbp; }, 0);
      var over = data.budgets.filter(isOver);
      html += tile(href('fh_procurement.html'), word((left < 0 ? '-' : '') + '£' + Math.abs(Math.round(left)).toLocaleString('en-GB')), 'Budget left, all subjects',
        over.length ? over.map(subjectName).join(' and ') + ' over budget' : 'Every subject within budget', over.length > 0);
    } else {
      html += tile(href('fh_procurement.html'), word(data.budgets === undefined ? '…' : data.budgets === null ? '?' : 'None'), 'Budget left', data.budgets === null ? 'Budgets did not load' : 'No budgets set');
    }
    $('dbTiles').innerHTML = html;
    if (window.FHDash && window.FHDash.desk) window.FHDash.desk.tileIcons();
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
      head += '<th scope="col"' + (p === nowP ? ' class="is-now"' : '') + '><button type="button" data-period="' + p + '" data-fk="p-' + p + '" aria-pressed="' + (p === shown) + '" title="Who is free in period ' + p + '">' +
        '<b>P' + p + '</b><span>' + esc(times[p] ? times[p].start : '') + '</span></button></th>';
    }
    var cov = coverOn(ymd(date));
    var body = rows.map(function (r) {
      var cover = teachers.indexOf(r) === -1;
      var cells = '';
      var away = !!cov && (cover ? cov.extra : cov.absent.indexOf(r.name) !== -1);
      for (var q = 1; q <= max; q++) {
        var given = cover ? '' : coverCode(cov, r.name, q);
        var code = codeAt(r, day, q) || given;
        var kind = FT.slotKind(code);
        var subj = kind === 'free' ? 'free' : kind === 'meeting' ? 'other' : FT.inferSubject(code, r.department);
        var past = live && times[q] && mins >= minutesOf(times[q].end);
        var text = esc(code) || (cover || away ? '' : 'Free');
        if (window.FHDash && window.FHDash.desk && kind === 'teaching') {
          text = '<button type="button" data-class="' + esc(code) + '" data-fk="cell-' + esc(r.short) + '-' + q + '" aria-label="' + esc(code + ', period ' + q + ', see class timetable') + '">' + text + '</button>';
        }
        cells += '<td class="s-' + subj + (q === nowP ? ' is-now' : q === shown ? ' is-picked' : '') + (past ? ' is-past' : '') + (given ? ' is-given' : '') + '" title="' +
          esc((r.name || 'Cover') + ', period ' + q + ': ' + (given ? 'covering ' : '') + (code || (cover ? 'no cover' : away ? 'absent' : 'free')) + (code && r.room ? ', ' + r.room : '')) + '">' + text + '</td>';
      }
      return '<tr class="' + (cover ? 'is-cover' : r.name === FT.FACULTY_HEAD_NAME ? 'is-me' : '') + (away && !cover ? ' is-away' : '') + '"><th scope="row">' +
        (cover ? esc(r.short) : '<button type="button" data-person="' + esc(r.name) + '" data-fk="who-' + esc(r.name) + '" title="See ' + esc(r.short) + '’s week">' + esc(r.short) + '</button>') +
        '<small>' + esc(away && !cover ? 'Absent' : r.room || '') + '</small></th>' + cells + '</tr>';
    }).join('');
    paint($('dbBoard'), '<table class="db-tt"><colgroup><col class="c-name"><col span="' + max + '"></colgroup><thead><tr><td></td>' + head + '</tr></thead><tbody>' + body + '</tbody></table>');

    var free = teachers.filter(function (s) { return !codeAt(s, day, shown) && !coverCode(cov, s.name, shown) && !(cov && cov.absent.indexOf(s.name) !== -1); });
    $('dbBoardFoot').innerHTML = '<b>Free in period ' + shown + '</b>' +
      (free.length ? free.map(function (s) { return '<span class="db-free">' + esc(s.short) + '</span>'; }).join('') : '<span>Nobody</span>') +
      '<span class="db-legend" aria-hidden="true"><span class="s-drama">Drama</span><span class="s-art">Art</span><span class="s-photography">Photography</span><span class="s-other">Other</span></span>';
    if (window.FHDash && window.FHDash.desk) window.FHDash.desk.boardReady();
  }

  /* ---- Needs your attention ---- */

  function subjectName(row) {
    var hit = SUBJECTS.filter(function (s) { return s.code === row.subject_code; })[0];
    return hit ? hit.name : row.subject_code;
  }
  function isOver(b) { return b.budget_gbp > 0 && b.spent_gbp + b.committed_gbp > b.budget_gbp; }
  function linkBtn(url, label) { return '<a class="db-btn db-btn-sm" href="' + url + '">' + label + '</a>'; }

  function renderTodo() {
    var items = [];
    var failed = [];
    var hidden = (data.store && data.store.later) || {};
    var todayIso = ymd(new Date());
    function add(level, title, detail, actions) {
      // The title carries the count, so an item that grows comes back.
      items.push({ level: level, title: title, detail: detail, actions: actions, hidden: hidden[title] > todayIso });
    }
    function check(key, label) { if (data[key] === null) failed.push(label); return data[key] || []; }

    // These show as notifications above the board; only a failure is reported here.
    check('requests', 'calendar requests');
    check('postits', 'post-its');
    check('chats', 'chat');
    check('mine', 'your own calendar entries');

    var submitted = check('submitted', 'purchase requests');
    if (submitted.length) add('urgent', plural(submitted.length, 'purchase request') + ' to approve',
      submitted.slice(0, 3).map(function (r) { return subjectName(r) + (data.totals && data.totals[r.id] != null ? ' ' + money(data.totals[r.id]) : ''); }).join(', ') + (submitted.length > 3 ? ' and ' + (submitted.length - 3) + ' more' : '') +
      '. Oldest sent ' + whenLabel(submitted[0].submitted_at || submitted[0].created_at), linkBtn(href('fh_procurement.html'), 'Review'));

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
      add('warn', 'Minutes not finished: ' + (m.title || 'PLI'), 'Meeting on ' + shortDate(parseYmd(m.meeting_date)), linkBtn(href('fh_department_meetings.html'), 'Open minutes'));
    });

    var approved = data.approved || [];
    if (approved.length) add('warn', plural(approved.length, 'approved order') + ' waiting on the office', 'Mark as processed once the order has gone through.', linkBtn(href('fh_procurement.html'), 'Open orders'));

    var anns = check('announcements', 'announcements');
    var drafts = anns.filter(function (a) { return a.state === 'draft'; });
    if (drafts.length) add('info', plural(drafts.length, 'announcement draft') + ' not posted yet', drafts.slice(0, 2).map(function (a) { return a.title; }).join(', ') + (drafts.length > 2 ? ' and ' + (drafts.length - 2) + ' more' : ''), linkBtn(href('fh_announcements.html?tab=draft'), 'Review drafts'));
    if (data.announcements && !anns.some(function (a) { return a.state === 'live'; })) add('info', 'Nothing is live on the staff home page', 'Staff see an empty announcements card.', linkBtn(href('fh_announcements.html?new=1'), 'Post one'));

    var rank = { urgent: 0, warn: 1, info: 2 };
    items.sort(function (a, b) { return rank[a.level] - rank[b.level]; });
    var put = items.filter(function (it) { return it.hidden; });
    var every = items;
    if (!showHidden) items = items.filter(function (it) { return !it.hidden; });
    $('dbTodoCount').hidden = !items.length;
    $('dbTodoCount').textContent = items.length;
    $('dbTodoCount').setAttribute('aria-label', plural(items.length, 'item'));
    var html = items.length
      ? '<ul class="db-list db-todo">' + items.map(function (it) {
        return '<li class="is-' + it.level + '"><div class="db-todo-title">' + esc(it.title) + '</div><div class="db-todo-detail">' + esc(it.detail) +
          (it.hidden || !data.store ? '' : ' <button type="button" class="db-text-btn" data-later="' + esc(it.title) + '" aria-label="Hide until tomorrow: ' + esc(it.title) + '" title="Hide until tomorrow">Later</button>') + '</div>' +
          '<div class="db-todo-actions">' + it.actions + '</div></li>';
      }).join('') + '</ul>'
      : failed.length ? '' : '<div class="db-clear' + (every.length ? ' is-some' : '') + '"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 13l4 4L19 7"/></svg>' + (every.length ? 'Nothing else today' : 'You’re all caught up') + '</div>';
    if (put.length) html += '<p class="db-note">' + plural(put.length, 'item') + ' hidden until tomorrow. <button type="button" class="db-text-btn" data-show-hidden data-fk="hidden">' + (showHidden ? 'Hide again' : 'Show') + '</button></p>';
    if (failed.length) html += '<p class="db-note">Couldn’t check ' + esc(failed.join(', ')) + '. Use Refresh to try again.</p>';
    paint($('dbTodo'), html);
  }

  /* ---- My tasks ----
     The service saves the whole list at once, so every change reads the account copy
     first. A failed read stops the change; it must never save over the list. */

  function readTasks() {
    var S = window.TeacherTasksService;
    if (!S || !window.supabase || !window.supabase.auth) return Promise.reject(new Error('Tasks did not load.'));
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
  function changeTasks(fn, done, undo) {
    return readTasks().then(fn).then(function () {
      takeTasks();
      renderTasks(); renderTiles(); renderMeeting(); renderQuality(); renderNow();
      if (done) toast(done, undo);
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
    var today = ymd(new Date());
    paint(el, C.groupTasks(data.tasks, today).map(function (g) {
      return '<h3 class="db-sub' + (g.key === 'late' ? ' is-late' : '') + '">' + g.label + ' <span>' + g.tasks.length + '</span></h3><ul class="db-list">' + g.tasks.map(function (t) {
        var n = t.dueDate ? daysUntil(t.dueDate) : null;
        var due = n == null || n === 0 ? '' : n < 0 ? plural(-n, 'day') + ' late' : dayLabel(t.dueDate);
        var isOpen = openTask === t.id;
        return '<li class="db-task' + (isOpen ? ' is-open' : '') + '" draggable="' + !isOpen + '" data-drag="' + esc(t.id) + '"><button type="button" class="db-tick" data-done="' + esc(t.id) + '" aria-label="Mark done: ' + esc(t.title) + '">' + TICK + '</button>' +
          '<button type="button" class="db-task-title" data-open-task="' + esc(t.id) + '" data-fk="task-' + esc(t.id) + '" aria-expanded="' + isOpen + '">' + (t.priority === 'high' ? '<i class="db-high" title="Important"></i><span class="db-sr">Important: </span>' : '') + esc(t.title) + '</button>' +
          (due ? '<span class="db-due' + (n < 0 ? ' is-late' : '') + '">' + esc(due) + '</span>' : '') + (isOpen ? taskEditor(t, today) : '') + '</li>';
      }).join('') + '</ul>';
    }).join(''));
  }
  function taskEditor(t, today) {
    var now = parseYmd(today);
    var quick = [['Today', today], ['Tomorrow', ymd(addDays(now, 1))], ['Next week', ymd(addDays(mondayOf(now), 7))], ['No date', '']];
    return '<form class="db-edit" data-edit="' + esc(t.id) + '"><input type="text" name="title" maxlength="200" value="' + esc(t.title) + '" data-fk="edit-title" aria-label="Task">' +
      '<div class="db-chips">' + quick.map(function (q) {
        return '<button type="button" class="db-link-btn" data-set-due="' + q[1] + '" data-fk="due-' + q[0] + '" aria-pressed="' + ((t.dueDate || '') === q[1]) + '">' + q[0] + '</button>';
      }).join('') + '<input type="date" name="due" value="' + esc(t.dueDate || '') + '" data-fk="edit-due" aria-label="Due date"></div>' +
      '<div class="db-chips"><button type="button" class="db-link-btn" data-set-high data-fk="edit-high" aria-pressed="' + (t.priority === 'high') + '">Important</button>' +
      '<button type="button" class="db-link-btn" data-focus-on="' + esc(t.id) + '">Focus on this</button>' +
      '<button type="submit" class="db-btn db-btn-sm db-btn-primary">Save</button></div></form>';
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
      return String(m.date || '') >= today && m.status !== 'held' && m.status !== 'actions-closed';
    }).sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); })[0] || null;
  }
  function renderMeeting() {
    var el = $('dbMeet');
    if (data.planner === undefined) return;
    if (data.planner === null) { el.innerHTML = '<p class="db-note">The PLI Planner didn’t load.</p>'; return; }
    var m = nextMeeting();
    if (!m) { el.innerHTML = '<p class="db-note">No more meetings in the PLI Planner this session.</p>'; return; }
    var d = parseYmd(m.date);
    var prep = String(m.preparation || '').split(/[;\n]+/).map(function (s) { return s.replace(/^[•\-\s]+/, '').trim(); }).filter(Boolean);
    var n = daysUntil(m.date);
    el.innerHTML = '<div class="db-meet-top"><div class="db-datebox"><small>' + d.toLocaleDateString('en-GB', { weekday: 'short' }) + '</small><b>' + d.getDate() + '</b><small>' + d.toLocaleDateString('en-GB', { month: 'short' }) + '</small></div>' +
      '<div><div class="db-meet-title">' + esc(m.title) + '</div><div class="db-meet-meta">' + esc(m.code || '') + (n === 0 ? ', today' : ', in ' + plural(n, 'day')) + (m.lead ? ', led by ' + esc(m.lead) : '') + '</div></div>' +
      '<button type="button" class="db-btn db-btn-sm' + (n === 0 ? ' db-btn-lime' : ' db-btn-well') + '" data-run-meeting data-fk="run">' + (n === 0 ? 'Run it' : 'Agenda') + '</button></div>' +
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
    var html = lines.length ? '<ul class="db-list">' + lines.join('') + '</ul>' : '<p class="db-note">Nothing on the Quality Calendar for ' + name + '.</p>';
    var FT = window.FacultyTimetableData;
    if (data.visits && FT) {
      var team = C.visitCoverage(FT.allStaff().filter(function (x) { return x.name !== FT.FACULTY_HEAD_NAME; }), data.visits);
      var seen = team.filter(function (x) { return x.count; }).length;
      html += '<div class="db-visits"><h3 class="db-sub">Class visits, ' + seen + ' of ' + team.length + ' teachers this session <a href="faculty-hub.html?panel=embed-class-visit">Record one</a></h3><ul class="db-list" title="Matched by the surname on each visit form">' +
        team.sort(function (a, b) { return a.last.localeCompare(b.last) || a.short.localeCompare(b.short); }).map(function (x) {
          return '<li' + (x.count ? '' : ' class="is-none"') + '><b>' + esc(x.short) + '</b>' + (x.count ? esc(parseYmd(x.last).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })) : 'Not yet') + '</li>';
        }).join('') + '</ul></div>';
    } else if (data.visits === null) html += '<p class="db-note" style="margin-top:8px">Class visits didn’t load.</p>';
    paint(el, html);
  }
  function schoolYear() { return window.PurchaseOrderService.getCurrentAcademicYear(); }

  /* ---- Calendar: a month to look around, and what is coming up ---- */

  function eventsOn(iso) {
    return calendarEvents().filter(function (e) { return String(e.date || '').slice(0, 10) === iso; });
  }
  var shownRows = [];
  function agendaRow(e) {
    var iso = String(e.date).slice(0, 10);
    var n = daysUntil(iso);
    var at = e.mine || e.id ? shownRows.push(e) - 1 : -1;
    return '<li class="k-' + kindOf(e) + (e.mine ? ' is-mine' : '') + '"><span class="db-ag-date">' + esc(shortDate(parseYmd(iso))) + '</span><span class="db-ag-title">' +
      (at < 0 ? esc(e.title) : '<button type="button" data-event="' + at + '" data-fk="ev' + at + '" title="Change this entry">' + esc(e.title) + '</button>') + (e.mine ? ' <small>Only you</small>' : '') +
      (e.visit && VisitLink.href(e) ? ' <a href="' + esc(VisitLink.href(e)) + '">Observation form</a>' : '') + '</span>' +
      '<span class="db-ag-in">' + (n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n > 1 ? n + ' days' : '') + '</span></li>';
  }
  function renderCalendar() {
    if (data.events === undefined) return;
    var now = new Date();
    var today = ymd(now);
    var month = calMonth || new Date(now.getFullYear(), now.getMonth(), 1);
    var isThis = month.getFullYear() === now.getFullYear() && month.getMonth() === now.getMonth();
    var last = new Date(month.getFullYear(), month.getMonth() + 1, 0);
    var cells = '';
    for (var d = mondayOf(month); d <= last || d.getDay() !== 1; d = addDays(d, 1)) {
      var iso = ymd(d);
      if (d.getMonth() !== month.getMonth()) { cells += '<span class="db-day is-out">' + d.getDate() + '</span>'; continue; }
      var all = eventsOn(iso);
      var list = all.filter(function (e) { return !isHolidayEvent(e); });
      var off = d.getDay() === 0 || d.getDay() === 6 || all.length > list.length;
      cells += '<button type="button" class="db-day' + (iso === today ? ' is-today' : '') + (off ? ' is-off' : '') + '" data-cal-day="' + iso + '" aria-pressed="' + (calDay === iso) + '"' + (iso === today ? ' aria-current="date"' : '') +
        ' aria-label="' + esc(longDate(d) + ', ' + (list.length ? plural(list.length, 'event') : 'nothing planned')) + '">' + d.getDate() +
        '<span class="db-dots">' + list.slice(0, 3).map(function (e) { return '<i class="k-' + kindOf(e) + (e.mine ? ' is-mine' : '') + '"></i>'; }).join('') + '</span></button>';
    }
    var title, rows;
    if (calDay) {
      title = longDate(parseYmd(calDay));
      rows = eventsOn(calDay);
    } else if (isThis) {
      title = 'Coming up';
      rows = upcoming(function () { return true; }).slice(0, COMING_UP);
    } else {
      title = month.toLocaleDateString('en-GB', { month: 'long' });
      rows = calendarEvents().filter(function (e) { return String(e.date || '').slice(0, 7) === ymd(month).slice(0, 7) && !isHolidayEvent(e); })
        .sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
    }
    var arrow = function (step, label, path) {
      return '<button type="button" class="db-btn db-btn-icon" data-cal-step="' + step + '" aria-label="' + label + '"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + path + '"/></svg></button>';
    };
    shownRows = [];
    $('dbCal').innerHTML = '<div class="db-month"><div class="db-month-head">' + arrow(-1, 'Previous month', 'M15 18l-6-6 6-6') +
      '<b aria-live="polite">' + month.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) + '</b>' + arrow(1, 'Next month', 'M9 6l6 6-6 6') + '</div>' +
      '<div class="db-month-grid">' + ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(function (n) { return '<small>' + n + '</small>'; }).join('') + cells + '</div></div>' +
      '<div class="db-agenda"><div class="db-agenda-head"><h3>' + esc(title) + '</h3>' + (calDay || !isThis ? '<button type="button" class="db-link" data-cal-reset>Back to coming up</button>' : '') + '<button type="button" class="db-link-btn" data-cal-add>Add</button></div>' +
      (rows.length ? '<ul class="db-list db-scroll">' + rows.map(agendaRow).join('') + '</ul>' : '<p class="db-note">Nothing planned.</p>') + '</div>';
  }

  /* ---- Budgets and announcements ---- */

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
      // 40 marks: the whole budget, or everything ordered when that is more than the budget.
      var whole = Math.max(b.budget_gbp, used) || 1;
      var over = left < 0 ? Math.max(1, Math.round(-left / whole * 40)) : 0;
      var spent = Math.min(40 - over, Math.round(b.spent_gbp / whole * 40));
      var held = Math.min(40 - over - spent, Math.round(b.committed_gbp / whole * 40));
      // Rounding can leave a gap before the overspend: close it with whichever kind there is.
      if (over && b.committed_gbp) held = 40 - over - spent;
      else if (over) spent = 40 - over;
      return '<div class="db-bud"><div class="db-bud-top"><h3>' + esc(s.name) + '</h3><b class="' + (left < 0 ? 'is-over' : '') + '">' + (left < 0 ? money(-left) + ' over' : money(left) + ' left') + '</b></div>' +
        ticks([[spent, 'is-gone'], [held, 'is-held'], [over, 'is-over'], [40 - spent - held - over, '']], s.name + ': ' + pct + '% of the budget used') +
        '<div class="db-bud-meta"><span>' + money(b.spent_gbp) + ' spent' + (b.committed_gbp ? ', ' + money(b.committed_gbp) + ' committed' : '') + '</span><span>of ' + money(b.budget_gbp) + '</span></div></div>';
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
    var FF = window.FacultyFocus;
    var focus = data.focus ? data.focus.focus : '';
    paint(el, (FF ? '<form class="db-add" id="dbFocusForm"><input type="text" name="focus" maxlength="180" value="' + esc(focus) + '" data-fk="focus" autocomplete="off" placeholder="Set the faculty focus" aria-label="Faculty focus for the week of ' + esc(shortDate(parseYmd(focusWeek()))) + '">' +
      '<button type="submit" class="db-btn db-btn-sm db-btn-primary">Save</button></form><p class="db-note db-focus-note">Faculty focus from ' + esc(parseYmd(focusWeek()).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })) + ', seen by all staff.</p>' : '') +
      '<div class="db-stats">' + stat(live.length, 'Live', 'live') + stat(scheduled.length, 'Scheduled', 'scheduled') + stat(by('draft').length, 'Drafts', 'draft') + '</div>' +
      (rows.length ? '<ul class="db-list">' + rows.map(function (r) { return '<li class="db-item"><div class="db-item-title">' + esc(r[0]) + '</div><div class="db-item-meta">' + esc(r[1]) + '</div></li>'; }).join('') + '</ul>'
        : '<p class="db-note">No live or scheduled announcements.</p>'));
  }
  // This week, or in a holiday the week school comes back.
  function focusWeek() { return window.FacultyFocus.mondayISO(nextSchoolDay(new Date()) || new Date()); }

  /* ---- The day plan and hidden items, saved to the account ----
     Each change reads the saved copy first and only writes if nobody else has since,
     so a second device can never wipe it. */
  function changeStore(fn, retried) {
    var ds = window.DataService;
    var today = ymd(new Date());
    return ds.getWithVersion(STORE_KEY).then(function (row) {
      var next = { version: 1, plan: {}, later: {} };
      var had = row.data || {};
      next.repeats = (had.repeats || []).slice();
      next.started = had.started || '';
      next.wrapped = had.wrapped || '';
      Object.keys(had.plan || {}).forEach(function (d) { if (d >= ymd(addDays(new Date(), -7))) next.plan[d] = had.plan[d]; });
      Object.keys(had.later || {}).forEach(function (k) { if (had.later[k] > today) next.later[k] = had.later[k]; });
      fn(next);
      return ds.setIfUnchanged(STORE_KEY, next, row.updatedAt).then(function () { data.store = next; });
    }).then(function () {
      renderNow(); renderTodo();
      return true;
    }).catch(function (err) {
      if (err && err.code === 'conflict' && !retried) return changeStore(fn, true);
      toast(err && err.planMessage || 'That didn’t save. Try again.');
      return false;
    });
  }
  function setPlan(iso, period, ids) {
    return changeStore(function (st) {
      var day = st.plan[iso] = st.plan[iso] || {};
      if (ids.length) day[period] = ids;
      else delete day[period];
    });
  }

  /* ---- Load ---- */

  function renderAll() {
    renderHead(); renderNow(); renderTiles(); renderBoard(); renderTodo(); renderTasks(); renderMeeting();
    renderQuality(); renderCalendar(); renderBudget(); renderAnnouncements();
    if (window.SchoolWorkHome) window.SchoolWorkHome.redraw();
  }

  // On a phone the board scrolls sideways; start at the period that is on now.
  function revealNow() {
    if (window.FHDash && window.FHDash.desk) return window.FHDash.desk.positionMobile();
    var now = $('dbBoard').querySelector('th.is-now');
    var box = $('dbBoard');
    if (now && box.scrollWidth > box.clientWidth) box.scrollLeft = Math.max(0, now.offsetLeft - 104);
  }

  // The user's own entries, less any that are on everyone's calendar as well.
  function loadMine() {
    return window.DataService.getWithVersion('academicCalendarEvents').then(function (row) {
      return (Array.isArray(row.data) ? row.data : []).filter(function (e) { return e && e.title && e.date; })
        .map(function (e) { return { title: e.title, date: String(e.date).slice(0, 10), category: e.category || 'general', description: e.description || '', source: 'personal', mine: true, visit: e.visit }; });
    });
  }
  function loadCalendar() {
    return Promise.all([safe(function () { return window.DataService.getSharedCalendarEvents(); }), safe(loadMine)]).then(function (r) {
      if (r[0]) data.events = r[0];
      if (r[1]) data.mine = r[1];
      renderAll();
      window.FHDash.redraw();
    });
  }

  function load() {
    if (loading) return Promise.resolve();
    loading = true;
    $('dbRefresh').classList.add('is-busy');
    var ds = window.DataService;
    var po = window.PurchaseOrderService;
    function into(key, fn) { return safe(fn).then(function (v) { data[key] = v === undefined ? null : v; }); }
    // Show the calendar as soon as both sources arrive, independent of
    // procurement, tracker and notes reads. Keep the final coordinated redraw.
    var calendarReady = Promise.all([
      into('events', function () { return ds.getSharedCalendarEvents(); }),
      into('mine', loadMine)
    ]).then(function () { if (!lastLoad) renderCalendar(); });
    var jobs = [
      into('announcements', function () { return ds.getAnnouncementsForManage(); }),
      calendarReady,
      into('meetings', function () { return ds.listDepartmentMeetings(); }),
      into('budgets', function () { return po.getDashboardStats(po.getCurrentAcademicYear()); }),
      into('submitted', function () { return po.listSubmittedForAdmin(); }).then(function () {
        if (!data.submitted || !data.submitted.length) return null;
        return safe(function () { return po.sumLineTotalsByRequestIds(data.submitted.map(function (r) { return r.id; })); }).then(function (t) { data.totals = t; });
      }),
      into('store', function () { return ds.getWithVersion(STORE_KEY).then(function (r) { return r.data || { version: 1, plan: {}, later: {} }; }); }),
      into('focus', function () { return window.FacultyFocus.get(focusWeek()); }),
      into('approved', function () { return po.listApprovedForAdmin(); }),
      into('planner', function () { return window.DmPlannerService.loadPlanner(); }),
      into('visits', function () { return window.ClassVisitService.getVisits(po.getCurrentAcademicYear(), true); }),
      readTasks().then(takeTasks).catch(function () { data.tasks = null; }),
      window.FHDash.loadNotes()
    ];
    return Promise.all(jobs).then(function () {
      var first = !lastLoad;
      lastLoad = Date.now();
      loading = false;
      $('dbRefresh').classList.remove('is-busy');
      var d = new Date();
      $('dbUpdated').textContent = 'Updated ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
      renderAll();
      window.FHDash.loaded(first);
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

  $('dbRefresh').addEventListener('click', function () { load(); });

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
    var who = e.target.closest('[data-person]');
    if (who) { window.FHDash.openPerson(who.getAttribute('data-person')); return; }
    var b = e.target.closest('button[data-period]');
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
      finishTask(done.getAttribute('data-done')).then(function (ok) { if (!ok) done.disabled = false; });
    }
  });
  // Set it done rather than toggling: it may already be ticked on another device.
  function finishTask(id) {
    var was = (data.allTasks || []).filter(function (t) { return t.id === id; })[0];
    return changeTasks(function () { return window.TeacherTasksService.updateTask(id, { status: 'completed' }); }, 'Done.', function () {
      changeTasks(function () { return window.TeacherTasksService.updateTask(id, { status: was && was.status !== 'completed' ? was.status : 'todo' }); }, 'Put back.');
    });
  }
  function updateTask(id, patch, msg) {
    return changeTasks(function () { return window.TeacherTasksService.updateTask(id, patch); }, msg);
  }
  function addTask(text) {
    var got = C.parseCapture(text, new Date());
    if (got.repeat) return window.FHDash.addRepeat(got);
    return changeTasks(function () {
      return window.TeacherTasksService.addTask('todo', { title: got.title, dueDate: got.date || null, priority: got.high ? 'high' : 'normal' });
    }, 'Task added' + (got.date ? ', due ' + dayLabel(got.date).replace(/^T/, 't') : '') + '.');
  }

  $('dbTasks').addEventListener('click', function (e) {
    var open = e.target.closest('[data-open-task]');
    var due = e.target.closest('[data-set-due]');
    var high = e.target.closest('[data-set-high]');
    var focus = e.target.closest('[data-focus-on]');
    if (open) {
      var id = open.getAttribute('data-open-task');
      openTask = openTask === id ? null : id;
      renderTasks();
      var form = $('dbTasks').querySelector('.db-edit');
      if (form) form.closest('li').scrollIntoView({ block: 'nearest' });
    } else if (due) updateTask(openTask, { dueDate: due.getAttribute('data-set-due') || null }, 'Date changed.');
    else if (high) updateTask(openTask, { priority: high.getAttribute('aria-pressed') === 'true' ? 'normal' : 'high' });
    else if (focus) window.FHDash.focusOn(focus.getAttribute('data-focus-on'));
  });
  $('dbTasks').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target;
    var title = f.elements.title.value.trim();
    if (!title) { f.elements.title.focus(); return; }
    updateTask(f.getAttribute('data-edit'), { title: title, dueDate: f.elements.due.value || null }, 'Saved.').then(function (ok) {
      if (!ok) return;
      openTask = null;
      renderTasks();
    });
  });

  /* Drag a task onto a free period. The same thing works from the period's own button. */
  $('dbTasks').addEventListener('dragstart', function (e) {
    var row = e.target.closest && e.target.closest('[data-drag]');
    if (!row) return;
    e.dataTransfer.setData('text/x-task', row.getAttribute('data-drag'));
    e.dataTransfer.effectAllowed = 'copy';
    $('dbNow').classList.add('is-dropping');
  });
  $('dbTasks').addEventListener('dragend', function () { $('dbNow').classList.remove('is-dropping'); });
  $('dbNow').addEventListener('dragover', function (e) { if (e.target.closest('[data-plan]') && data.store) e.preventDefault(); });
  $('dbNow').addEventListener('drop', function (e) {
    var slot = e.target.closest('[data-plan]');
    var id = e.dataTransfer.getData('text/x-task');
    if (!slot || !id || slot.disabled) return;
    e.preventDefault();
    var p = slot.getAttribute('data-plan');
    var iso = myDay().iso;
    changeStore(function (st) {
      var day = st.plan[iso] = st.plan[iso] || {};
      // A job sits in one period at a time.
      Object.keys(day).forEach(function (k) { day[k] = day[k].filter(function (x) { return x !== id; }); if (!day[k].length) delete day[k]; });
      day[p] = (day[p] || []).concat(id);
    });
  });
  $('dbNow').addEventListener('click', function (e) {
    var slot = e.target.closest('[data-plan]');
    var ritual = e.target.closest('[data-ritual]');
    if (ritual) window.FHDash.openRitual(ritual.getAttribute('data-ritual'));
    else if (slot) window.FHDash.openPlan(Number(slot.getAttribute('data-plan')));
    else if (e.target.closest('[data-suggest]')) {
      if (window.FHDash.desk) window.FHDash.desk.suggestToday();
      else suggestDay();
    }
  });
  function suggestDay() {
    var idle = Promise.resolve(false);
    var d = myDay();
    if (!d || !data.tasks || !data.store) { toast('Your tasks haven’t loaded yet.'); return idle; }
    var free = d.free.filter(function (s) { return !s.past; }).map(function (s) { return s.p; });
    var old = planFor(d.iso);
    // Ids that no longer lead anywhere should not hold a period.
    var clean = {};
    Object.keys(old).forEach(function (p) { var ids = old[p].filter(planItem); if (ids.length) clean[p] = ids; });
    var next = C.suggestPlan(free, clean, data.tasks, ymd(new Date()));
    if (JSON.stringify(next) === JSON.stringify(clean)) { toast(free.length ? 'No more open tasks to plan in.' : 'No free periods left to plan.'); return idle; }
    return changeStore(function (st) { st.plan[d.iso] = next; }).then(function (ok) {
      if (ok) toast('Planned, most pressing first.', function () { changeStore(function (st) { st.plan[d.iso] = old; }); });
    });
  }
  $('dbAnn').addEventListener('submit', function (e) {
    e.preventDefault();
    var btn = e.target.querySelector('button');
    var text = e.target.elements.focus.value.trim();
    btn.disabled = true;
    window.FacultyFocus.set(focusWeek(), text).then(function (row) {
      data.focus = row;
      e.target.elements.focus.defaultValue = text;
      renderAnnouncements();
      toast(row ? 'Faculty focus saved. Teachers can see it now.' : 'Faculty focus cleared.');
    }).catch(function (err) { btn.disabled = false; toast(err.message || 'That didn’t save. Try again.'); });
  });
  $('dbTaskForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var input = $('dbTaskInput');
    var title = input.value.trim();
    if (!title || input.readOnly) return;
    input.readOnly = true;
    addTask(title).then(function (ok) {
      input.readOnly = false;
      if (ok) input.value = '';
      input.focus();
    });
  });

  $('dbCal').addEventListener('click', function (e) {
    var day = e.target.closest('[data-cal-day]');
    var step = e.target.closest('[data-cal-step]');
    var back;
    var own = e.target.closest('[data-event]');
    if (own) { window.FHDash.openEvent(shownRows[own.getAttribute('data-event')]); return; }
    if (e.target.closest('[data-cal-add]')) { window.FHDash.openEvent(null, calDay); return; }
    if (day) {
      var iso = day.getAttribute('data-cal-day');
      calDay = calDay === iso ? null : iso;
      back = '[data-cal-day="' + iso + '"]';
    } else if (step) {
      var now = new Date();
      var m = calMonth || new Date(now.getFullYear(), now.getMonth(), 1);
      calMonth = new Date(m.getFullYear(), m.getMonth() + Number(step.getAttribute('data-cal-step')), 1);
      calDay = null;
      back = '[data-cal-step="' + step.getAttribute('data-cal-step') + '"]';
    } else if (e.target.closest('[data-cal-reset]')) {
      calMonth = null;
      calDay = null;
      back = '[data-cal-step="1"]';
    } else return;
    renderCalendar();
    $('dbCal').querySelector(back).focus({ preventScroll: true });
  });

  $('dbTodo').addEventListener('click', function (e) {
    var later = e.target.closest('[data-later]');
    if (later) {
      var key = later.getAttribute('data-later');
      later.disabled = true;
      changeStore(function (st) { st.later[key] = ymd(addDays(new Date(), 1)); }).then(function (ok) {
        if (!ok) { later.disabled = false; return; }
        toast('Hidden until tomorrow.', function () { changeStore(function (st) { delete st.later[key]; }); });
      });
      return;
    }
    if (e.target.closest('[data-show-hidden]')) { showHidden = !showHidden; renderTodo(); return; }
  });

  function keepFresh() {
    if (document.visibilityState === 'hidden') return;
    renderHead();
    renderNow();
    if (!$('dbDays').contains(document.activeElement)) {
      var left = $('dbBoard').scrollLeft;
      var previous = $('dbBoard').dataset.visiblePeriod;
      renderBoard();
      if (previous === $('dbBoard').dataset.visiblePeriod) $('dbBoard').scrollLeft = left;
    }
    if (lastLoad && Date.now() - lastLoad > RELOAD_MS) load();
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
    load();
    if (window.SchoolWorkHome) window.SchoolWorkHome.render();
    setInterval(keepFresh, 30000);
    document.addEventListener('visibilitychange', keepFresh);
  }
  // School work shows each day's calendar dates, like the full School work page.
  if (window.SchoolWorkHome) {
    window.SchoolWorkHome.datesOn = function (iso) {
      return eventsOn(iso).map(function (e) { return { title: e.title, kind: kindOf(e), mine: e.mine, event: e }; });
    };
    $('homeSchoolWeek').addEventListener('click', function (e) {
      var b = e.target.closest('[data-sw-date]');
      if (!b) return;
      var iso = b.getAttribute('data-sw-date');
      var ev = eventsOn(iso)[b.getAttribute('data-sw-date-i')];
      if (ev && (ev.mine || ev.id)) window.FHDash.openEvent(ev);
      else window.FHDash.showDate(iso);
    });
  }
  window.addEventListener('schoolwork-change', function () { renderNow(); });

  window.FHDash = {
    useDesk: new URLSearchParams(location.search).get('view') !== 'classic',
    data: data, cover: null, days: DAY_NAMES,
    esc: esc, paint: paint, toast: toast, plural: plural, ymd: ymd, parseYmd: parseYmd, addDays: addDays, mondayOf: mondayOf, minutesOf: minutesOf,
    longDate: longDate, shortDate: shortDate, dayLabel: dayLabel, safe: safe,
    boardDate: boardDate, nextSchoolDay: nextSchoolDay, isSchoolDay: isSchoolDay, myDay: myDay, codeAt: codeAt, upcoming: upcoming, nextMeeting: nextMeeting,
    planItem: planItem, planFor: planFor, setPlan: setPlan, schoolWork: schoolWork, suggestDay: suggestDay,
    isHolidayEvent: isHolidayEvent, closedReason: closedReason, calendarEvents: calendarEvents, kindOf: kindOf, coverOn: coverOn, coverCode: coverCode,
    loadCalendar: loadCalendar, renderTodo: renderTodo,
    changeStore: changeStore, changeTasks: changeTasks, updateTask: updateTask,
    addTask: addTask, finishTask: finishTask, load: load, renderNow: renderNow, renderBoard: renderBoard,
    showTask: function (id) {
      openTask = id;
      renderTasks();
      var row = $('dbTasks').querySelector('[data-open-task="' + CSS.escape(id) + '"]');
      if (row) { row.scrollIntoView({ block: 'center' }); row.focus({ preventScroll: true }); }
    },
    showDate: function (iso) {
      calMonth = new Date(parseYmd(iso).getFullYear(), parseYmd(iso).getMonth(), 1);
      calDay = iso;
      renderCalendar();
      $('dbCalTitle').scrollIntoView({ block: 'center' });
    },
    showBoard: function (date, period) {
      pickedDay = ymd(date) === ymd(boardDate(true)) ? null : date;
      pickedPeriod = period || null;
      renderBoard();
      $('dbBoardTitle').scrollIntoView({ block: 'center' });
    },
    // Replaced by the tools once they load.
    tick: function () {},
    loaded: function () {},
    redraw: function () {},
    openEvent: function () {},
    loadNotes: function () { return Promise.resolve(); },
    dayButton: function () { return ''; }
  };

  renderHead();
  renderNow();
  renderTiles();
  renderBoard();
  renderQuality();
  if (window.__authReady) start();
  else window.addEventListener('auth-guard-ready', start);
})();
