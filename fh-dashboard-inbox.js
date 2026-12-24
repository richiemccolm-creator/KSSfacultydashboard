/* Leadership dashboard: notifications, and adding to the calendar.
   Needs fh-dashboard.js and fh-dashboard-tools.js first. */
(function () {
  'use strict';
  var D = window.FHDash;
  if (!D || !D.openDialog) return;
  var esc = D.esc;
  function $(id) { return document.getElementById(id); }
  function btn(attrs, label, main) { return '<button type="button" class="db-btn db-btn-sm' + (main ? ' db-btn-primary' : '') + '" ' + attrs + '>' + label + '</button>'; }

  /* ---- Notifications ----
     Calendar requests, post-its, replies to my post-its, unread chats and new shared dates.
     Each source loads by itself, so one failing never hides the others. */

  var POLL_MS = 2 * 60000;
  var NEW_DATE_DAYS = 14;
  var lastPoll = 0;
  var polling = null;
  var seenIds = null;
  var listOpen = false;
  var seenObserver = null;

  function loadNotes() {
    if (polling) return polling;
    lastPoll = Date.now();
    var P = window.StaffPostits;
    var cr = window.CalendarRequestService;
    function into(key, fn) { return D.safe(fn).then(function (v) { D.data[key] = v === undefined ? null : v; }); }
    polling = Promise.all([
      into('requests', function () { return cr.listPendingForReview(); }).then(function () {
        var list = D.data.requests;
        if (!list || !list.length) return null;
        return D.safe(function () { return cr.getRequesterProfiles(list.map(function (r) { return r.requester_id; })); }).then(function (p) { D.data.requesters = p || {}; });
      }),
      into('postits', function () { return P.inbox(); }),
      into('reactions', function () { return P.newReactions(); }),
      into('chats', function () { return window.StaffChat.list(); }),
      into('reads', function () { return window.DataService.getNotificationReads(); })
    ]).then(function () { polling = null; });
    return polling;
  }

  function when(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return '';
    var day = D.ymd(d);
    return day === D.ymd(new Date()) ? d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : D.dayLabel(day);
  }
  function newDates() {
    var read = {};
    (D.data.reads || []).forEach(function (r) { if (r.item_type === 'calendar_event') read[r.item_id] = true; });
    var today = D.ymd(new Date());
    var since = D.addDays(new Date(), -NEW_DATE_DAYS).getTime();
    return (D.data.events || []).filter(function (e) {
      return e.id && !read[e.id] && String(e.date).slice(0, 10) >= today && new Date(e.created_at).getTime() >= since;
    });
  }
  function notes() {
    var out = [];
    (D.data.requests || []).forEach(function (r) {
      var who = (D.data.requesters || {})[r.requester_id] || 'A member of staff';
      out.push({ id: 'r' + r.id, kind: 'request', tag: 'Calendar request', title: r.title, text: who + ', ' + D.dayLabel(r.date) + (r.end_date && r.end_date !== r.date ? ' to ' + D.dayLabel(r.end_date) : ''),
        acts: btn('data-approve="' + esc(r.id) + '"', 'Approve', true) + btn('data-decline="' + esc(r.id) + '"', 'Decline'), say: 'New calendar request from ' + who });
    });
    (D.data.postits || []).forEach(function (n) {
      out.push({ id: 'p' + n.id, kind: 'postit is-' + n.color, tag: 'Post-it from ' + n.senderName + ', ' + when(n.createdAt), title: n.body, text: '',
        acts: btn('data-got="' + esc(n.id) + '"', 'Got it') + (window.StaffPostits.reactionsReady() ? btn('data-like="' + esc(n.id) + '" aria-pressed="' + !!n.reaction + '"', n.reaction ? 'Liked' : 'Like') : ''), say: 'New post-it from ' + n.senderName });
    });
    (D.data.chats || []).filter(function (c) { return c.unread; }).forEach(function (c) {
      out.push({ id: 'c' + c.id + c.lastMessageAt, kind: 'chat', tag: D.plural(c.unread, 'new message') + ', ' + when(c.lastMessageAt), title: c.title, text: (c.kind === 'group' && c.lastSenderName ? c.lastSenderName + ': ' : '') + c.lastBody,
        acts: '<a class="db-btn db-btn-sm" href="faculty-hub.html?chat=' + encodeURIComponent(c.id) + '">Open chat</a>', say: 'New message in ' + c.title });
    });
    (D.data.reactions || []).forEach(function (n) {
      out.push({ id: 'l' + n.id, kind: 'reply', tag: 'Your post-it', title: 'They ' + (n.reaction === 'love' ? 'loved' : 'liked') + ' it', text: n.body, acts: btn('data-clear="' + esc(n.id) + '"', 'Clear') });
    });
    var dates = newDates();
    if (dates.length) {
      out.push({ id: 'd' + dates.map(function (e) { return e.id; }).join(), kind: 'dates', tag: 'Everyone’s calendar', title: D.plural(dates.length, 'new date'),
        text: dates.slice(0, 3).map(function (e) { return e.title + ', ' + D.shortDate(D.parseYmd(e.date)); }).join('; ') + (dates.length > 3 ? ' and ' + (dates.length - 3) + ' more' : ''),
        acts: btn('data-dates-read', 'Clear') });
    }
    return out;
  }
  function cards(list) {
    return '<ul class="db-notes-list">' + list.map(function (n) {
      return '<li class="db-nt is-' + n.kind + '"><div class="db-nt-tag">' + esc(n.tag) + '</div><div class="db-nt-title" title="' + esc(n.title) + '">' + esc(n.title) + '</div>' +
        (n.text ? '<div class="db-nt-text" title="' + esc(n.text) + '">' + esc(n.text) + '</div>' : '') + '<div class="db-nt-acts">' + n.acts + '</div></li>';
    }).join('') + '</ul>';
  }

  function drawNotes() {
    if (D.data.requests === undefined) return;
    var list = notes();
    var box = $('dbNotes');
    var old = box.querySelector('.db-notes-list');
    var left = old ? old.scrollLeft : 0;
    box.hidden = !list.length;
    D.paint(box, list.length ? '<h2 id="dbNotesTitle">Notifications <span class="db-count">' + list.length + '</span></h2>' + cards(list) : '<h2 id="dbNotesTitle">Notifications</h2>');
    if (D.desk) D.desk.refreshInbox();
    if (list.length) box.querySelector('.db-notes-list').scrollLeft = left;
    $('dbBellCount').hidden = !list.length;
    $('dbBellCount').textContent = list.length > 9 ? '9+' : list.length;
    $('dbBell').setAttribute('aria-label', 'Notifications, ' + (list.length || 'none'));
    if (listOpen && $('dbDialog').open) drawList();

    // Say when something arrives while the page is open, but never over the big screen.
    var fresh = seenIds ? list.filter(function (n) { return n.say && !seenIds[n.id]; }) : [];
    seenIds = seenIds || {};
    list.forEach(function (n) { seenIds[n.id] = true; });
    if (fresh.length && !$('dbWall').open) {
      var msg = fresh.length === 1 ? fresh[0].say : D.plural(fresh.length, 'new notification');
      D.toast(msg + '.');
      D.notify(msg, 'Open the dashboard to see it.');
    }
    if (D.useDesk) watchVisiblePostits();
    else markSeen();
  }
  // Tells the sender it has been on my screen, the same as the staff hub does.
  function markSeen(visible) {
    if (document.visibilityState === 'hidden' || $('dbWall').open) return;
    var ids = (D.data.postits || []).filter(function (n) { return !n.seenAt && (!visible || visible.has(n.id)); }).map(function (n) { n.seenAt = new Date().toISOString(); return n.id; });
    if (ids.length) window.StaffPostits.markSeen(ids).catch(function () { /* tried again on the next load */ });
  }

  // The desk has hidden tabs, filters and a scrolling inbox. Loading a card
  // there is not evidence that it has been seen.
  function watchVisiblePostits() {
    if (seenObserver) seenObserver.disconnect();
    if (!D.desk || !window.IntersectionObserver || document.hidden) return;
    if (document.querySelector('dialog[open]') && !($('dbDialog').open && listOpen)) return;
    var root = $('dbDialog').open ? $('dbDialog') : $('dbNotes');
    seenObserver = new IntersectionObserver(function (entries, observer) {
      if (observer !== seenObserver || document.querySelector('dialog[open]') && root === $('dbNotes')) return;
      var ids = new Set();
      entries.forEach(function (entry) {
        if (!entry.target.isConnected || entry.intersectionRatio < 0.5) return;
        var button = entry.target.querySelector('[data-got]');
        if (button) ids.add(button.dataset.got);
      });
      if (ids.size) markSeen(ids);
    }, { threshold: 0.5 });
    root.querySelectorAll('.is-postit').forEach(function (row) { seenObserver.observe(row); });
  }
  if (D.useDesk) {
    D.watchVisiblePostits = watchVisiblePostits;
    document.addEventListener('visibilitychange', watchVisiblePostits);
    document.addEventListener('close', watchVisiblePostits, true);
  }

  function drawList() {
    var list = notes();
    D.noForm();
    D.openDialog(D.frame('Notifications', list.length ? '' : 'Calendar requests, post-its, chat messages and new dates show here.',
      list.length ? cards(list) : '<div class="db-clear is-some"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 13l4 4L19 7"/></svg>Nothing new</div>',
      '<a class="db-btn" href="faculty-hub.html">Send a post-it from the staff hub</a>'), act);
    listOpen = true;
    if (D.useDesk) watchVisiblePostits();
  }
  $('dbDialog').addEventListener('close', function () { listOpen = false; });
  $('dbBell').addEventListener('click', drawList);

  function act(e) {
    var b = e.target.closest('button');
    if (!b) return;
    var P = window.StaffPostits;
    var get = function (k) { return b.getAttribute('data-' + k); };
    var job, done, then;
    function drop(key, id) { return function () { D.data[key] = (D.data[key] || []).filter(function (x) { return x.id !== id; }); }; }
    if (b.hasAttribute('data-approve')) {
      job = function () { return window.CalendarRequestService.approveRequest(get('approve')); };
      done = 'Approved. It’s on everyone’s calendar.';
      then = drop('requests', get('approve'));
    } else if (b.hasAttribute('data-decline')) {
      var reason = window.prompt('Reason for declining (optional, shown to the teacher):', '');
      if (reason === null) return;
      job = function () { return window.CalendarRequestService.rejectRequest(get('decline'), reason); };
      done = 'Request declined.';
      then = drop('requests', get('decline'));
    } else if (b.hasAttribute('data-got')) {
      job = function () { return P.dismiss(get('got')); };
      then = drop('postits', get('got'));
    } else if (b.hasAttribute('data-like')) {
      var note = D.data.postits.filter(function (n) { return n.id === get('like'); })[0];
      var next = note.reaction ? '' : 'like';
      job = function () { return P.react(note.id, next); };
      then = function () { note.reaction = next; };
    } else if (b.hasAttribute('data-clear')) {
      job = function () { return P.clearReactions([get('clear')]); };
      then = drop('reactions', get('clear'));
    } else if (b.hasAttribute('data-dates-read')) {
      var items = newDates().map(function (x) { return { item_type: 'calendar_event', item_id: x.id }; });
      job = function () { return window.DataService.markNotificationsRead(items); };
      then = function () { D.data.reads = (D.data.reads || []).concat(items); };
    } else return;

    var all = b.closest('li').querySelectorAll('button');
    all.forEach(function (x) { x.disabled = true; });
    job().then(function () {
      then();
      drawNotes();
      if (done) D.toast(done);
      return b.hasAttribute('data-approve') ? D.loadCalendar() : null;
    }).catch(function (err) {
      all.forEach(function (x) { x.disabled = false; });
      D.toast((err && err.message) || 'That didn’t work. Try again.');
    });
  }
  // The row keeps each one short; a click anywhere on it opens the full text.
  $('dbNotes').addEventListener('click', function (e) {
    if (e.target.closest('button,a')) act(e);
    else if (e.target.closest('.db-nt')) drawList();
  });

  function poll() {
    if (document.visibilityState === 'hidden' || !lastPoll || Date.now() - lastPoll < POLL_MS) return;
    loadNotes().then(function () { drawNotes(); D.renderTodo(); });
  }
  setInterval(poll, 15000);
  document.addEventListener('visibilitychange', poll);

  /* ---- Add to, or change, the calendar ----
     An entry is only the user's unless they tick the box. */

  var KINDS = [['general', 'Event'], ['meeting', 'Meeting'], ['deadline', 'Deadline'], ['reporting', 'Reports'], ['assessment', 'Assessment'], ['exam', 'Exam'], ['training', 'Training'], ['cpd', 'CPD']];
  var OTHER = { inset: 'In-service day', holiday: 'Holiday', 'faculty-deadline': 'Faculty deadline' };

  function saveEvent(before, after, said) {
    var shared = after && after.source === 'shared';
    return window.DataService.changeCalendarEvent(before, after).then(function () {
      D.toast(said || (shared ? 'Saved for everyone.' : 'Saved to your calendar. Only you can see it.'));
      return D.loadCalendar();
    }).then(function () { return true; }, function (err) {
      D.toast((err && err.message) || 'That didn’t save. Try again.');
      return false;
    });
  }
  function openEvent(ev, iso) {
    var was = ev || { title: '', date: iso || D.ymd(new Date()), category: 'general', description: '' };
    var kinds = KINDS.concat(OTHER[was.category] ? [[was.category, OTHER[was.category]]] : []);
    var isShared = was.source === 'shared';
    function label(on) { return on ? 'Save for everyone' : ev ? 'Save for me' : 'Add for me'; }
    D.noForm();
    D.openDialog(D.frame(ev ? 'Change this entry' : 'Add to calendar', ev ? (isShared ? 'On everyone’s calendar now.' : 'Only you can see this.') : '',
      (VisitLink.href(was) ? '<a class="db-btn" href="' + esc(VisitLink.href(was)) + '">Open observation form</a>' : '') +
      '<form class="db-event" id="dbEventForm">' +
      '<label>What<input type="text" name="title" maxlength="160" required autocomplete="off" value="' + esc(was.title) + '"></label>' +
      '<div class="db-event-two"><label>Date<input type="date" name="date" required value="' + esc(String(was.date).slice(0, 10)) + '"></label>' +
      '<label>Type<select name="category">' + kinds.map(function (k) { return '<option value="' + k[0] + '"' + (k[0] === was.category ? ' selected' : '') + '>' + k[1] + '</option>'; }).join('') + '</select></label></div>' +
      '<label>Details, if you need them<textarea name="description" rows="2">' + esc(was.description || '') + '</textarea></label>' +
      '<label class="db-event-share"><input type="checkbox" name="share"' + (isShared ? ' checked' : '') + '><span><b>Show this to everyone</b>Leave it off and only you can see it.</span></label></form>',
      (ev ? '<button type="button" class="db-btn" data-remove>Delete</button>' : '<button type="button" class="db-btn" data-close>Cancel</button>') +
      '<button type="submit" form="dbEventForm" class="db-btn db-btn-primary" id="dbEventSave">' + label(isShared) + '</button>'),
    function (e) {
      var rid = e.target.closest('[data-remove]');
      if (!rid || !window.confirm(isShared ? 'Delete “' + was.title + '” for everyone?' : 'Delete “' + was.title + '”?')) return;
      rid.disabled = true;
      saveEvent(was, null, isShared ? 'Deleted for everyone.' : 'Deleted.').then(function (ok) { if (ok) $('dbDialog').close(); else rid.disabled = false; });
    });
    var form = $('dbEventForm');
    if (!ev) form.elements.title.focus();
    $('dbDialog').onchange = function (e) { if (e.target.name === 'share') $('dbEventSave').textContent = label(e.target.checked); };
    $('dbDialog').onsubmit = function (e) {
      e.preventDefault();
      var f = form.elements;
      var save = $('dbEventSave');
      if (save.disabled) return;
      save.disabled = true;
      saveEvent(ev || null, { title: f.title.value, date: f.date.value, category: f.category.value, description: f.description.value, source: f.share.checked ? 'shared' : 'personal' })
        .then(function (ok) { if (ok) $('dbDialog').close(); else save.disabled = false; });
    };
  }

  D.loadNotes = loadNotes;
  D.openEvent = openEvent;
  D.saveEvent = saveEvent;
  var redraw = D.redraw;
  D.redraw = function () { redraw(); drawNotes(); };
  var loaded = D.loaded;
  D.loaded = function (first) { loaded(first); drawNotes(); };
  // Sign-in can finish before this file arrives, and the first load then goes without notifications.
  if (window.__authReady) loadNotes().then(function () { drawNotes(); D.renderTodo(); });
})();
