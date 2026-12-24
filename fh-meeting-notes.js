/**
 * Meeting notes (fh_notes.html): the faculty head's private log of meetings.
 *
 * Every change is kept in this browser straight away and sent to the database a moment later
 * (meeting-notes-service.js). The browser copy goes once the database has it, so a dropped
 * connection in a meeting loses nothing. If the same note was changed on another device, both
 * versions are kept.
 *
 * Lines can be turned into announcements (the pop-out in fh-dashboard-notes.js) or tasks.
 */
(function () {
  'use strict';

  var S = window.MeetingNotes;
  var C = window.FHDashboardCore;
  var MONTHS = { month: 'long', year: 'numeric' };
  var SAVE_MS = 900;
  var RETRY_MS = 20000;
  var DELETED = ' deleted'; // a title is trimmed, so it can never start with a space

  var notes = {};      // id: note. Extra fields: dirty, isNew, seq, busy, tried
  var openId = '';
  var loaded = false;
  var problem = '';
  var prefix = '';     // browser storage key for this user
  var timers = {};
  var saves = 0;
  var refreshing = false;

  /* ---- Helpers, shared with the announcement pop-out as window.FHDash ---- */

  function $(id) { return document.getElementById(id); }
  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function pad(n) { return String(n).padStart(2, '0'); }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseYmd(s) { var p = String(s).slice(0, 10).split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); }
  function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function shortDate(d) { return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }); }
  function plural(n, word) { return n + ' ' + word + (n === 1 ? '' : 's'); }

  var events = [];
  function closed(d) {
    var iso = ymd(d);
    var terms = (window.SchoolWorkHome && window.SchoolWorkHome.TERMS) || [];
    if (d.getDay() === 0 || d.getDay() === 6 || (terms.length && !terms.some(function (t) { return iso >= t.start && iso <= t.end; }))) return true;
    return (events.length ? events : window.ACADEMIC_CALENDAR_DEFAULT_EVENTS || []).some(function (e) {
      return String(e.date).slice(0, 10) === iso && (/^(holiday|inset)$/i.test(e.category || '') || /^holiday\b/i.test(e.title || ''));
    });
  }
  function nextSchoolDay(from) {
    for (var i = 0; i < 90; i++) if (!closed(addDays(from, i))) return addDays(from, i);
    return null;
  }

  var dialog = $('dbDialog');
  var toastBox = $('dbToast');
  var toastTimer = null;
  var onClick = null;
  function toast(msg, undo) {
    (document.querySelector('dialog[open]') || document.body).appendChild(toastBox);
    toastBox.textContent = msg;
    if (undo) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = 'Undo';
      b.addEventListener('click', function () { toastBox.classList.remove('show'); undo(); });
      toastBox.appendChild(b);
    }
    toastBox.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastBox.classList.remove('show'); }, undo ? 7000 : 4200);
  }
  function frame(title, sub, body, foot) {
    return '<div class="db-dlg-head"><div><h2 id="dbDialogTitle">' + esc(title) + '</h2>' + (sub ? '<p>' + esc(sub) + '</p>' : '') + '</div>' +
      '<button type="button" class="db-btn db-btn-icon" data-close data-fk="close" aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>' +
      '<div class="db-dlg-body">' + body + '</div>' + (foot ? '<div class="db-dlg-foot">' + foot + '</div>' : '');
  }
  function openDialog(html, click, wide) {
    onClick = click || null;
    dialog.className = 'db-dialog' + (wide ? ' is-wide' : '');
    if (dialog.contains(toastBox)) document.body.appendChild(toastBox);
    dialog.innerHTML = html;
    if (!dialog.open) dialog.showModal();
  }
  dialog.addEventListener('click', function (e) {
    if (e.target === dialog || e.target.closest('[data-close]')) dialog.close();
    else if (onClick) onClick(e);
  });
  dialog.addEventListener('close', function () { document.body.appendChild(toastBox); });

  window.FHDash = {
    esc: esc, ymd: ymd, parseYmd: parseYmd, addDays: addDays, shortDate: shortDate, nextSchoolDay: nextSchoolDay,
    mondayOf: function (d) { return addDays(d, d.getDay() === 0 ? -6 : 1 - d.getDay()); },
    toast: toast, frame: frame, openDialog: openDialog, noForm: function () { dialog.onchange = null; dialog.onsubmit = null; },
    load: function () {}, loaded: function () {}
  };

  /* ---- Saving ---- */

  function newId() {
    if (window.crypto.randomUUID) return window.crypto.randomUUID();
    var b = window.crypto.getRandomValues(new Uint8Array(16));
    b[6] = b[6] & 15 | 64; b[8] = b[8] & 63 | 128;
    return Array.prototype.map.call(b, function (x, i) { return (i === 4 || i === 6 || i === 8 || i === 10 ? '-' : '') + (x + 256).toString(16).slice(1); }).join('');
  }
  function same(a, b) { return !!a && !!b && a.title === b.title && a.date === b.date && a.body === b.body && JSON.stringify(a.used) === JSON.stringify(b.used); }
  function copyOf(n) { return { id: n.id, title: n.title, date: n.date, body: n.body, used: n.used.slice(), deletedAt: n.deletedAt || '', createdAt: n.createdAt, updatedAt: n.updatedAt, isNew: !!n.isNew }; }
  function blank(n) { return n.prefilled || (!n.title.trim() && !n.body.trim()); }
  function keep(n) { try { localStorage.setItem(prefix + n.id, JSON.stringify(copyOf(n))); return true; } catch (e) { return false; } }
  function unkeep(id) { try { localStorage.removeItem(prefix + id); } catch (e) { /* storage blocked */ } }
  function keptNotes() {
    var out = [];
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k.indexOf(prefix) === 0) out.push(JSON.parse(localStorage.getItem(k)));
      }
    } catch (e) { /* storage blocked, or not ours */ }
    return out.filter(function (n) { return n && n.id && n.date; });
  }

  function changed(n) {
    n.prefilled = false;
    n.dirty = true;
    n.seq = (n.seq || 0) + 1;
    n.stored = keep(n);
    status();
    clearTimeout(timers[n.id]);
    timers[n.id] = setTimeout(function () { save(n.id); }, SAVE_MS);
  }
  function save(id) {
    var n = notes[id];
    if (!n || !n.dirty) return Promise.resolve(true);
    if (n.busy) return n.busy.then(function () { return save(id); });
    if (n.isNew && blank(n)) { status(); return Promise.resolve(true); }
    clearTimeout(timers[id]);
    var seq = n.seq;
    var sent = copyOf(n);
    n.busy = (n.isNew ? S.add(sent) : S.update(sent)).then(function (row) {
      saves++;
      n.isNew = false;
      n.updatedAt = row.updatedAt;
      n.createdAt = row.createdAt;
      n.problem = '';
      n.tried = null;
      if (n.seq === seq) { n.dirty = false; unkeep(id); } else keep(n);
      return true;
    }, function (err) {
      if (err.conflict || err.exists) return settle(n, sent).catch(function (e) { n.problem = e.message; return false; });
      n.problem = err.message;
      n.tried = sent;
      return false;
    }).then(function (ok) {
      n.busy = null;
      status();
      renderRows();
      return ok && notes[id] === n && n.dirty ? save(id) : ok;
    });
    status();
    return n.busy;
  }
  /* The database has a different version. If it is one of our own saves whose reply got lost, carry on from it. Otherwise keep both. */
  function settle(n, sent) {
    return S.get(n.id).then(function (row) {
      saves++;
      if (!row) { n.isNew = true; keep(n); return true; } // deleted for good elsewhere, but still being written here
      if (same(row, n.tried) || same(row, sent)) {
        n.isNew = false; n.updatedAt = row.updatedAt; n.tried = null; keep(n);
        return true;
      }
      var mine = copyOf(n);
      mine.id = newId();
      mine.title = ((mine.title || 'Untitled').slice(0, 170) + ' (second copy)');
      mine.isNew = true; mine.dirty = true; mine.seq = 1; mine.deletedAt = '';
      notes[mine.id] = mine;
      keep(mine);
      unkeep(n.id);
      notes[row.id] = row;
      if (openId === n.id) {
        openId = mine.id;
        history.replaceState(null, '', '#' + openId);
        if ($('mnName')) $('mnName').value = mine.title;
      }
      toast('This note was also changed on another device. Both versions are kept.');
      save(mine.id);
      return false;
    });
  }
  function flush() { return Promise.all(Object.keys(notes).filter(function (id) { return notes[id].dirty; }).map(save)); }

  function refresh() {
    if (refreshing) return Promise.resolve();
    refreshing = true;
    var before = saves;
    return S.list().then(function (rows) {
      refreshing = false;
      // Something saved while this was loading, so the answer may already be old.
      if (saves !== before) return refresh();
      var had = notes;
      var was = had[openId] && copyOf(had[openId]);
      notes = {};
      rows.forEach(function (r) { notes[r.id] = r; });
      Object.keys(had).forEach(function (id) { if (had[id].dirty || had[id].busy || had[id].prefilled || (had[id].isNew && id === openId)) notes[id] = had[id]; });
      problem = '';
      loaded = true;
      if (openId && !notes[openId]) { openId = ''; renderEdit(); }
      else if (openId && was && !same(was, notes[openId])) fill();
      renderRows();
      status();
    }, function (err) {
      refreshing = false;
      problem = err.message;
      loaded = true;
      renderRows();
    });
  }

  /* ---- The list ---- */

  function sorted() {
    return Object.keys(notes).map(function (id) { return notes[id]; }).filter(function (n) { return !(n.isNew && blank(n)); })
      .sort(function (a, b) { return b.date.localeCompare(a.date) || String(b.createdAt || '9').localeCompare(String(a.createdAt || '9')); });
  }
  function titles() {
    var count = {};
    sorted().forEach(function (n) { var t = n.title.trim(); if (t && !n.deletedAt) count[t] = (count[t] || 0) + 1; });
    return count;
  }
  function renderFilter() {
    var el = $('mnFilter');
    var now = el.value;
    var count = titles();
    var gone = sorted().filter(function (n) { return n.deletedAt; }).length;
    var html = '<option value="">All meetings</option>' + Object.keys(count).sort().map(function (t) { return '<option value="' + esc(t) + '">' + esc(t) + ' (' + count[t] + ')</option>'; }).join('') +
      (gone ? '<option value="' + DELETED + '">Deleted (' + gone + ')</option>' : '');
    if (el.innerHTML !== html) el.innerHTML = html;
    el.value = now;
    if (el.selectedIndex < 0) el.value = '';
  }
  function renderRows() {
    renderFilter();
    var el = $('mnRows');
    var want = $('mnFilter').value;
    var words = $('mnSearch').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    var list = sorted().filter(function (n) {
      if (want === DELETED ? !n.deletedAt : n.deletedAt || (want && n.title.trim() !== want)) return false;
      var text = (n.title + ' ' + n.body + ' ' + shortDate(parseYmd(n.date))).toLowerCase();
      return words.every(function (w) { return text.indexOf(w) !== -1; });
    });
    var month = '';
    var html = list.map(function (n) {
      var m = parseYmd(n.date).toLocaleDateString('en-GB', MONTHS);
      var head = m === month ? '' : (month ? '</ul>' : '') + '<h2>' + esc(m) + '</h2><ul>';
      month = m;
      var bit = n.body.replace(/\s+/g, ' ').trim();
      var hit = words.length ? bit.toLowerCase().indexOf(words[0]) : 0;
      if (hit > 60) bit = '…' + bit.slice(hit - 30);
      return head + '<li><button type="button" class="mn-row" data-open="' + n.id + '"' + (n.id === openId ? ' aria-current="true"' : '') + '><b>' + esc(n.title.trim() || 'Untitled') + '</b>' +
        '<time datetime="' + n.date + '">' + esc(shortDate(parseYmd(n.date))) + '</time>' + (bit ? '<span>' + esc(bit.slice(0, 160)) + '</span>' : '') + '</button>' +
        (n.deletedAt ? '<div class="mn-gone"><button type="button" class="db-btn db-btn-sm" data-restore="' + n.id + '">Restore</button><button type="button" class="db-btn db-btn-sm" data-erase="' + n.id + '">Delete for good</button></div>' : '') + '</li>';
    }).join('') + (month ? '</ul>' : '');
    var on = el.contains(document.activeElement) && document.activeElement.getAttribute('data-open');
    var top = el.scrollTop;
    el.innerHTML = (problem ? '<p class="db-note">' + esc(problem) + ' <button type="button" class="db-link-btn" data-again>Try again</button></p>' : '') +
      (html || (problem ? '' : '<p class="db-note">' + (!loaded ? 'Loading your notes…' : words.length || want ? 'No notes match.' : 'No notes yet.') + '</p>'));
    el.scrollTop = top;
    var back = on && el.querySelector('[data-open="' + on + '"]');
    if (back) back.focus({ preventScroll: true });
  }

  /* ---- The note ---- */

  function open(id) {
    var from = notes[openId];
    if (from && from.isNew && blank(from) && id !== openId) { delete notes[openId]; unkeep(from.id); }
    else if (from) save(openId);
    openId = id;
    try { history.replaceState(null, '', id && !(notes[id].isNew && blank(notes[id])) ? '#' + id : location.pathname + location.search.replace(/[?&]new=1/, '')); } catch (e) { /* not allowed in a frame */ }
    renderRows();
    renderEdit();
  }
  function create() {
    var n = { id: newId(), title: '', date: ymd(new Date()), body: '', used: [], deletedAt: '', isNew: true, seq: 0 };
    notes[n.id] = n;
    $('mnSearch').value = '';
    $('mnFilter').value = '';
    open(n.id);
    $('mnName').focus();
  }
  // The Head Hub timetable passes just the meeting date, never note text.
  function openPT(date) {
    var existing = sorted().find(function (n) {
      return !n.deletedAt && n.date === date && n.title.trim().toLowerCase() === 'pt meeting';
    });
    if (existing) open(existing.id);
    else {
      create();
      // Pre-fill the form. Nothing is stored until the first edit.
      notes[openId].title = 'PT meeting';
      notes[openId].date = date;
      notes[openId].prefilled = true;
      fill();
    }
    $('mnBody').focus();
  }
  function lastTime(n) {
    var t = n.title.trim().toLowerCase();
    return t ? sorted().filter(function (x) { return x.id !== n.id && !x.deletedAt && x.title.trim().toLowerCase() === t && x.date <= n.date; })[0] : null;
  }
  function renderSub() {
    var n = notes[openId];
    var el = $('mnUsual');
    if (!n || !el) return;
    var last = lastTime(n);
    var count = titles();
    var usual = n.title.trim() ? [] : Object.keys(count).sort(function (a, b) { return count[b] - count[a]; }).slice(0, 4);
    el.innerHTML = usual.map(function (t) { return '<button type="button" class="db-btn db-btn-sm" data-title="' + esc(t) + '">' + esc(t) + '</button>'; }).join('') +
      (last ? '<button type="button" class="db-btn db-btn-sm" data-open="' + last.id + '">Last time, ' + esc(shortDate(parseYmd(last.date))) + '</button>' : '');
  }
  function renderEdit() {
    var n = notes[openId];
    $('mnPage').classList.toggle('is-open', !!n);
    if (!n) {
      $('mnEdit').innerHTML = '<div class="mn-empty"><p>Pick a note to read it, or start a new one for the meeting you’re in. Only you can see them.</p></div>';
      return;
    }
    var gone = n.deletedAt ? ' disabled' : '';
    $('mnEdit').innerHTML = '<div class="db-card-head"><button type="button" class="db-btn db-btn-well mn-back" data-back>All notes</button><p class="mn-status" id="mnStatus" role="status"></p>' +
      '<button type="button" class="db-link" data-copy>Copy</button><button type="button" class="db-link" data-delete' + gone + '>Delete</button></div>' +
      '<div class="mn-top"><input type="text" id="mnName" maxlength="200" placeholder="Meeting title" aria-label="Meeting title" autocomplete="off"' + gone + '><input type="date" id="mnDate" aria-label="Meeting date"' + gone + '></div>' +
      '<div class="mn-sub"><button type="button" class="db-btn db-btn-sm" data-mark="- "' + gone + '>Bullet</button><button type="button" class="db-btn db-btn-sm" data-mark="Action: "' + gone + '>Action</button><span id="mnUsual" class="db-chips"></span>' +
      '<span class="mn-gap"><button type="button" class="db-btn db-btn-sm" data-pick="task"' + gone + '>Add to my tasks</button><button type="button" class="db-btn db-btn-sm db-btn-primary" data-pick="announcement"' + gone + '>Make announcements</button></span></div>' +
      '<textarea class="mn-body" id="mnBody" maxlength="100000" placeholder="Write your notes here. They save as you go." aria-label="Notes"' + (gone ? ' readonly' : '') + '></textarea>';
    fill();
    status();
  }
  function fill() {
    var n = notes[openId];
    if (!n || !$('mnName')) return;
    $('mnName').value = n.title;
    $('mnDate').value = n.date;
    if ($('mnBody').value !== n.body) $('mnBody').value = n.body;
    renderSub();
  }
  function status() {
    var n = notes[openId];
    var el = $('mnStatus');
    if (!n || !el) return;
    var bad = n.dirty && n.problem;
    var text = n.deletedAt ? 'Deleted. Restore it from the list to change it.' : n.isNew && blank(n) ? 'Only you can see this' : !n.dirty ? 'Saved'
      : bad ? n.problem + (n.stored ? ' Kept on this device and still trying.' : ' Copy it somewhere safe before you leave this page.') : 'Saving…';
    if (el.textContent !== text) el.textContent = text;
    el.classList.toggle('is-bad', !!bad);
  }

  /* Typing goes through insertText so the device's own undo still works. */
  function type(box, text) { if (!document.execCommand('insertText', false, text)) { box.setRangeText(text, box.selectionStart, box.selectionEnd, 'end'); box.dispatchEvent(new Event('input', { bubbles: true })); } }
  function lineStart(box) { return box.value.lastIndexOf('\n', box.selectionStart - 1) + 1; }
  function mark(text) {
    var box = $('mnBody');
    box.focus();
    var at = box.selectionStart;
    var start = lineStart(box);
    var had = /^(?:- |Action: )/.exec(box.value.slice(start));
    box.setSelectionRange(start, start + (had ? had[0].length : 0));
    if (had && had[0] === text) document.execCommand('delete');
    else type(box, text);
    var end = Math.max(start, at + (had && had[0] === text ? -text.length : text.length - (had ? had[0].length : 0)));
    box.setSelectionRange(end, end);
  }
  function bodyKey(e) {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    var box = e.target;
    var start = lineStart(box);
    var m = /^(\s*[-•*] )(.*)$/.exec(box.value.slice(start, box.selectionStart));
    if (!m) return;
    e.preventDefault();
    // Enter on an empty bullet ends the list.
    if (!m[2].trim()) { box.setSelectionRange(start, box.selectionStart); document.execCommand('delete'); }
    else type(box, '\n' + m[1]);
  }

  /* ---- Turning lines into announcements or tasks ---- */

  function clean(line) { return line.replace(/^\s*(?:[-•*]|\d+[.)])\s+/, '').replace(/^\s*action\s*:\s*/i, '').trim(); }
  function pick(as) {
    var n = notes[openId];
    var box = $('mnBody');
    var a = box.selectionStart, b = box.selectionEnd, at = 0;
    var lines = n.body.split('\n').map(function (raw) {
      var from = at;
      at += raw.length + 1;
      return { text: clean(raw), action: /^\s*(?:[-•*]\s+)?action\s*:/i.test(raw), chosen: a < b && from < b && from + raw.length > a };
    }).filter(function (l) { return l.text; });
    if (!lines.length) { toast('Write some notes first.'); return; }
    var some = lines.some(function (l) { return l.chosen; });
    var isTask = as === 'task';
    lines.forEach(function (l) {
      l.done = n.used.some(function (u) { return u.as === as && u.text === l.text; });
      l.on = some ? l.chosen : isTask && l.action && !l.done;
    });
    openDialog(frame(isTask ? 'Add to my tasks' : 'What should staff hear?', isTask ? 'Each line you tick becomes a task.' : 'Tick only what’s fine to share. You check the wording next.',
      '<ul class="db-list db-choose mn-pick">' + lines.map(function (l, i) {
        return '<li><label><input type="checkbox" value="' + i + '"' + (l.on ? ' checked' : '') + '><span>' + esc(l.text) + '</span>' + (l.done ? '<small>' + (isTask ? 'Already a task' : 'Used before') + '</small>' : '') + '</label></li>';
      }).join('') + '</ul>', '<button type="button" class="db-btn" data-close>Cancel</button><button type="button" class="db-btn db-btn-primary" data-go></button>'),
    function (e) {
      var go = e.target.closest('[data-go]');
      if (!go) return;
      go.disabled = true;
      var texts = lines.filter(function (l) { return l.on; }).map(function (l) { return l.text; });
      (isTask ? toTasks(n, texts) : toAnnouncements(n, texts)).then(function (count) {
        // The list may have reloaded while this was open, so mark the note as it is now.
        n = notes[n.id] || n;
        texts.slice(0, count).forEach(function (t) { if (!n.used.some(function (u) { return u.as === as && u.text === t; })) n.used = n.used.concat({ text: t, as: as }); });
        if (count) changed(n);
        if (count < texts.length) go.disabled = false;
      });
    }, true);
    function label() {
      var go = dialog.querySelector('[data-go]');
      if (!go) return;
      var c = lines.filter(function (l) { return l.on; }).length;
      go.disabled = !c;
      go.textContent = isTask ? 'Add ' + (c === 1 ? 'task' : c ? c + ' tasks' : 'tasks') : 'Write ' + (c === 1 ? 'announcement' : c ? c + ' announcements' : 'announcements');
    }
    dialog.onsubmit = null;
    dialog.onchange = function (e) { lines[e.target.value].on = e.target.checked; label(); };
    label();
  }
  /* Days are worked out from the date of the meeting, so "tomorrow" in last week's note is still right. */
  function toAnnouncements(n, texts) {
    return window.FHDash.writeNotes(texts.map(function (t) { return window.AnnouncementWriter.fullDates(t, parseYmd(n.date)).slice(0, window.AnnouncementNotes.MAX_TEXT); }));
  }
  function toTasks(n, texts) {
    var T = window.TeacherTasksService;
    var done = 0;
    return window.supabase.auth.getSession().then(function (r) {
      var s = r && r.data && r.data.session;
      if (!s) throw new Error('Sign in again to use your tasks.');
      return window.supabase.from('pupil_data').select('data').eq('user_id', s.user.id).eq('data_type', T.DATA_KEY).maybeSingle();
    }).then(function (res) {
      if (res.error) throw new Error('Your tasks could not be read. Nothing was changed.');
      return T.load().then(function (st) {
        // The whole list is saved at once, so never save over one that didn't load.
        var stored = res.data && res.data.data && res.data.data.tasks;
        if (stored && stored.length && !st.tasks.length) throw new Error('Your tasks could not be read. Nothing was changed.');
      });
    }).then(function () {
      return texts.reduce(function (chain, t) {
        return chain.then(function () {
          var g = C.parseCapture(t, parseYmd(n.date));
          return T.addTask('todo', { title: (g.title || t).slice(0, 200), dueDate: g.date || null, priority: g.high ? 'high' : 'normal' });
        }).then(function () { done++; });
      }, Promise.resolve());
    }).then(function () {
      dialog.close();
      toast(plural(done, 'task') + ' added to My tasks.');
      return done;
    }, function (err) { toast((err && err.message) || 'That didn’t save. Try again.'); return done; });
  }

  /* ---- Delete, restore ---- */

  function setDeleted(id, gone) {
    return save(id).then(function (ok) {
      var n = notes[id];
      if (!n) return;
      if (!ok || n.dirty) { toast('This note hasn’t saved yet, so it can’t be ' + (gone ? 'deleted' : 'restored') + '. Try again in a moment.'); return; }
      return S.setDeleted(n, gone).then(function (row) {
        saves++;
        notes[id] = row;
        if (gone && openId === id) open(''); else { renderRows(); if (openId === id) renderEdit(); }
        if (gone) toast('Note deleted.', function () { setDeleted(id, false).then(function () { if (notes[id] && !notes[id].deletedAt) open(id); }); });
        else toast('Note restored.');
      });
    }).catch(function (err) { toast(err.message); refresh(); });
  }
  function erase(id) {
    var n = notes[id];
    if (!window.confirm('Delete “' + (n.title || 'Untitled') + '”, ' + shortDate(parseYmd(n.date)) + ', for good? This can’t be undone.')) return;
    S.erase(id).then(function () { saves++; if (openId === id) open(''); delete notes[id]; renderRows(); toast('Deleted for good.'); }, function (err) { toast(err.message); });
  }

  /* ---- Wiring ---- */

  $('mnNew').addEventListener('click', create);
  $('mnSearch').addEventListener('input', renderRows);
  $('mnFilter').addEventListener('change', renderRows);
  $('mnRows').addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-open')) open(b.getAttribute('data-open'));
    else if (b.hasAttribute('data-restore')) setDeleted(b.getAttribute('data-restore'), false);
    else if (b.hasAttribute('data-erase')) erase(b.getAttribute('data-erase'));
    else refresh();
  });
  var edit = $('mnEdit');
  edit.addEventListener('input', function (e) {
    var n = notes[openId];
    if (!n || n.deletedAt) return;
    if (e.target.id === 'mnName') { n.title = e.target.value; renderSub(); }
    else if (e.target.id === 'mnDate') { if (!e.target.value) return; n.date = e.target.value; renderSub(); }
    else if (e.target.id === 'mnBody') n.body = e.target.value;
    else return;
    changed(n);
  });
  edit.addEventListener('keydown', function (e) {
    if (e.target.id === 'mnBody') bodyKey(e);
    else if (e.target.id === 'mnName' && e.key === 'Enter' && !e.isComposing) { e.preventDefault(); $('mnBody').focus(); }
  });
  // Buttons keep the text selection, and the keyboard up on an iPad.
  edit.addEventListener('mousedown', function (e) { if (e.target.closest('[data-mark],[data-pick]')) e.preventDefault(); });
  edit.addEventListener('click', function (e) {
    var b = e.target.closest('button');
    var n = notes[openId];
    if (!b || !n) return;
    if (b.hasAttribute('data-mark')) mark(b.getAttribute('data-mark'));
    else if (b.hasAttribute('data-pick')) pick(b.getAttribute('data-pick'));
    else if (b.hasAttribute('data-open')) open(b.getAttribute('data-open'));
    else if (b.hasAttribute('data-back')) open('');
    else if (b.hasAttribute('data-title')) { n.title = b.getAttribute('data-title'); changed(n); fill(); $('mnBody').focus(); }
    else if (b.hasAttribute('data-delete')) { if (n.isNew && blank(n)) open(''); else setDeleted(openId, true); }
    else if (b.hasAttribute('data-copy')) {
      navigator.clipboard.writeText((n.title || 'Untitled') + '\n' + parseYmd(n.date).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) + '\n\n' + n.body)
        .then(function () { toast('Note copied.'); }, function () { toast('Your browser blocked copying. Select the text instead.'); });
    }
  });

  // The menu sits above the page on small screens and beside it on wide ones.
  function fit() {
    var page = $('mnPage');
    page.style.setProperty('--mn-top', Math.max(0, Math.round(page.getBoundingClientRect().top + window.scrollY)) + 'px');
    // With the on-screen keyboard up, end the page where the keyboard starts.
    var v = window.visualViewport;
    if (v && v.scale === 1 && v.height < window.innerHeight - 100) page.style.setProperty('--mn-vh', Math.round(v.height) + 'px');
    else page.style.removeProperty('--mn-vh');
  }
  window.addEventListener('resize', fit);
  window.addEventListener('load', fit);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', fit);

  function start() {
    fit();
    S.user().then(function (id) {
      prefix = 'fh-meeting-note:' + id + ':';
      $('mnNew').disabled = false;
      keptNotes().forEach(function (n) { n.dirty = true; n.seq = 1; n.stored = true; n.used = n.used || []; notes[n.id] = n; });
      if (Object.keys(notes).length) renderRows();
      return refresh();
    }, function (err) { problem = err.message; loaded = true; renderRows(); }).then(function () {
      var id = location.hash.slice(1);
      if (/^pt-\d{4}-\d{2}-\d{2}$/.test(id) && ymd(parseYmd(id.slice(3))) === id.slice(3)) openPT(id.slice(3));
      else if (/[?&]new=1\b/.test(location.search)) create();
      else if (id && notes[id] && !openId) open(id);
      flush();
    });
    window.DataService.getSharedCalendarEvents().then(function (e) { events = e || []; }, function () { /* the default calendar still gives the dates */ });
    setInterval(flush, RETRY_MS);
    window.addEventListener('online', function () { flush().then(refresh); });
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') flush();
      else flush().then(refresh);
    });
  }
  renderEdit();
  if (window.__authReady) start();
  else window.addEventListener('auth-guard-ready', start, { once: true });
})();
