/**
 * Leadership dashboard tools: everything that opens over the page.
 * Search and quick add, planning a free period, cover, a teacher's or class's week,
 * the weekly briefing, the focus timer, bell reminders and the dark theme.
 * Reads and saves through window.FHDash (fh-dashboard.js).
 */
(function () {
  'use strict';

  var D = window.FHDash;
  var C = window.FHDashboardCore;
  var FT = window.FacultyTimetableData;
  var esc = D.esc;
  var root = document.documentElement;
  var BASE_TITLE = document.title;
  var FOCUS_MINUTES = 25;

  function $(id) { return document.getElementById(id); }
  function keep(key, value) { try { localStorage.setItem(key, value); } catch (e) { /* storage blocked: the choice just is not remembered */ } }
  function kept(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }

  /* ---- Dialogs: one shared frame. Escape, the cross and a click outside all close it. ---- */

  var dialog = $('dbDialog');
  var palette = $('dbPalette');
  var toastBox = $('dbToast');
  var onClick = null;

  // Safari can pan the page and leave 100dvh unchanged when the keyboard
  // appears. Follow the visible area, without interfering with pinch zoom.
  var viewport = window.visualViewport;
  var inputDialogs = document.querySelectorAll('#dbDialog, #dbPalette, #dbMeeting');
  function fitDialogs() {
    var typing = viewport.scale === 1 && viewport.height < window.innerHeight - 80;
    inputDialogs.forEach(function (box) {
      box.toggleAttribute('data-keyboard', typing);
      if (typing) {
        box.style.setProperty('--db-vtop', Math.round(viewport.offsetTop) + 'px');
        box.style.setProperty('--db-vh', Math.floor(viewport.height) + 'px');
      } else {
        box.style.removeProperty('--db-vtop');
        box.style.removeProperty('--db-vh');
      }
    });
  }
  if (viewport) {
    viewport.addEventListener('resize', fitDialogs);
    viewport.addEventListener('scroll', fitDialogs);
    fitDialogs();
  }

  function frame(title, sub, body, foot) {
    return '<div class="db-dlg-head"><div><h2 id="dbDialogTitle">' + esc(title) + '</h2>' + (sub ? '<p>' + esc(sub) + '</p>' : '') + '</div>' +
      '<button type="button" class="db-btn db-btn-icon" data-close data-fk="close" aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>' +
      '<div class="db-dlg-body">' + body + '</div>' + (foot ? '<div class="db-dlg-foot">' + foot + '</div>' : '');
  }
  function openDialog(html, click, wide) {
    onClick = click || null;
    dialog.className = 'db-dialog' + (wide ? ' is-wide' : '');
    // A message can be showing inside the dialog: carry it across the redraw.
    var carry = dialog.contains(toastBox);
    D.paint(dialog, html);
    if (carry) dialog.appendChild(toastBox);
    if (!dialog.open) dialog.showModal();
  }
  [dialog, palette, $('dbFocus')].forEach(function (d) {
    d.addEventListener('click', function (e) {
      if (e.target === d || e.target.closest('[data-close]')) d.close();
    });
    // A message sitting in a closed dialog would vanish with it.
    d.addEventListener('close', function () { document.body.appendChild(toastBox); });
  });
  dialog.addEventListener('click', function (e) { if (onClick) onClick(e); });

  /* ---- Plan one free period ---- */

  function openPlan(p, onDate) {
    var d = D.myDay(onDate);
    var slot = d.periods[p - 1];
    var title = 'Period ' + p + ', ' + slot.start + ' to ' + slot.end;
    if (!D.data.store) { D.toast('Your day plan hasn’t loaded. Use Refresh to try again.'); return; }

    function draw() {
      var chosen = ((D.planFor(d.iso) || {})[p] || []).filter(D.planItem);
      var ids = chosen.slice();
      C.rankTasks(D.data.tasks || [], D.ymd(new Date())).forEach(function (t) { if (ids.indexOf(t.id) === -1) ids.push(t.id); });
      D.schoolWork().forEach(function (t) { if (t.date === d.iso && !t.completed && ids.indexOf('sw:' + t.id) === -1) ids.push('sw:' + t.id); });
      var body = '<form class="db-add"><input type="text" name="title" maxlength="200" data-fk="plan-new" autocomplete="off" placeholder="Something else for this period" aria-label="Add a task to this period"><button type="submit" class="db-btn db-btn-primary">Add</button></form>' +
        (ids.length ? '<ul class="db-list db-choose">' + ids.map(function (id) {
          var it = D.planItem(id);
          return '<li><label><input type="checkbox" value="' + esc(id) + '" data-fk="pick-' + esc(id) + '"' + (chosen.indexOf(id) !== -1 ? ' checked' : '') + '><span' + (it.done ? ' class="is-done"' : '') + '>' + esc(it.title) + '</span>' + (id.indexOf('sw:') === 0 ? '<small>School work</small>' : '') + '</label></li>';
        }).join('') + '</ul>' : '<p class="db-note">No open tasks. Add one above.</p>');
      openDialog(frame(title, (onDate ? D.longDate(d.date) + '. ' : '') + 'Tick what you want to get done in it.', body,
        (onDate && !d.live ? '' : '<button type="button" class="db-btn" data-start' + (chosen.length ? '' : ' disabled') + '>Start focus</button>') + '<button type="button" class="db-btn db-btn-primary" data-close>Done</button>'),
      function (e) {
        if (!e.target.closest('[data-start]')) return;
        var first = chosen.filter(function (id) { return !D.planItem(id).done; })[0] || chosen[0];
        dialog.close();
        focusOn(first);
      });
    }
    // Apply one tick to the latest plan, keeping any other tasks a second
    // device may have placed in this period while the picker was open.
    function toggleItem(id, checked) {
      return D.changeStore(function (st) {
        var day = st.plan[d.iso] = st.plan[d.iso] || {};
        var items = (day[p] || []).slice();
        var i = items.indexOf(id);
        if (checked && i < 0) items.push(id);
        if (!checked && i >= 0) items.splice(i, 1);
        if (items.length) day[p] = items;
        else delete day[p];
      });
    }
    dialog.onchange = function (e) {
      if (e.target.type !== 'checkbox') return;
      var item = e.target;
      dialog.querySelectorAll('.db-choose input').forEach(function (el) { el.disabled = true; });
      toggleItem(item.value, item.checked).then(function () { if (dialog.open && item.isConnected) draw(); });
    };
    dialog.onsubmit = function (e) {
      e.preventDefault();
      var box = e.target.elements.title;
      if (!box.value.trim() || box.readOnly) return;
      box.readOnly = true;
      var before = {};
      (D.data.allTasks || []).forEach(function (t) { before[t.id] = true; });
      D.addTask(box.value).then(function (ok) {
        box.readOnly = false;
        if (!ok) return null;
        box.value = '';
        var made = D.data.allTasks.filter(function (t) { return !before[t.id]; })[0];
        return made && toggleItem(made.id, true);
      }).then(function () { if (dialog.open && box.isConnected) draw(); });
    };
    draw();
  }

  /* ---- Cover ----
     Who is off stays in this tab only. It is never saved to the account or shared. */

  var COVER_KEY = 'fh-cover';
  function blankCover(iso) { return { iso: iso, absent: [], extra: false, picks: {}, codes: {} }; }
  try {
    var old = JSON.parse(sessionStorage.getItem(COVER_KEY));
    if (old && old.iso >= D.ymd(new Date())) D.cover = old;
  } catch (e) { /* nothing kept */ }

  function coverParts(c) {
    var day = FT.dayNameFromDate(D.parseYmd(c.iso));
    var shape = function (r) { return { name: r.name, short: r.short, department: r.department, room: r.room, codes: FT.staffDayCodes(r, day) }; };
    var staff = FT.allStaff().map(shape);
    var extra = FT.dramaDisplayRows().filter(function (r) { return r.isCoverRow && Object.keys(FT.staffDayCodes(r, day)).length; }).map(shape)[0] || null;
    return { day: day, staff: staff, extra: extra, slots: C.coverSlots(staff, c.absent, c.extra ? extra : null, FT.periodsForDay(day)) };
  }
  function saveCover(c) {
    // Drop choices that no longer make sense, then tell the board and the day line.
    var parts = coverParts(c);
    var picks = {};
    c.codes = {};
    parts.slots.forEach(function (s) {
      c.codes[s.key] = s.code;
      if (c.picks[s.key] && C.coverOptions(s, parts.staff, c.absent, picks).some(function (o) { return o.name === c.picks[s.key]; })) picks[s.key] = c.picks[s.key];
    });
    c.picks = picks;
    D.cover = c;
    try { sessionStorage.setItem(COVER_KEY, JSON.stringify(c)); } catch (e) { /* kept for this visit only */ }
    D.renderBoard();
    D.renderNow();
  }
  function openCover(name) {
    var c = D.cover || blankCover(D.ymd(D.boardDate()));
    if (name && c.absent.indexOf(name) === -1) { c.absent.push(name); saveCover(c); }

    function draw() {
      var x = coverParts(c);
      var date = D.parseYmd(c.iso);
      var monday = D.mondayOf(date);
      var days = '<div class="db-seg" role="group" aria-label="Choose a day">' + D.days.map(function (n, i) {
        var iso = D.ymd(D.addDays(monday, i));
        return '<button type="button" data-cover-day="' + iso + '" data-fk="cd-' + i + '" aria-pressed="' + (iso === c.iso) + '" aria-label="' + n + '">' + n.slice(0, 3) + '</button>';
      }).join('') + '</div>';
      var chip = function (attr, on, text) { return '<button type="button" class="db-pill" ' + attr + ' data-fk="' + esc(attr) + '" aria-pressed="' + on + '">' + esc(text) + '</button>'; };
      var who = x.staff.map(function (s) { return chip('data-absent="' + esc(s.name) + '"', c.absent.indexOf(s.name) !== -1, s.short); }).join('') +
        (x.extra ? chip('data-extra', c.extra, 'Classes already out to cover') : '');
      var rows = x.slots.map(function (s) {
        var opts = C.coverOptions(s, x.staff, c.absent, c.picks);
        var times = FT.periodTimesForDay(x.day)[s.period];
        return '<tr class="s-' + FT.inferSubject(s.code, s.from.department) + '"><td><b>P' + s.period + '</b> ' + times.start + '</td><td><span class="db-class">' + esc(s.code) + '</span></td><td>' + esc(s.from.room === 'TBC' ? 'Room to confirm' : s.from.room) + '</td><td>' +
          (opts.length ? '<select data-pick="' + esc(s.key) + '" data-fk="pick-' + esc(s.key) + '" aria-label="Cover for ' + esc(s.code) + ', period ' + s.period + '"' + (c.picks[s.key] ? '' : ' class="is-empty"') + '><option value="">Choose…</option>' + opts.map(function (o) {
            return '<option value="' + esc(o.name) + '"' + (c.picks[s.key] === o.name ? ' selected' : '') + '>' + esc(o.short + (o.mayBeOut ? ' (no classes today, check they’re in)' : ', teaching ' + o.classes + (o.given ? ', covering ' + o.given : ''))) + '</option>';
          }).join('') + '</select>' : '<span class="db-alert">Nobody is free</span>') + '</td></tr>';
      }).join('');
      var done = x.slots.filter(function (s) { return c.picks[s.key]; }).length;
      openDialog(frame('Cover', D.longDate(date) + '. Only kept in this tab, never shared.',
        '<div class="db-cover-top">' + days + '</div><h3 class="db-sub">Who is off?</h3><div class="db-chips">' + who + '</div>' +
        (rows ? '<table class="db-cover"><thead><tr><th scope="col">Period</th><th scope="col">Class</th><th scope="col">Room</th><th scope="col">Covered by</th></tr></thead><tbody>' + rows + '</tbody></table>'
          : '<p class="db-note db-dlg-empty">' + (c.absent.length ? 'No classes to cover on this day.' : 'Choose who is off to see their classes and who is free.') + '</p>'),
        '<span class="db-dlg-count">' + (x.slots.length ? done + ' of ' + D.plural(x.slots.length, 'class', 'classes') + ' covered' : '') + '</span>' +
        '<button type="button" class="db-btn" data-clear data-fk="clear"' + (c.absent.length || c.extra ? '' : ' disabled') + '>Clear</button>' +
        '<button type="button" class="db-btn" data-copy data-fk="copy"' + (x.slots.length ? '' : ' disabled') + '>Copy list</button>' +
        '<button type="button" class="db-btn db-btn-primary" data-share data-fk="share"' + (x.slots.length > done ? '' : ' disabled') + '>Share out fairly</button>'),
      function (e) {
        var day = e.target.closest('[data-cover-day]');
        var off = e.target.closest('[data-absent]');
        if (day) { c.iso = day.getAttribute('data-cover-day'); c.picks = {}; c.extra = false; }
        else if (off) {
          var n = off.getAttribute('data-absent');
          c.absent = c.absent.indexOf(n) === -1 ? c.absent.concat(n) : c.absent.filter(function (a) { return a !== n; });
        } else if (e.target.closest('[data-extra]')) c.extra = !c.extra;
        else if (e.target.closest('[data-clear]')) c = blankCover(c.iso);
        else if (e.target.closest('[data-share]')) c.picks = C.suggestCover(x.slots, x.staff, c.absent, c.picks);
        else if (e.target.closest('[data-copy]')) { copy(C.coverText(D.longDate(date), x.slots, x.staff, c.absent, c.picks), 'Cover list copied.'); return; }
        else return;
        saveCover(c);
        draw();
      }, true);
    }
    dialog.onsubmit = null;
    dialog.onchange = function (e) {
      var key = e.target.getAttribute('data-pick');
      if (!key) return;
      if (e.target.value) c.picks[key] = e.target.value;
      else delete c.picks[key];
      saveCover(c);
      draw();
    };
    draw();
  }

  function copy(text, msg) {
    var p = navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(text) : Promise.reject(new Error('none'));
    p.then(function () { D.toast(msg); }).catch(function () { D.toast('This browser blocked copying. Select the text and copy it yourself.'); });
  }

  /* ---- A week, for one teacher or one class ---- */

  function weekTable(cell) {
    var head = '<tr><td></td>' + [1, 2, 3, 4, 5, 6, 7].map(function (p) { return '<th scope="col">P' + p + '</th>'; }).join('') + '</tr>';
    return '<div class="db-board-scroll"><table class="db-tt db-week"><thead>' + head + '</thead><tbody>' + D.days.map(function (day) {
      var row = '';
      for (var p = 1; p <= 7; p++) row += p > FT.periodsForDay(day) ? '<td class="is-none"></td>' : cell(day, p);
      return '<tr><th scope="row">' + day + '</th>' + row + '</tr>';
    }).join('') + '</tbody></table></div>';
  }
  function noForm() { dialog.onchange = null; dialog.onsubmit = null; }
  function openPerson(name) {
    var s = FT.getStaffByName(name);
    if (!s) return;
    var free = 0;
    var table = weekTable(function (day, p) {
      var code = D.codeAt(s, day, p);
      if (!code) free++;
      var kind = FT.slotKind(code);
      return '<td class="s-' + (kind === 'free' ? 'free' : kind === 'meeting' ? 'other' : FT.inferSubject(code, s.department)) + '">' + (esc(code) || 'Free') + '</td>';
    });
    noForm();
    openDialog(frame(s.name, s.room + ', ' + D.plural(free, 'free period') + ' a week', table,
      '<button type="button" class="db-btn db-btn-primary" data-cover-for>Arrange cover</button>'),
    function (e) { if (e.target.closest('[data-cover-for]')) openCover(s.name); }, true);
  }
  function classTeachers(code) {
    return FT.dramaDisplayRows().concat(FT.artStaff()).filter(function (s) {
      return D.days.some(function (d) { var c = FT.staffDayCodes(s, d); return Object.keys(c).some(function (p) { return c[p] === code; }); });
    });
  }
  function openClass(code) {
    var staff = classTeachers(code);
    noForm();
    openDialog(frame(code, staff.map(function (s) { return s.isCoverRow ? 'cover' : s.short + ' in ' + s.room; }).join(', '), weekTable(function (day, p) {
      var hit = staff.filter(function (s) { return D.codeAt(s, day, p) === code; });
      return hit.length ? '<td class="s-' + FT.inferSubject(code, hit[0].department) + '">' + esc(hit.map(function (s) { return s.short; }).join(', ')) + '</td>' : '<td class="s-free"></td>';
    })), null, true);
  }

  /* ---- The week's briefing ---- */

  var drafts = {};
  function openBriefing() {
    var base = D.mondayOf(D.nextSchoolDay(new Date()) || new Date());
    var which = 0;
    function starting(n) { return D.addDays(base, n * 7); }
    function build(n) {
      var from = D.ymd(starting(n));
      var to = D.ymd(D.addDays(starting(n), 6));
      var on = function (e) { return String(e.date).slice(0, 10); };
      // This goes to staff, so the user's own entries stay out.
      var all = D.upcoming(function (e) { return !e.mine; });
      var m = ((D.data.planner && D.data.planner.meetings) || []).filter(function (x) { return x.date >= from; }).sort(function (a, b) { return a.date.localeCompare(b.date); })[0];
      return C.briefingText({
        focus: n === 0 && D.data.focus ? D.data.focus.focus : '',
        events: all.filter(function (e) { return on(e) >= from && on(e) <= to; }),
        later: all.filter(function (e) { return on(e) > to && on(e) <= D.ymd(D.addDays(starting(n), 20)); }).slice(0, 6),
        meeting: m && m.date <= D.ymd(D.addDays(starting(n), 20)) ? { date: m.date, code: m.code, title: m.title, prep: String(m.preparation || '').split(/[;\n]+/).map(function (s) { return s.replace(/^[•\-\s]+/, '').trim(); }).filter(Boolean) } : null
      });
    }
    function draw() {
      if (drafts[which] == null) drafts[which] = build(which);
      var title = 'Week of ' + starting(which).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
      if (dialog.contains(toastBox)) document.body.appendChild(toastBox);
      dialog.innerHTML = '';
      openDialog(frame('Weekly briefing', 'Written from the calendar, the DM Planner and your faculty focus. Edit it before you use it.',
        '<div class="db-seg" role="group" aria-label="Choose a week">' + [0, 1].map(function (n) {
          return '<button type="button" data-week="' + n + '" data-fk="wk-' + n + '" aria-pressed="' + (n === which) + '">Week of ' + esc(starting(n).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })) + '</button>';
        }).join('') + '</div><textarea class="db-brief" rows="16" aria-label="Briefing text" data-fk="brief">' + esc(drafts[which]) + '</textarea>',
        '<button type="button" class="db-btn" data-again>Start again</button><button type="button" class="db-btn" data-copy>Copy</button><button type="button" class="db-btn db-btn-primary" data-draft>Save as announcement draft</button>'),
      function (e) {
        var wk = e.target.closest('[data-week]');
        var save = e.target.closest('[data-draft]');
        if (wk) { which = Number(wk.getAttribute('data-week')); draw(); }
        else if (e.target.closest('[data-again]')) { drafts[which] = null; draw(); }
        else if (e.target.closest('[data-copy]')) copy(drafts[which], 'Briefing copied.');
        else if (save) {
          if (!drafts[which].trim()) { D.toast('The briefing is empty.'); return; }
          save.disabled = true;
          window.DataService.createAnnouncement({ title: title, body: drafts[which], status: 'draft' }).then(function () {
            D.toast('Saved as a draft. Staff can’t see it until you post it.');
            D.load();
          }).catch(function (err) { save.disabled = false; D.toast((err && err.message) || 'That didn’t save. Try again.'); });
        }
      }, true);
      dialog.querySelector('textarea').oninput = function (e) { drafts[which] = e.target.value; };
    }
    noForm();
    draw();
  }

  /* ---- Focus: one job, one clock ---- */

  var focus = null;
  var focusTimer = null;
  function clock(ms) { var s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
  function focusOn(id) {
    var it = id && D.planItem(id);
    var d = D.myDay();
    var cur = d.nowP && d.periods[d.nowP - 1];
    // In a free period the clock runs to the bell. Otherwise it is a plain 25 minutes.
    var bell = cur && !cur.code && cur.to - d.mins >= 5;
    var ends = bell ? new Date() : null;
    if (ends) ends.setHours(Math.floor(cur.to / 60), cur.to % 60, 0, 0);
    var now = Date.now();
    focus = { id: it ? id : null, title: it ? it.title : 'Focus time', from: now, to: ends ? ends.getTime() : now + FOCUS_MINUTES * 60000, bell: !!bell };
    clearInterval(focusTimer);
    focusTimer = setInterval(paintFocus, 1000);
    paintFocus(true);
    if (!$('dbFocus').open) $('dbFocus').showModal();
  }
  function stopFocus() {
    clearInterval(focusTimer);
    focus = null;
    $('dbFocusPill').hidden = true;
    if ($('dbFocus').open) $('dbFocus').close();
    D.renderNow();
  }
  function paintFocus(full) {
    if (!focus) return;
    var left = focus.to - Date.now();
    var text = clock(left);
    var box = $('dbFocus');
    if (full === true || !box.querySelector('.db-focus-time')) {
      if (box.contains(toastBox)) document.body.appendChild(toastBox);
      box.innerHTML = '<div class="db-focus-in"><p>' + (focus.bell ? 'Until the bell' : 'Focus') + '</p><div class="db-focus-time" role="timer"></div><div class="db-ticks" aria-hidden="true">' + new Array(61).join('<i></i>') + '</div>' +
        '<h2 id="dbFocusTitle">' + esc(focus.title) + '</h2><div class="db-chips">' +
        (focus.id ? '<button type="button" class="db-btn db-btn-lime" data-finish>Done</button>' : '') +
        '<button type="button" class="db-btn" data-more>5 more minutes</button><button type="button" class="db-btn" data-close>Keep going in the background</button><button type="button" class="db-btn" data-stop>Stop</button></div></div>';
    }
    box.querySelector('.db-focus-time').textContent = text;
    var gone = Math.floor((Date.now() - focus.from) / (focus.to - focus.from) * 60);
    box.querySelectorAll('.db-ticks i').forEach(function (i, n) { i.className = n < gone ? 'is-gone' : ''; });
    $('dbFocusPill').hidden = false;
    $('dbFocusPill').textContent = text + ' left';
    $('dbFocusPill').setAttribute('aria-label', 'Focus timer: ' + focus.title);
    document.title = text + ' ' + focus.title;
    if (left <= 0) {
      var title = focus.title;
      stopFocus();
      D.toast('Time’s up: ' + title);
      notify('Time’s up', title);
    }
  }
  $('dbFocus').addEventListener('click', function (e) {
    if (e.target.closest('[data-more]')) { focus.to += 5 * 60000; focus.bell = false; paintFocus(true); }
    else if (e.target.closest('[data-stop]')) stopFocus();
    else if (e.target.closest('[data-finish]')) {
      var id = focus.id;
      if (id.indexOf('sw:') === 0) { window.SchoolWorkHome.setDone(id.slice(3), true); stopFocus(); D.toast('Done.'); }
      else D.finishTask(id).then(function (ok) { if (ok) stopFocus(); });
    }
  });
  $('dbFocusPill').addEventListener('click', function () { if (focus) { paintFocus(true); $('dbFocus').showModal(); } });

  /* ---- Bell reminders and the browser tab ---- */

  var remind = kept('fh-reminders') === 'on';
  var told = '';
  function notify(title, body) {
    if (!remind || !('Notification' in window) || window.Notification.permission !== 'granted') return;
    try { new window.Notification(title, { body: body, icon: 'faculty-hub-logo.png' }); } catch (e) { /* phones only allow these from an installed app */ }
  }
  function setReminders(on) {
    if (!on) { remind = false; keep('fh-reminders', 'off'); D.toast('Bell reminders are off.'); return; }
    if (!('Notification' in window)) { D.toast('This browser can’t show reminders.'); return; }
    window.Notification.requestPermission().then(function (answer) {
      remind = answer === 'granted';
      keep('fh-reminders', remind ? 'on' : 'off');
      D.toast(remind ? 'You’ll get a reminder 5 minutes before each class, while this page is open.' : 'Your browser blocked reminders for this site.');
    });
  }
  // Runs each time the day line is drawn, every 30 seconds.
  D.tick = function (d) {
    if (focus) return;
    var cur = d.nowP && d.periods[d.nowP - 1];
    var next = d.nextP && d.periods[d.nextP - 1];
    document.title = (cur ? (cur.to - d.mins) + ' min left, P' + cur.p + ' | ' : next && next.from - d.mins < 100 ? (next.from - d.mins) + ' min to P' + next.p + ' | ' : '') + BASE_TITLE;
    if (!next || !next.code) return;
    var away = next.from - d.mins;
    var key = d.iso + next.p;
    if (away > 0 && away <= 5 && told !== key) {
      told = key;
      notify(next.code + ' in ' + D.plural(away, 'minute'), 'Period ' + next.p + ' starts at ' + next.start);
    }
  };

  /* ---- Theme ---- */

  function dark() { return root.getAttribute('data-db-theme') === 'dark'; }
  function labelTheme() {
    var t = dark() ? 'Use the light theme' : 'Use the dark theme';
    $('dbTheme').setAttribute('aria-label', t);
    $('dbTheme').title = t;
  }
  function flipTheme() {
    if (document.startViewTransition && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(setTheme);
    else setTheme();
  }
  function setTheme() {
    if (dark()) root.removeAttribute('data-db-theme');
    else root.setAttribute('data-db-theme', 'dark');
    keep('fh-theme', dark() ? 'dark' : 'light');
    labelTheme();
  }
  labelTheme();
  $('dbTheme').addEventListener('click', flipTheme);

  /* ---- Search, or add anything ---- */

  var results = [];
  var at = 0;

  function go(h) { return function () { window.location.href = window.fhNavHref ? window.fhNavHref(h) : h; }; }
  function pages() {
    var nav = window.FH_NAV || {};
    var out = [];
    var seen = {};
    function add(item, more) {
      if (seen[item.href]) return;
      seen[item.href] = true;
      out.push({ label: item.label, more: (more || '') + ' ' + (item.desc || ''), hint: 'Open', run: item.newTab ? function () { window.open(item.href, '_blank', 'noopener'); } : go(item.href) });
    }
    (nav.primary || []).slice(1).forEach(function (s) { (s.children || []).forEach(function (c) { add(c, s.label); }); add(s); });
    (nav.myWork || []).forEach(function (i) { add(i); });
    (nav.leadershipTools || []).forEach(function (g) { g.items.forEach(function (i) { add(i, g.group); }); });
    return out;
  }
  function actions() {
    return [
      { label: 'Arrange cover', more: 'absent sick off', hint: 'Tool', run: function () { openCover(); } },
      { label: 'Write the weekly briefing', more: 'email staff update bulletin', hint: 'Tool', run: openBriefing },
      { label: 'Suggest a plan for my free periods', more: 'day organise', hint: 'Tool', run: function () {
        if (D.desk) D.desk.suggestToday();
        else { D.suggestDay(); $('dbNow').scrollIntoView({ block: 'center' }); }
      } },
      { label: 'Start a focus timer', more: 'concentrate', hint: 'Tool', run: function () { focusOn(null); } },
      { label: 'New announcement', more: 'post write staff notes', hint: 'Tool', run: function () { D.openAnnNotes(); } },
      { label: remind ? 'Turn off bell reminders' : 'Turn on bell reminders', more: 'notifications alerts class', hint: 'Setting', run: function () { setReminders(!remind); } },
      { label: dark() ? 'Use the light theme' : 'Use the dark theme', more: 'night mode colours', hint: 'Setting', run: flipTheme }
    ].concat(D.moreActions || [], [
      { label: 'Refresh the dashboard', more: 'reload update', hint: 'Tool', run: function () { D.load(); } }
    ]);
  }
  function people() {
    var d = new Date();
    var day = FT.dayNameFromDate(d);
    var times = D.isSchoolDay(d) && FT.periodTimesForDay(day);
    var mins = d.getHours() * 60 + d.getMinutes();
    var p = 0;
    if (times) Object.keys(times).forEach(function (k) { if (k <= FT.periodsForDay(day) && mins >= D.minutesOf(times[k].start) && mins < D.minutesOf(times[k].end)) p = Number(k); });
    return FT.allStaff().map(function (s) {
      return { label: s.name, more: s.room + ' teacher staff timetable', hint: p ? (D.codeAt(s, day, p) ? 'Now: ' + D.codeAt(s, day, p) + ', ' + s.room : 'Free now') : s.room, run: function () { openPerson(s.name); } };
    });
  }
  function classes() {
    var seen = {};
    FT.dramaDisplayRows().concat(FT.artStaff()).forEach(function (s) {
      D.days.forEach(function (d) { var c = FT.staffDayCodes(s, d); Object.keys(c).forEach(function (p) { if (FT.slotKind(c[p]) === 'teaching') seen[c[p]] = true; }); });
    });
    return Object.keys(seen).sort().map(function (code) {
      return { label: code, more: 'class', hint: 'Class: ' + classTeachers(code).map(function (s) { return s.short; }).join(', '), run: function () { openClass(code); } };
    });
  }
  function library() {
    var ann = (D.data.announcements || []).filter(function (a) { return a.state !== 'archived'; }).map(function (a) { return { label: a.title, more: 'announcement', hint: 'Announcement, ' + a.state, run: go('fh_announcements.html?tab=' + a.state) }; });
    var tasks = (D.data.tasks || []).map(function (t) { return { label: t.title, more: 'task', hint: 'Task' + (t.dueDate ? ', ' + D.dayLabel(t.dueDate) : ''), run: function () { D.showTask(t.id); } }; });
    var events = D.upcoming(function () { return true; }).map(function (e) { return { label: e.title, more: 'calendar event', hint: D.shortDate(D.parseYmd(e.date)), run: function () { D.showDate(String(e.date).slice(0, 10)); } }; });
    var minutes = (D.data.meetings || []).map(function (m) { return { label: m.title || 'Department meeting', more: 'meeting minutes', hint: 'Minutes, ' + D.shortDate(D.parseYmd(m.meeting_date)), run: go('fh_department_meetings.html') }; });
    return actions().concat(pages(), people(), classes(), tasks, events, ann, minutes);
  }
  // "free tue 3", "who is free thursday p2", "free now"
  function whoIsFree(q) {
    var m = /^(?:who(?:['’]s| is)? )?free\b(.*)$/i.exec(q);
    if (!m) return null;
    var rest = m[1];
    var dayHit = /\b(mon|tue|wed|thu|fri)/i.exec(rest);
    var date = D.boardDate(true);
    if (dayHit) {
      var i = ['mon', 'tue', 'wed', 'thu', 'fri'].indexOf(dayHit[1].toLowerCase());
      date = D.addDays(D.mondayOf(date), i);
      if (D.ymd(date) < D.ymd(new Date())) date = D.addDays(date, 7);
    } else if (/tomorrow/i.test(rest)) date = D.nextSchoolDay(D.addDays(new Date(), 1)) || date;
    var pHit = /(?:^|\D)([1-7])\b/.exec(rest);
    var day = FT.dayNameFromDate(date);
    var me = D.myDay();
    var p = pHit ? Number(pHit[1]) : me.live && !dayHit ? me.nowP || me.nextP : 0;
    if (!p || p > FT.periodsForDay(day)) return { label: 'Free ' + day + '…', hint: 'Add a period, like “free ' + day.slice(0, 3).toLowerCase() + ' 3”', run: function () { D.showBoard(date); } };
    var names = FT.allStaff().filter(function (s) { return !D.codeAt(s, day, p); }).map(function (s) { return s.short; });
    return { label: names.length ? names.join(', ') : 'Nobody', hint: 'Free ' + day + ' period ' + p, run: function () { D.showBoard(date, p); } };
  }
  function find(q) {
    if (!q) return actions();
    var hits = C.search(library(), q, 9);
    var got = C.parseCapture(q.replace(/^(add|new task|task)[: ]+/i, ''), new Date());
    var asked = /^(add|new task|task)[: ]/i.test(q) || got.date || got.high;
    if (got.repeat) return [{ label: 'Add “' + got.title + '”', hint: 'My tasks, every ' + D.days[got.repeat - 1] + (got.high ? ', important' : ''), run: function () { D.addTask(q.replace(/^(add|new task|task)[: ]+/i, '')); } }].concat(hits);
    var tail = (got.date ? ', ' + D.dayLabel(got.date).replace(/^T/, 't') : '') + (got.high ? ', important' : '');
    var add = [
      { label: 'Add “' + got.title + '”', hint: 'My tasks' + tail, run: function () { D.addTask(q.replace(/^(add|new task|task)[: ]+/i, '')); } },
      { label: 'Add “' + got.title + '”', hint: 'School work' + tail, run: function () {
        var on = window.SchoolWorkHome.add(got.title, got.date, got.high);
        D.toast(on ? 'Added to School work, ' + D.dayLabel(on).replace(/^T/, 't') + '.' : 'That did not save in this browser.');
      } }
    ];
    if (got.date) add.push({ label: 'Add “' + got.title + '”', hint: 'My calendar, only you' + tail.replace(', important', ''), run: function () { D.saveEvent(null, { title: got.title, date: got.date, category: 'general' }); } });
    var free = whoIsFree(q);
    if (free) return [free].concat(hits, add);
    return asked || !hits.length ? add.concat(hits) : hits.concat(add);
  }
  function drawResults() {
    palette.querySelector('[role="listbox"]').innerHTML = results.map(function (r, i) {
      return '<li role="option" id="dbOpt' + i + '" data-i="' + i + '" aria-selected="' + (i === at) + '"><span>' + esc(r.label) + '</span><small>' + esc(r.hint || '') + '</small></li>';
    }).join('');
    palette.querySelector('input').setAttribute('aria-activedescendant', results.length ? 'dbOpt' + at : '');
    var on = palette.querySelector('[aria-selected="true"]');
    if (on) on.scrollIntoView({ block: 'nearest' });
  }
  function run(i) {
    var r = results[i];
    if (!r) return;
    palette.close();
    r.run();
  }
  function openPalette() {
    if (document.querySelector('dialog[open]')) return;
    palette.innerHTML = '<input type="text" role="combobox" aria-expanded="true" aria-controls="dbOptions" aria-autocomplete="list" aria-label="Search, or add anything" autocomplete="off" spellcheck="false" placeholder="Try “3draG”, “free tue 3” or “email office friday !”">' +
      '<ul role="listbox" id="dbOptions" aria-label="Results"></ul><p class="db-palette-foot"><span>Arrows to move, Enter to choose, Esc to close</span></p>';
    results = find('');
    at = 0;
    drawResults();
    palette.showModal();
    palette.querySelector('input').focus();
  }
  palette.addEventListener('input', function (e) { results = find(e.target.value.trim()); at = 0; drawResults(); });
  palette.addEventListener('keydown', function (e) {
    if (e.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      at = (at + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % (results.length || 1);
      drawResults();
    } else if (e.key === 'Enter') { e.preventDefault(); run(at); }
  });
  palette.addEventListener('click', function (e) {
    var li = e.target.closest('[data-i]');
    if (li) run(Number(li.getAttribute('data-i')));
  });
  document.addEventListener('keydown', function (e) {
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); }
  });
  if (/Mac|iP(ad|hone)/.test(navigator.platform)) $('dbSearchKey').textContent = '⌘K';

  $('dbSearch').addEventListener('click', openPalette);
  $('dbCoverOpen').addEventListener('click', function () { openCover(); });

  D.openPlan = openPlan;
  D.openDialog = openDialog;
  D.frame = frame;
  D.noForm = noForm;
  D.copy = copy;
  D.openCover = openCover;
  D.openBriefing = openBriefing;
  D.keep = keep;
  D.kept = kept;
  D.openPerson = openPerson;
  D.openClass = openClass;
  D.focusOn = focusOn;
  D.notify = notify;
  if (D.cover) D.renderBoard();
  D.renderNow();
})();
