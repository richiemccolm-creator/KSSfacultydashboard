/**
 * Hub home: the School work week strip.
 * Monday to Friday of the teacher's School work list, with a tick and an
 * add line per day. It reads and writes the same store as School work
 * (schoolwork.* in this browser, schoolworkV1 on the account), so a task
 * added here shows in School work and the other way round.
 *
 * The account merge mirrors my-week/app.js (runSchoolSync): rows merge by id,
 * newest updatedAt wins, deletions win over older edits. Keep the two in step.
 */
(function () {
  'use strict';

  var K = {
    tasks: 'schoolwork.tasks',
    focus: 'schoolwork.focus',
    plan: 'schoolwork.plplan',
    settings: 'schoolwork.settings',
    meta: 'schoolwork.meta',
    deleted: 'schoolwork.deleted',
    seen: 'schoolwork.cloudSeen'
  };
  var CLOUD_KEY = 'schoolworkV1';
  var DELETED_KEEP_DAYS = 120;
  var PULL_EVERY_MS = 120000;
  var MAX_ROWS = 5;
  var DAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
  var MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var TERMS = [
    { name: 'Term 1', start: '2026-08-10', end: '2026-10-09' },
    { name: 'Term 2', start: '2026-10-19', end: '2026-12-18' },
    { name: 'Term 3', start: '2027-01-05', end: '2027-04-02' },
    { name: 'Term 4', start: '2027-04-19', end: '2027-06-25' }
  ];

  var weekOffset = 0;
  var syncChain = Promise.resolve();
  var lastPullAt = 0;
  var bound = false;
  /* The add bar above the week. Only shown where the section asks for it (data-sw-form). */
  var form = { title: '', date: '', important: false, message: '', error: false };

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function read(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (raw != null) return JSON.parse(raw);
    } catch (e) {}
    return fallback;
  }
  function write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  }
  function pad(n) { return String(n).padStart(2, '0'); }
  function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parse(s) { var p = String(s).split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); }
  function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function schoolMonday(date) {
    var d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    var day = d.getDay();
    if (day === 0) return addDays(d, 1);
    if (day === 6) return addDays(d, 2);
    return addDays(d, 1 - day);
  }
  function uid() {
    return 'task_' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
  }
  function nowStamp() {
    var d = new Date();
    return iso(d) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
  }

  function termLabel(monday) {
    var m = iso(monday);
    for (var i = 0; i < TERMS.length; i++) {
      if (m >= iso(schoolMonday(parse(TERMS[i].start))) && m <= TERMS[i].end) {
        var week = Math.round((monday - schoolMonday(parse(TERMS[i].start))) / (7 * 86400000)) + 1;
        return TERMS[i].name + ' · Week ' + week;
      }
    }
    return '';
  }

  function holidayOn(dayIso) {
    var closure = window.schoolClosureOn && window.schoolClosureOn(dayIso);
    if (closure) return closure.title.replace(/^Holiday – /, '');
    var events = read('academicCalendarEvents', null);
    if (!Array.isArray(events) || !events.length) events = window.ACADEMIC_CALENDAR_DEFAULT_EVENTS || [];
    for (var i = 0; i < events.length; i++) {
      var ev = events[i];
      if (!ev || String(ev.date || '').slice(0, 10) !== dayIso) continue;
      var title = String(ev.title || '');
      if (ev.category === 'inset') return title;
      if (String(ev.category || '').toLowerCase() === 'holiday' || /^holiday\b/i.test(title)) {
        return title.replace(/^holiday\s*[–\-:·]?\s*/i, '').trim() || 'Holiday';
      }
    }
    return '';
  }

  /* First open weekday from today onwards in the week on screen, else the next one after it. */
  function suggestedDate(monday) {
    var today = new Date();
    var d = iso(monday) > iso(today) ? monday : addDays(today, 0);
    for (var i = 0; i < 90; i++, d = addDays(d, 1)) {
      if (d.getDay() !== 0 && d.getDay() !== 6 && !holidayOn(iso(d))) return iso(d);
    }
    return iso(schoolMonday(today));
  }
  function dayLabel(dayIso) {
    var d = parse(dayIso);
    return DAY_SHORT[d.getDay() - 1] + ' ' + d.getDate() + ' ' + MONTHS_SHORT[d.getMonth()];
  }

  /* Adds one task and checks it really was stored, because write() swallows errors. */
  function addTask(title, dayIso, important) {
    var id = uid();
    var tasks = read(K.tasks, []);
    tasks.push({
      id: id,
      title: title,
      date: dayIso,
      type: 'personal',
      completed: false,
      priority: important ? 'important' : 'normal',
      linkedArea: '',
      linkedId: '',
      notes: '',
      createdAt: nowStamp()
    });
    saveTasks(tasks);
    return read(K.tasks, []).some(function (row) { return row.id === id; });
  }

  function formHtml(monday) {
    return '<form class="home-sw-form" novalidate>' +
      '<input type="text" name="title" data-keep="title" maxlength="200" autocomplete="off" enterkeyhint="done" placeholder="Add school work…" aria-label="School work to add">' +
      '<input type="date" name="date" value="' + esc(form.date || suggestedDate(monday)) + '" aria-label="Day">' +
      '<label class="home-sw-flag"><input type="checkbox" name="important"' + (form.important ? ' checked' : '') + '>Important</label>' +
      '<button type="submit" class="home-sw-submit">Add</button>' +
      '<p class="home-sw-msg' + (form.error ? ' is-error' : '') + '" role="status">' + esc(form.message) + '</p></form>';
  }

  /* ---- Store, stamped the way School work stamps it ---- */

  function saveTasks(next) {
    var before = read(K.tasks, []);
    var now = new Date().toISOString();
    var old = {};
    before.forEach(function (row) { old[row.id] = row; });
    var kept = {};
    next.forEach(function (row) {
      kept[row.id] = true;
      var prev = old[row.id];
      if (!prev || rowContent(prev) !== rowContent(row)) row.updatedAt = now;
      else if (prev.updatedAt) row.updatedAt = prev.updatedAt;
    });
    var gone = before.filter(function (row) { return !kept[row.id]; });
    if (gone.length) {
      var deleted = read(K.deleted, {});
      gone.forEach(function (row) { deleted['task:' + row.id] = now; });
      write(K.deleted, pruneDeleted(deleted));
    }
    write(K.tasks, next);
    var meta = read(K.meta, {});
    if (!meta.customized) {
      meta.customized = true;
      meta.sample = false;
      write(K.meta, meta);
    }
    queueSync();
    window.dispatchEvent(new Event('schoolwork-change'));
  }

  function rowContent(row) {
    var copy = Object.assign({}, row);
    delete copy.updatedAt;
    return JSON.stringify(copy);
  }

  /* ---- Account sync (same merge as my-week/app.js) ---- */

  function byId(row) { return row.id; }
  function byWeek(row) { return row.weekStart; }

  function pruneDeleted(map) {
    var cutoff = new Date(Date.now() - DELETED_KEEP_DAYS * 86400000).toISOString();
    var out = {};
    Object.keys(map || {}).forEach(function (key) { if (map[key] >= cutoff) out[key] = map[key]; });
    return out;
  }
  function mergeDeleted(a, b) {
    var out = Object.assign({}, a || {});
    Object.keys(b || {}).forEach(function (key) { if (!out[key] || b[key] > out[key]) out[key] = b[key]; });
    return pruneDeleted(out);
  }
  function mergeRows(kind, cloudRows, localRows, keyOf, deleted) {
    var order = [];
    var pick = {};
    function consider(row) {
      if (!row) return;
      var key = keyOf(row);
      if (key == null) return;
      if (!Object.prototype.hasOwnProperty.call(pick, key)) { order.push(key); pick[key] = row; }
      else if ((row.updatedAt || '') > (pick[key].updatedAt || '')) pick[key] = row;
    }
    (cloudRows || []).forEach(consider);
    (localRows || []).forEach(consider);
    return order.map(function (key) { return pick[key]; }).filter(function (row) {
      var gone = deleted[kind + ':' + keyOf(row)];
      return !gone || gone < (row.updatedAt || '');
    });
  }
  function localBundle() {
    return {
      version: 2,
      tasks: read(K.tasks, []),
      focus: read(K.focus, []),
      plan: read(K.plan, []),
      settings: read(K.settings, {}),
      meta: read(K.meta, {}),
      deleted: read(K.deleted, {})
    };
  }
  function mergeBundles(local, cloud) {
    var deleted = mergeDeleted(cloud.deleted, local.deleted);
    var settings = Object.assign({}, cloud.settings || {}, local.settings || {});
    settings.carryDismissed = Object.assign({}, (cloud.settings || {}).carryDismissed, (local.settings || {}).carryDismissed);
    return {
      version: 2,
      tasks: mergeRows('task', cloud.tasks, local.tasks, byId, deleted),
      focus: mergeRows('focus', cloud.focus, local.focus, byWeek, deleted),
      plan: mergeRows('plan', cloud.plan, local.plan, byId, deleted),
      settings: settings,
      meta: Object.assign({}, cloud.meta || {}, local.meta || {}),
      deleted: deleted
    };
  }
  function stableText(value) {
    if (Array.isArray(value)) return '[' + value.map(stableText).join(',') + ']';
    if (value && typeof value === 'object') {
      return '{' + Object.keys(value).sort().map(function (key) {
        return JSON.stringify(key) + ':' + stableText(value[key]);
      }).join(',') + '}';
    }
    return JSON.stringify(value === undefined ? null : value);
  }
  function sortedRows(rows, keyOf) {
    return (rows || []).slice().sort(function (a, b) {
      var ka = String(keyOf(a)), kb = String(keyOf(b));
      return ka < kb ? -1 : ka > kb ? 1 : 0;
    });
  }
  function canonical(b) {
    return stableText({
      tasks: sortedRows(b.tasks, byId),
      focus: sortedRows(b.focus, byWeek),
      plan: sortedRows(b.plan, byId),
      settings: b.settings || {},
      meta: b.meta || {},
      deleted: b.deleted || {}
    });
  }
  function applyBundle(b) {
    write(K.tasks, b.tasks);
    write(K.focus, b.focus);
    write(K.plan, b.plan);
    write(K.settings, b.settings);
    write(K.meta, b.meta);
    write(K.deleted, b.deleted);
  }
  function cloudApi() {
    var api = window.DataService;
    if (!api || !api.get || !api.set || !api.isUsingCloud) return null;
    try { return api.isUsingCloud() ? api : null; } catch (e) { return null; }
  }

  function runSync() {
    var api = cloudApi();
    if (!api) return Promise.resolve(false);
    lastPullAt = Date.now();
    return api.get(CLOUD_KEY).then(function (cloud) {
      var local = localBundle();
      if (!(cloud && typeof cloud === 'object' && cloud.version)) {
        /* Once this browser has seen an account copy, null means "could not read". */
        if (read(K.seen, false) || !local.tasks.length) return false;
        return api.set(CLOUD_KEY, local).then(function () { write(K.seen, true); return false; });
      }
      write(K.seen, true);
      var merged = mergeBundles(local, cloud);
      var text = canonical(merged);
      var changed = text !== canonical(local);
      if (changed) applyBundle(merged);
      if (text === canonical(cloud)) return changed;
      return api.set(CLOUD_KEY, merged).then(function () { return changed; });
    }).catch(function () { return false; });
  }

  function sync() {
    syncChain = syncChain.then(runSync, runSync).then(function (changed) {
      if (changed) render();
    });
    return syncChain;
  }
  var syncTimer = null;
  function queueSync() {
    clearTimeout(syncTimer);
    syncTimer = setTimeout(sync, 400);
  }
  function pull() {
    if (document.visibilityState === 'hidden') return;
    if (Date.now() - lastPullAt < 10000) return;
    sync();
  }

  /* ---- View ---- */

  function openSchoolWork() {
    if (typeof window.showPanel === 'function') window.showPanel('embed-operations');
  }

  function render() {
    var el = document.getElementById('homeSchoolWeek');
    if (!el) return;
    /* A background sync can redraw the strip mid-sentence: keep what is typed, and the cursor. */
    var typed = {};
    var active = null;
    Array.prototype.forEach.call(el.querySelectorAll('[data-keep]'), function (input) {
      var key = input.getAttribute('data-keep');
      if (input.value) typed[key] = input.value;
      if (input === document.activeElement) active = { key: key, start: input.selectionStart, end: input.selectionEnd };
    });
    var monday = addDays(schoolMonday(new Date()), weekOffset * 7);
    var todayIso = iso(new Date());
    var tasks = read(K.tasks, []).filter(function (t) { return t && t.type !== 'faculty'; });
    var term = termLabel(monday);
    var friday = addDays(monday, 4);
    var range = monday.getDate() + (monday.getMonth() !== friday.getMonth() ? ' ' + MONTHS_SHORT[monday.getMonth()] : '') +
      '–' + friday.getDate() + ' ' + MONTHS_SHORT[friday.getMonth()];
    var weekName = weekOffset === 0 ? 'This week' : weekOffset === 1 ? 'Next week' : weekOffset === -1 ? 'Last week' : 'Week of ' + monday.getDate() + ' ' + MONTHS_SHORT[monday.getMonth()];

    var days = [0, 1, 2, 3, 4].map(function (n) {
      var date = addDays(monday, n);
      var dayIso = iso(date);
      var holiday = holidayOn(dayIso);
      var list = tasks.filter(function (t) { return t.date === dayIso; }).sort(function (a, b) {
        if (!!a.completed !== !!b.completed) return a.completed ? 1 : -1;
        if ((a.priority === 'important') !== (b.priority === 'important')) return a.priority === 'important' ? -1 : 1;
        return 0;
      });
      var shown = list.slice(0, MAX_ROWS);
      var rows = shown.map(function (t) {
        return '<li class="home-sw-task' + (t.completed ? ' is-done' : '') + '">' +
          '<button type="button" class="home-sw-tick" data-sw-toggle="' + esc(t.id) + '" aria-pressed="' + (t.completed ? 'true' : 'false') + '" aria-label="' + esc((t.completed ? 'Mark not done: ' : 'Mark done: ') + t.title) + '">' +
          '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7"/></svg></button>' +
          '<span class="home-sw-title">' + (t.priority === 'important' ? '<span class="home-sw-imp" title="Important">!</span>' : '') + esc(t.title) + '</span></li>';
      }).join('');
      if (list.length > MAX_ROWS) {
        rows += '<li class="home-sw-more"><button type="button" data-sw-open>+' + (list.length - MAX_ROWS) + ' more</button></li>';
      }
      /* Pages that set SchoolWorkHome.datesOn show the calendar in each day, as School work does. */
      var dates = holiday || !window.SchoolWorkHome.datesOn ? [] : window.SchoolWorkHome.datesOn(dayIso);
      var done = list.filter(function (t) { return t.completed; }).length;
      var count = list.length ? (done === list.length ? 'All done' : done + ' of ' + list.length) : '';
      return '<div class="home-sw-day' + (dayIso === todayIso ? ' is-today' : '') + (holiday ? ' is-holiday' : '') + '">' +
        '<div class="home-sw-day-head"><span class="home-sw-day-name">' + DAY_SHORT[n] + ' <span>' + date.getDate() + '</span></span>' +
        (holiday ? '<span class="home-sw-closed">' + esc(holiday) + '</span>' : count ? '<span class="home-sw-count">' + count + '</span>' : '') + '</div>' +
        (dates.length ? '<ul class="home-sw-dates" aria-label="Calendar dates">' + dates.map(function (d, i) {
          return '<li class="k-' + esc(d.kind) + (d.mine ? ' is-mine' : '') + '"><button type="button" data-sw-date="' + dayIso + '" data-sw-date-i="' + i + '">' + esc(d.title) + (d.mine ? ' <small>Only you</small>' : '') + '</button></li>';
        }).join('') + '</ul>' : '') +
        '<ul class="home-sw-list">' + rows + '</ul>' +
        /* Closed days take tasks too, as they do in School work. */
        ('<input type="text" class="home-sw-add" enterkeyhint="done" data-keep="' + dayIso + '" data-date="' + dayIso + '" maxlength="200" placeholder="Add task…" aria-label="Add a task for ' + DAY_SHORT[n] + ' ' + date.getDate() + ' ' + MONTHS_SHORT[date.getMonth()] + '">') +
        '</div>';
    }).join('');

    el.innerHTML =
      '<div class="home-sw-head">' +
        '<div class="home-sw-heading"><h2 class="home-panel-title" id="homeSchoolWeekTitle">School work</h2>' +
        '<p class="home-sw-sub">' + esc(weekName) + ' · ' + esc(range) + (term ? ' · ' + esc(term) : '') + '</p></div>' +
        '<div class="home-sw-actions">' +
          '<button type="button" class="home-sw-nav" data-sw-week="-1" aria-label="Previous week"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg></button>' +
          (weekOffset !== 0 ? '<button type="button" class="home-sw-nav home-sw-now" data-sw-week="0">This week</button>' : '') +
          '<button type="button" class="home-sw-nav" data-sw-week="1" aria-label="Next week"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>' +
          '<button type="button" class="home-sw-open" data-sw-open>Open School work</button>' +
        '</div>' +
      '</div>' +
      (el.hasAttribute('data-sw-form') ? formHtml(monday) : '') +
      '<div class="home-sw-days">' + days + '</div>';

    Array.prototype.forEach.call(el.querySelectorAll('[data-keep]'), function (input) {
      var key = input.getAttribute('data-keep');
      if (typed[key]) input.value = typed[key];
      if (active && active.key === key) {
        input.focus();
        input.setSelectionRange(active.start, active.end);
      }
    });
  }

  function bind(el) {
    if (bound) return;
    bound = true;
    el.addEventListener('click', function (ev) {
      var t = ev.target.closest('[data-sw-toggle]');
      if (t) {
        var id = t.getAttribute('data-sw-toggle');
        var tasks = read(K.tasks, []);
        tasks.forEach(function (row) { if (row.id === id) row.completed = !row.completed; });
        saveTasks(tasks);
        render();
        var back = el.querySelector('[data-sw-toggle="' + CSS.escape(id) + '"]');
        if (back) back.focus();
        return;
      }
      var w = ev.target.closest('[data-sw-week]');
      if (w) {
        var step = Number(w.getAttribute('data-sw-week'));
        weekOffset = step === 0 ? 0 : weekOffset + step;
        form.date = '';
        form.message = '';
        render();
        return;
      }
      if (ev.target.closest('[data-sw-open]')) openSchoolWork();
    });
    el.addEventListener('keydown', function (ev) {
      var input = ev.target.closest('.home-sw-add');
      if (!input) return;
      if (ev.key === 'Escape') { input.value = ''; input.blur(); return; }
      if (ev.key !== 'Enter' || ev.isComposing) return;
      ev.preventDefault();
      var title = input.value.trim();
      if (!title) return;
      if (!addTask(title, input.getAttribute('data-date'), false)) return;
      input.value = '';
      render();
    });
    el.addEventListener('input', function (ev) {
      var f = ev.target.closest('.home-sw-form');
      if (!f) return;
      if (ev.target.name === 'date') form.date = ev.target.value;
      if (ev.target.name === 'important') form.important = ev.target.checked;
    });
    el.addEventListener('submit', function (ev) {
      var f = ev.target.closest('.home-sw-form');
      if (!f) return;
      ev.preventDefault();
      var titleBox = f.elements.title;
      var title = titleBox.value.trim();
      var day = f.elements.date.value;
      var weekday = day ? parse(day).getDay() : 0;
      function say(message, error) {
        form.message = message;
        form.error = !!error;
        var p = f.querySelector('.home-sw-msg');
        p.textContent = message;
        p.classList.toggle('is-error', !!error);
      }
      if (!title) { say('Write what you need to do.', true); titleBox.focus(); return; }
      if (weekday === 0 || weekday === 6) { say('Choose a weekday, Monday to Friday.', true); f.elements.date.focus(); return; }
      if (!addTask(title, day, f.elements.important.checked)) {
        say('That did not save in this browser. Your text is still here.', true);
        return;
      }
      titleBox.value = '';
      form.date = day;
      form.important = false;
      form.message = 'Added to ' + dayLabel(day) + '.';
      form.error = false;
      weekOffset = Math.round((schoolMonday(parse(day)) - schoolMonday(new Date())) / (7 * 86400000));
      render();
      el.querySelector('.home-sw-form').elements.title.focus();
    });
  }

  function init() {
    var el = document.getElementById('homeSchoolWeek');
    if (!el) return;
    var first = !bound;
    bind(el);
    render();
    if (first) sync();
    else pull();
  }

  /* School work (the iframe) writes the same keys; storage events keep the strip in step. */
  window.addEventListener('storage', function (ev) {
    if (ev.key === K.tasks || ev.key === 'academicCalendarEvents') render();
  });
  document.addEventListener('visibilitychange', pull);
  window.addEventListener('focus', pull);
  window.setInterval(pull, PULL_EVERY_MS);

  function change(id, fn) {
    var tasks = read(K.tasks, []);
    tasks.forEach(function (row) { if (row.id === id) fn(row); });
    saveTasks(tasks);
    render();
  }

  window.SchoolWorkHome = {
    render: init,
    redraw: function () { if (bound) render(); },
    TERMS: TERMS,
    list: function () { return read(K.tasks, []).filter(function (t) { return t && t.type !== 'faculty'; }); },
    /* Adds to the day given, or the next open weekday. Returns the date used, or '' if it did not save. */
    add: function (title, dayIso, important) {
      var day = dayIso ? parse(dayIso).getDay() : 0;
      var when = day === 0 || day === 6 ? suggestedDate(dayIso ? parse(dayIso) : new Date()) : dayIso;
      if (!addTask(title, when, important)) return '';
      render();
      return when;
    },
    setDone: function (id, done) { change(id, function (row) { row.completed = !!done; }); },
    moveTo: function (id, dayIso) { change(id, function (row) { row.date = dayIso; }); }
  };
})();
