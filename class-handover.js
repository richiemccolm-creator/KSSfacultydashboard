/**
 * Class handover — a timeline like the Drama timetabled spreadsheet.
 * Rows: each class, teacher and timetabled slot. Shared Drama classes come from
 * class-handover-data.js; every other class comes from faculty-timetable-data.js.
 * Columns: weeks through the end of the session. Tap a lesson to write a note.
 * Notes are stored through window.ClassHandover. Names shown are timetable names only.
 */
(function () {
  'use strict';

  var DATA = window.CLASS_HANDOVER_DATA || { classes: [] };
  var API = window.ClassHandover;
  var END = '2027-06-25';
  var DAY_INDEX = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4 };
  var DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var SHOW_KEY = 'ch-show';
  var MODE_KEY = 'ch-mode';
  var FT = window.FacultyTimetableData;
  // Same teacher colours as the Faculty Timetable (faculty-timetable-data.js), by surname.
  var COLOURS = {
    mccolm: { ac: '#e8420a', bg: '#fdeade', dk: '#7a1a00' },
    macdonald: { ac: '#1565c0', bg: '#ddeaf8', dk: '#0a2d6b' },
    maclean: { ac: '#2e7d32', bg: '#dceede', dk: '#0a3b0c' },
    airdrie: { ac: '#6a1b9a', bg: '#ebd9f8', dk: '#3b0070' }
  };
  if (FT) FT.artStaff().forEach(function (s) { COLOURS[s.short.toLowerCase()] = { ac: s.ac, bg: s.bg, dk: s.dk }; });
  var FALLBACK = { ac: '#3a527c', bg: '#e2e8f0', dk: '#152340' };
  function colourOf(name) {
    var sn = String(name || '').replace(/^\w+\.\s*/, '').toLowerCase();
    return COLOURS[sn] || FALLBACK;
  }
  function colourVars(name) {
    var c = colourOf(name);
    return '--t-ac:' + c.ac + ';--t-bg:' + c.bg + ';--t-dk:' + c.dk;
  }
  var ALL = '';

  var state = { notes: {}, ready: false, offline: false, show: ALL, mode: 'shared', me: '', editing: null, saving: false };
  var el = {};

  /* ---------- Dates ---------- */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parse(s) { var p = String(s).split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDays(d, n) { var x = new Date(d.getTime()); x.setDate(x.getDate() + n); return x; }
  function today() { return iso(new Date()); }
  function mondayOf(s) { var d = parse(s); return addDays(d, -((d.getDay() + 6) % 7)); }
  function short(s) { var d = parse(s); return d.getDate() + ' ' + MONTHS[d.getMonth()]; }
  function long(s) { var d = parse(s); return DAY_NAMES[d.getDay()] + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()]; }

  var holidays = {};
  var returns = {};
  (window.ACADEMIC_CALENDAR_DEFAULT_EVENTS || []).forEach(function (e) {
    if (e && e.title === 'Pupils Return') {
      var week = iso(mondayOf(e.date));
      if (!returns[week]) returns[week] = e.date;
    }
    if (e && (e.category === 'holiday' || e.category === 'inset') && e.date) {
      var m = /holiday\s*[–-]\s*(.+)/i.exec(e.title || '');
      holidays[e.date] = m ? m[1].trim() : (e.title || 'Holiday');
    }
  });

  function weeks() {
    var out = [];
    var t = today();
    // The whole session from the first timetabled week, so earlier weeks stay readable.
    var start = '2026-08-10'; // Include the partial opening week.
    for (var w = mondayOf(start); iso(w) <= END; w = addDays(w, 7)) {
      var days = [0, 1, 2, 3, 4].map(function (i) { return iso(addDays(w, i)); });
      var holCount = days.filter(function (d) { return holidays[d]; }).length;
      out.push({
        start: iso(w),
        isNow: t >= days[0] && t < iso(addDays(w, 7)),
        allHoliday: holCount === 5,
        holidayName: holCount === 5 ? holidays[days[0]] || holidays[days[4]] : ''
      });
    }
    return out;
  }

  /* ---------- Timetable ---------- */
  function slotLabel(slot) {
    var p = slot.periods || [];
    return p.length > 1 ? p[0] + '–' + p[p.length - 1].replace(/^P/, '') : (p[0] || '');
  }

  /**
   * Every class in the faculty: the shared ones as they are, plus the rest of the timetable.
   * Handover periods run one later than faculty-timetable-data.js on Thursday and Friday;
   * the same labels are used here because saved notes are stored by period label.
   */
  var allClasses = null;
  function everyClass() {
    if (allClasses) return allClasses;
    var byId = {};
    var names = {};
    DATA.classes.forEach(function (c) {
      byId['drama|' + c.code] = { code: c.code, dept: 'drama', teachers: c.teachers };
      c.teachers.forEach(function (t) { names[t.name.toLowerCase()] = t.name; });
    });
    var shared = Object.assign({}, byId);
    (FT ? FT.allStaff() : []).forEach(function (staff) {
      Object.keys(staff.tt).forEach(function (dayCap) {
        var late = dayCap === 'Thursday' || dayCap === 'Friday' ? 1 : 0;
        Object.keys(staff.tt[dayCap]).map(Number).sort(function (a, b) { return a - b; }).forEach(function (p) {
          var code = staff.tt[dayCap][p];
          var id = staff.department + '|' + code;
          if (FT.isSpecialClass(code) || shared[id]) return;
          var cls = byId[id] = byId[id] || { code: code, dept: staff.department, teachers: [] };
          var name = names[staff.name.toLowerCase()] || staff.name;
          var t = cls.teachers.filter(function (x) { return x.name === name; })[0];
          if (!t) { t = { name: name, slots: [] }; cls.teachers.push(t); }
          var day = dayCap.slice(0, 3);
          var last = t.slots[t.slots.length - 1];
          if (last && last.day === day && last.periods[last.periods.length - 1] === 'P' + (p + late - 1)) last.periods.push('P' + (p + late));
          else t.slots.push({ day: day, periods: ['P' + (p + late)], plan: {} });
        });
      });
    });
    allClasses = Object.keys(byId).map(function (k) { return byId[k]; }).sort(function (a, b) {
      if (a.dept !== b.dept) return a.dept === 'drama' ? -1 : 1;
      return a.code < b.code ? -1 : 1;
    });
    return allClasses;
  }

  function classes() { return state.mode === 'all' ? everyClass() : DATA.classes; }

  function shareLabel(cls) {
    if (cls.teachers.length > 1) return 'Shared by ' + cls.teachers.length;
    var cover = cls.teachers[0].slots.some(function (s) {
      return Object.keys(s.plan).some(function (d) { return s.plan[d].cover; });
    });
    return cover ? 'With cover' : (cls.dept === 'art' ? 'Art' : 'Drama');
  }

  function rows() {
    var out = [];
    classes().forEach(function (cls, ci) {
      if (state.show && !cls.teachers.some(function (t) { return t.name === state.show; })) return;
      var first = true;
      cls.teachers.forEach(function (t) {
        t.slots.forEach(function (slot) {
          out.push({ cls: cls, classIndex: ci, teacher: t.name, slot: slot, label: slot.day + ' ' + slotLabel(slot), first: first });
          first = false;
        });
      });
    });
    return out;
  }

  function teacherNames() {
    var seen = {};
    classes().forEach(function (c) { c.teachers.forEach(function (t) { seen[t.name] = true; }); });
    return Object.keys(seen).sort(function (a, b) {
      return a.replace(/^\w+\.\s*/, '').localeCompare(b.replace(/^\w+\.\s*/, ''));
    });
  }

  /* ---------- Notes ---------- */
  function key(code, teacher, date, slot) { return [code, teacher, date, slot].join('|'); }

  /** What a cell says: a saved note wins, otherwise the text already in the spreadsheet. */
  function cellText(row, date) {
    var k = key(row.cls.code, row.teacher, date, slotLabel(row.slot));
    if (state.notes[k]) return state.notes[k].body;
    var plan = (row.slot.plan || {})[date];
    return plan && plan.text ? plan.text : '';
  }

  /* ---------- Helpers ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function sel(k) { return '[data-key="' + k.replace(/["\\]/g, '\\$&') + '"]'; }
  function recall(k) { try { return localStorage.getItem(k) || ''; } catch { return ''; } }
  function store(k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* private mode */ } }

  var toastTimer = 0;
  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.classList.remove('is-on'); }, 2400);
  }
  function banner(msg) { el.banner.hidden = !msg; el.banner.textContent = msg || ''; }

  /* ---------- Render ---------- */
  function render() {
    var wk = weeks();
    var rs = rows();
    var t = today();
    if (!rs.length) {
      el.grid.innerHTML = '<tbody><tr><td class="ch-empty-state">No classes for this teacher.</td></tr></tbody>';
      return;
    }

    var head = '<thead><tr><th class="ch-classcell ch-corner" scope="col">Class</th><th class="ch-rowhead ch-corner ch-corner--teacher" scope="col">Teacher</th>' + wk.map(function (w) {
      if (w.allHoliday) return '<th scope="col" class="is-hol is-holweek" title="' + esc(w.holidayName) + '">' + esc(short(w.start)) + '</th>';
      return '<th scope="col"' + (w.isNow ? ' class="is-now"' : '') + '>W/C ' + esc(short(w.start)) +
        '<span class="ch-wk-sub">' + (returns[w.start] ? 'Back ' + long(returns[w.start]) : w.isNow ? 'This week' : '&nbsp;') + '</span></th>';
    }).join('') + '</tr></thead>';

    var groupSize = {};
    rs.forEach(function (r) { groupSize[r.classIndex] = (groupSize[r.classIndex] || 0) + 1; });
    var body = '<tbody>' + rs.map(function (r, i) {
      var cls = (r.first ? 'is-first ' : '') + (r.classIndex % 2 ? 'is-class-alt' : '');
      var cells = wk.map(function (w) {
        if (w.allHoliday) return '<td class="is-holweek"><span class="ch-hol" role="img" aria-label="' + esc(w.holidayName) + '"></span></td>';
        var date = iso(addDays(parse(w.start), DAY_INDEX[r.slot.day] || 0));
        if (date > END) return '<td></td>';
        if (holidays[date]) return '<td><span class="ch-hol">' + esc(short(date)) + '<br>' + esc(holidays[date]) + '</span></td>';
        var text = cellText(r, date);
        var plan = (r.slot.plan || {})[date] || {};
        var k = key(r.cls.code, r.teacher, date, slotLabel(r.slot));
        var classes = 'ch-cell' + (text ? ' has-note' : '') + (date === t ? ' is-today' : '') + (date < t ? ' is-past' : '');
        return '<td><button type="button" class="' + classes + '" data-key="' + esc(k) + '" ' +
          'aria-label="' + esc(r.cls.code + ', ' + r.teacher + ', ' + long(date) + ' ' + slotLabel(r.slot) + (text ? ': ' + text : ', no note')) + '">' +
          '<span class="ch-cell-date">' + esc(long(date)) +
            (date === t ? ' <span class="ch-chip ch-chip--today">Today</span>' : '') +
            (plan.cover ? ' <span class="ch-chip ch-chip--cover">Cover</span>' : '') +
          '</span>' +
          (text ? '<span class="ch-cell-text">' + esc(text) + '</span>' : '<span class="ch-cell-empty" aria-hidden="true">+</span>') +
        '</button></td>';
      }).join('');
      var gap = r.first && i > 0 ? '<tr class="ch-gap" aria-hidden="true"><td colspan="' + (wk.length + 2) + '"></td></tr>' : '';
      var classCell = '';
      if (r.first) {
        var people = r.cls.teachers.map(function (tc) {
          return '<span class="ch-dot" style="' + colourVars(tc.name) + '" title="' + esc(tc.name) + '"></span>';
        }).join('');
        classCell = '<th scope="rowgroup" rowspan="' + groupSize[r.classIndex] + '" class="ch-classcell">' +
          '<span class="ch-class-code">' + esc(r.cls.code) + '</span>' +
          '<span class="ch-class-share"><span class="ch-class-dots" aria-hidden="true">' + people + '</span>' +
          shareLabel(r.cls) + '</span>' +
        '</th>';
      }
      var last = i === rs.length - 1 || rs[i + 1].first;
      return gap + '<tr class="' + cls + (last ? ' is-last' : '') + '" style="' + colourVars(r.teacher) + '">' + classCell + '<th scope="row" class="ch-rowhead">' +
        '<span class="ch-rowhead-teacher"><span class="ch-dot" aria-hidden="true"></span>' + esc(r.teacher) + '</span>' +
        '<span class="ch-rowhead-slot">' + esc(r.label) + '</span>' +
      '</th>' + cells + '</tr>';
    }).join('') + '</tbody>';

    el.grid.innerHTML = head + body;
  }

  function renderMode() {
    el.mode.innerHTML = [['shared', 'Shared classes'], ['all', 'All classes']].map(function (m) {
      return '<button type="button" class="ch-pill" data-mode="' + m[0] + '" aria-pressed="' + (state.mode === m[0]) + '">' + m[1] + '</button>';
    }).join('');
    el.sub.textContent = state.mode === 'all'
      ? 'Every class. Tap a lesson to note what you are doing.'
      : 'Tap a lesson to leave a note for the other teacher.';
  }

  function setMode(mode) {
    state.mode = mode;
    store(MODE_KEY, mode);
    // All classes opens on your own; a teacher with no shared classes falls back to All.
    if (mode === 'all' && !state.show && teacherNames().indexOf(state.me) !== -1) state.show = state.me;
    if (state.show && teacherNames().indexOf(state.show) === -1) state.show = ALL;
    renderMode();
    renderShow();
    render();
    el.scroll.scrollTop = 0;
    scrollToThisWeek();
  }

  /** The signed-in teacher's timetable name, spelt the way the rows spell it. */
  function findMe() {
    var db = window.supabase;
    var match = window.FacultyTimetablePlannerImport && window.FacultyTimetablePlannerImport.matchStaffName;
    if (!db || !db.auth || !match) return;
    db.auth.getSession().then(function (r) {
      var user = r && r.data && r.data.session && r.data.session.user;
      if (!user) return '';
      return db.from('profiles').select('display_name').eq('id', user.id).maybeSingle().then(function (p) {
        return (p && p.data && p.data.display_name) || (user.user_metadata && user.user_metadata.full_name) || '';
      });
    }).then(function (name) {
      var found = name ? match(name).toLowerCase() : '';
      everyClass().forEach(function (c) {
        c.teachers.forEach(function (t) { if (t.name.toLowerCase() === found) state.me = t.name; });
      });
    }).catch(function () { /* the teacher buttons still work */ });
  }

  function renderShow() {
    var chip = function (value, label, style) {
      return '<button type="button" class="ch-pill' + (value ? '' : ' ch-pill--all') + '" data-show="' + esc(value) + '"' +
        (style ? ' style="' + style + '"' : '') + ' aria-pressed="' + (state.show === value) + '">' +
        (value ? '<span class="ch-dot" aria-hidden="true"></span>' : '') + esc(label) + '</button>';
    };
    el.show.innerHTML = chip('', 'All') + teacherNames().map(function (n) {
      return chip(n, n, colourVars(n));
    }).join('');
  }

  /* ---------- Editing ---------- */
  function ago(isoTime) {
    var s = (Date.now() - new Date(isoTime).getTime()) / 1000;
    if (s < 60) return 'just now';
    if (s < 3600) return Math.floor(s / 60) + ' min ago';
    if (s < 86400) return Math.floor(s / 3600) + ' h ago';
    return 'on ' + long(iso(new Date(isoTime)));
  }

  function openEditor(k) {
    var p = k.split('|');
    var code = p[0], teacher = p[1], date = p[2], slot = p[3];
    var row = rows().filter(function (r) { 
      return r.cls.code === code && r.teacher === teacher && slotLabel(r.slot) === slot &&
        DAY_INDEX[r.slot.day] === (parse(date).getDay() + 6) % 7;
    })[0];
    if (!row) return;
    var saved = state.notes[k];
    var plan = (row.slot.plan || {})[date] || {};
    state.editing = { key: k, classCode: code, teacher: teacher, lessonDate: date, lessonSlot: slot };
    el.dialog.setAttribute('style', colourVars(teacher));
    el.title.textContent = code + ' · ' + long(date) + ' · ' + slot;
    el.meta.textContent = teacher + (plan.cover ? ' · marked COVER on the timetable' : '') +
      (saved && saved.updatedAt ? ' · saved ' + ago(saved.updatedAt) : '');
    el.text.value = cellText(row, date);
    el.clear.hidden = !el.text.value;
    var locked = state.offline || !state.ready;
    el.text.disabled = locked;
    el.save.disabled = locked;
    el.clear.disabled = locked;
    if (typeof el.dialog.showModal === 'function') el.dialog.showModal(); else el.dialog.setAttribute('open', '');
    if (!locked) {
      el.text.focus();
      el.text.setSelectionRange(el.text.value.length, el.text.value.length);
    }
  }

  function closeEditor() {
    if (el.dialog.open) el.dialog.close();
    var k = state.editing && state.editing.key;
    state.editing = null;
    if (k) {
      var cell = el.grid.querySelector(sel(k));
      if (cell) cell.focus({ preventScroll: true });
    }
  }

  function save(body) {
    if (!state.editing || state.saving || !API) return;
    var input = Object.assign({}, state.editing, { body: body });
    state.saving = true;
    el.save.disabled = true;
    API.save(input).then(function (note) {
      state.notes[input.key] = note;
      closeEditor();
      render();
      var cell = el.grid.querySelector(sel(input.key));
      if (cell) { cell.classList.add('is-flash'); cell.focus({ preventScroll: true }); }
      toast(body.trim() ? 'Saved' : 'Cleared');
    }).catch(function (err) {
      toast(err && err.message ? err.message : 'Could not save.');
      el.save.disabled = false;
    }).then(function () { state.saving = false; });
  }

  /** Scroll sideways so this week is the first week beside the pinned columns. */
  function scrollToThisWeek(smooth) {
    var now = el.grid.querySelector('thead th.is-now');
    if (!now) return;
    var pinned = 0;
    // Where the pinned columns end once stuck: each one's pinned left edge plus its width.
    el.grid.querySelectorAll('thead .ch-corner').forEach(function (c) {
      pinned = Math.max(pinned, (parseFloat(getComputedStyle(c).left) || 0) + c.getBoundingClientRect().width);
    });
    // This week's position inside the scrolling area, measured on screen.
    var box = el.scroll.getBoundingClientRect();
    var at = now.getBoundingClientRect().left - box.left - el.scroll.clientLeft + el.scroll.scrollLeft;
    var left = Math.max(0, Math.round(at - pinned));
    if (smooth && el.scroll.scrollTo) el.scroll.scrollTo({ left: left, behavior: 'smooth' });
    else el.scroll.scrollLeft = left;
    state.scrolled = true;
  }

  /* ---------- Start ---------- */
  function start() {
    el.grid = document.getElementById('chGrid');
    el.scroll = document.getElementById('chScroll');
    el.show = document.getElementById('chTeacher');
    el.mode = document.getElementById('chMode');
    el.sub = document.getElementById('chSub');
    el.banner = document.getElementById('chBanner');
    el.toast = document.getElementById('chToast');
    el.dialog = document.getElementById('chDialog');
    el.form = document.getElementById('chForm');
    el.title = document.getElementById('chDialogTitle');
    el.meta = document.getElementById('chDialogMeta');
    el.text = document.getElementById('chText');
    el.save = document.getElementById('chSave');
    el.clear = document.getElementById('chClear');

    if (recall(MODE_KEY) === 'all') state.mode = 'all';
    var saved = recall(SHOW_KEY);
    if (saved && teacherNames().indexOf(saved) !== -1) state.show = saved;
    findMe();
    renderMode();
    renderShow();
    render();
    scrollToThisWeek();
    document.getElementById('chThisWeek').addEventListener('click', function () { scrollToThisWeek(true); });

    el.mode.addEventListener('click', function (e) {
      var b = e.target.closest('[data-mode]');
      if (b && b.getAttribute('data-mode') !== state.mode) setMode(b.getAttribute('data-mode'));
    });
    el.show.addEventListener('click', function (e) {
      var b = e.target.closest('[data-show]');
      if (!b) return;
      state.show = b.getAttribute('data-show');
      store(SHOW_KEY, state.show);
      renderShow();
      render();
      scrollToThisWeek();
    });
    el.grid.addEventListener('click', function (e) {
      var cell = e.target.closest('.ch-cell');
      if (cell) openEditor(cell.getAttribute('data-key'));
    });
    el.form.addEventListener('submit', function (e) { e.preventDefault(); save(el.text.value); });
    el.text.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); save(el.text.value); }
    });
    document.getElementById('chCancel').addEventListener('click', closeEditor);
    el.clear.addEventListener('click', function () { save(''); });
    el.dialog.addEventListener('cancel', function (e) { e.preventDefault(); closeEditor(); });
    el.dialog.addEventListener('click', function (e) { if (e.target === el.dialog) closeEditor(); });

    if (!API) { state.offline = true; banner('Class handover could not load. Refresh the page to try again.'); return; }

    API.list(DATA.firstDay ? iso(mondayOf(DATA.firstDay)) : '').then(function (list) {
      list.forEach(function (n) { state.notes[key(n.classCode, n.teacher, n.lessonDate, n.lessonSlot)] = n; });
      state.ready = true;
      render();
      if (!state.scrolled) scrollToThisWeek();
      API.subscribe({
        upsert: function (n) {
          var k = key(n.classCode, n.teacher, n.lessonDate, n.lessonSlot);
          var before = state.notes[k];
          state.notes[k] = n;
          if (state.editing && state.editing.key === k) return;
          render();
          if (!before || before.body !== n.body) {
            var cell = el.grid.querySelector(sel(k));
            if (cell) cell.classList.add('is-flash');
          }
        }
      });
    }).catch(function (err) {
      state.offline = true;
      banner(err && err.message ? err.message : 'Could not load the notes.');
    });

    // Keep "Today" right if the page stays open overnight.
    var day = today();
    setInterval(function () { if (today() !== day && !state.editing) { day = today(); render(); } }, 60000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
