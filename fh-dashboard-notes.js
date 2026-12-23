/**
 * Leadership dashboard: the announcement notes pop-out.
 * Notes are jotted down through the week (announcement-notes-service.js, private to the user),
 * then announcement-writer.js turns the ticked ones into announcements to check, edit and
 * save as drafts or schedule. Nothing reaches staff until the user chooses that.
 */
(function () {
  'use strict';

  var D = window.FHDash;
  var N = window.AnnouncementNotes;
  var W = window.AnnouncementWriter;
  var esc = D.esc;
  var CROSS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';

  var notes = null;     // waiting notes, oldest first; null until loaded
  var problem = '';
  var left = {};        // note id: true when unticked
  var editing = '';
  var typed = '';       // what is in the box but not added yet
  var saving = Promise.resolve();
  var failed = false;

  var view = 'notes';
  var items = [];       // one announcement per note
  var round = null;     // the same, as one round-up
  var together = false;
  var when = 'draft';
  var goDate = '';
  var goTime = '08:00';
  var busy = false;

  function $(id) { return document.getElementById(id); }
  function dialog() { return $('dbDialog'); }
  function today() { return D.ymd(new Date()); }
  function message(err) { return (err && err.message) || 'That didn’t save. Try again.'; }
  function held(n) { return !!n.mentionFrom && n.mentionFrom > today(); }
  function picked(n) { return left[n.id] == null ? !held(n) : !left[n.id]; }
  function chosen() { return (notes || []).filter(picked); }
  function current() { return together ? [round] : items; }
  function included() { return current().filter(function (it) { return it.on; }); }

  // The meeting notes page has the pop-out but not these buttons.
  function count() {
    if (!$('dbAnnNotes')) return;
    $('dbAnnNotes').textContent = notes && notes.length ? 'Notes (' + notes.length + ')' : 'Notes';
  }
  function load() {
    return N.list().then(function (r) { notes = r.waiting; problem = ''; }, function (err) { problem = message(err); }).then(count);
  }

  /* ---- Notes ---- */

  function noteRow(n) {
    if (editing === n.id) {
      return '<li><textarea rows="3" maxlength="' + N.MAX_TEXT + '" data-edit="' + esc(n.id) + '" data-fk="edit-' + esc(n.id) + '" aria-label="Change this note">' + esc(n.body) + '</textarea>' +
        '<button type="button" class="db-btn db-btn-primary" data-save-note>Save</button></li>';
    }
    return '<li><input type="checkbox" data-pick="' + esc(n.id) + '" data-fk="pick-' + esc(n.id) + '"' + (picked(n) ? ' checked' : '') + ' aria-label="Use this note: ' + esc(n.body.slice(0, 80)) + '">' +
      '<button type="button" class="db-jot-text" data-open-note="' + esc(n.id) + '" data-fk="note-' + esc(n.id) + '" title="Change this note">' + esc(n.body) + '</button>' +
      '<small>' + esc(held(n) ? 'Hold until ' + D.shortDate(D.parseYmd(n.mentionFrom)) : D.shortDate(new Date(n.createdAt || Date.now()))) + '</small>' +
      '<button type="button" class="db-btn db-btn-icon" data-drop="' + esc(n.id) + '" aria-label="Remove this note">' + CROSS + '</button></li>';
  }
  function notesHtml() {
    var list = problem ? '<p class="db-note">' + esc(problem) + '</p>'
      : !notes ? '<p class="db-note">Loading your notes…</p>'
      : notes.length ? '<ul class="db-list db-jotted">' + notes.map(noteRow).join('') + '</ul>'
      : '<p class="db-note db-dlg-empty">No notes yet. Add things as they come up and write them all up together.</p>';
    return D.frame('Announcement notes', 'Only you can see these.',
      '<form class="db-jot"><textarea name="note" rows="2" maxlength="' + N.MAX_TEXT + '" data-fk="jot" placeholder="S4 folio deadline moved to Friday, remind staff to check Teams" aria-label="New note">' + esc(typed) + '</textarea>' +
      '<button type="submit" class="db-btn db-btn-primary">Add</button></form>' +
      '<p class="db-note">Enter adds the note. Shift and Enter starts a new line.</p>' + list,
      '<a class="db-btn" href="fh_announcements.html?new=1">Write one from scratch</a>' +
      '<button type="button" class="db-btn db-btn-primary" data-write></button>');
  }
  function writeLabel() {
    var b = dialog().querySelector('[data-write]');
    if (!b) return;
    var n = chosen().length;
    b.textContent = n > 1 ? 'Write ' + n + ' announcements' : 'Write announcement';
    b.disabled = !n && !typed.trim();
  }
  // Clears the box at once so the next note can be typed while this one saves. A failure puts the text back.
  function addTyped() {
    var parts = W.splitNotes(typed);
    typed = '';
    parts.forEach(function (text) {
      saving = saving.then(function () { return N.add(text); }).then(function (n) {
        notes = (notes || []).concat(n);
        count();
      }).catch(function (err) {
        failed = true;
        typed = text + (typed ? '\n' + typed : '');
        D.toast(message(err));
      }).then(function () { if (view === 'notes') redraw(); });
    });
    return saving;
  }
  function saveEdit() {
    var box = dialog().querySelector('[data-edit]');
    var n = box && notes.filter(function (x) { return x.id === editing; })[0];
    if (!n) return Promise.resolve(true);
    if (box.value.trim() === n.body) { editing = ''; redraw(); return Promise.resolve(true); }
    return N.update(n.id, box.value, n.mentionFrom).then(function (r) { n.body = r.body; editing = ''; redraw(); return true; }, function (err) { D.toast(message(err)); return false; });
  }
  // Marked as used rather than deleted, so Undo brings the same note back.
  function drop(id) {
    N.setUsed(id, true).then(function () {
      notes = notes.filter(function (n) { return n.id !== id; });
      count();
      redraw();
      D.toast('Note removed.', function () {
        N.setUsed(id, false).then(load).then(redraw, function (err) { D.toast(message(err)); });
      });
    }).catch(function (err) { D.toast(message(err)); });
  }

  /* ---- Announcements ---- */

  function write() {
    failed = false;
    saveEdit().then(function (ok) {
      if (!ok) return;
      return (typed.trim() ? addTyped() : saving).then(function () {
        if (failed || !chosen().length) return;
        // A note that hasn't changed keeps the wording already edited here.
        items = chosen().map(function (n) {
          var had = items.filter(function (it) { return it.note === n.id && it.from === n.body; })[0];
          if (had) { had.on = true; return had; }
          var it = W.write(n, new Date());
          it.html = window.AnnouncementAIImport.markdownToHtml(it.body);
          it.note = n.id; it.from = n.body; it.on = true;
          return it;
        });
        together = false;
        when = 'draft';
        goDate = D.ymd(nextDay());
        view = 'write';
        redraw();
        dialog().querySelector('.db-dlg-body').scrollTop = 0;
      });
    });
  }
  function nextDay() { return D.nextSchoolDay(D.addDays(new Date(), 1)) || D.addDays(new Date(), 1); }
  function gather() {
    var use = items.filter(function (it) { return it.on; });
    round = W.roundUp(use, D.mondayOf(nextDay()));
    round.html = use.map(function (it) { return '<h3>' + esc(it.title) + '</h3>' + it.html; }).join('');
    round.on = true;
  }
  function card(it, i) {
    return '<li class="db-ann-item' + (it.on ? '' : ' is-out') + '" data-i="' + i + '">' +
      '<div class="db-ann-title">' + (together ? '' : '<input type="checkbox" data-on' + (it.on ? ' checked' : '') + ' aria-label="Keep this announcement">') +
      '<input type="text" data-title maxlength="160" value="' + esc(it.title) + '" aria-label="Title"></div>' +
      '<div class="db-ann-body" data-body contenteditable="true" role="textbox" aria-multiline="true" aria-label="Details">' + window.AnnouncementRichText.sanitize(it.html) + '</div>' +
      it.checks.map(function (c) { return '<p class="db-ann-check">' + esc(c) + '</p>'; }).join('') +
      '<div class="db-ann-opts"><label>Shown as<select data-priority>' + [['none', 'Standard'], ['low', 'Reminder'], ['high', 'Priority']].map(function (p) {
        return '<option value="' + p[0] + '"' + (p[0] === it.priority ? ' selected' : '') + '>' + p[1] + '</option>';
      }).join('') + '</select></label><label>Take down after<input type="date" data-expires value="' + esc(it.expires) + '"></label></div></li>';
  }
  function seg(name, on, options) {
    return '<div class="db-seg" role="group" aria-label="' + name + '">' + options.map(function (o) {
      return '<button type="button" data-set="' + o[0] + '" data-fk="set-' + o[0] + '" aria-pressed="' + (o[0] === on) + '">' + o[1] + '</button>';
    }).join('') + '</div>';
  }
  function writeHtml() {
    return D.frame('Check your announcements', 'Written from your notes. Click any of the text to change it.',
      '<div class="db-ann-top">' + (items.length > 1 ? seg('How to post them', together ? 'one' : 'each', [['each', 'One for each note'], ['one', 'All in one']]) : '') +
      seg('What happens next', when, [['draft', 'Save as drafts'], ['schedule', 'Schedule']]) + '</div>' +
      '<ul class="db-list db-ann-items">' + current().map(card).join('') + '</ul>',
      (when === 'schedule' ? '<div class="db-ann-when"><span>Staff see ' + (current().length > 1 ? 'them' : 'it') + ' from</span><input type="date" data-go-date value="' + esc(goDate) + '" aria-label="Date"><input type="time" data-go-time value="' + esc(goTime) + '" aria-label="Time"></div>' : '') +
      '<button type="button" class="db-btn" data-back>Back to notes</button><button type="button" class="db-btn db-btn-primary" data-save></button>');
  }
  function saveLabel() {
    var b = dialog().querySelector('[data-save]');
    if (!b) return;
    var n = included().length;
    b.textContent = busy ? 'Saving…' : when === 'schedule' ? (n > 1 ? 'Schedule ' + n + ' announcements' : 'Schedule announcement') : n > 1 ? 'Save ' + n + ' drafts' : 'Save draft';
    b.disabled = busy || !n;
  }
  function trouble(list, at) {
    if (list.some(function (it) { return !it.title.trim(); })) return 'Every announcement needs a title.';
    if (when === 'schedule' && !(at.getTime() > Date.now())) return 'Pick a date and time that hasn’t passed.';
    var first = when === 'schedule' ? goDate : today();
    if (list.some(function (it) { return it.expires && it.expires < first; })) return when === 'schedule' ? 'One of the take-down dates is before it goes live.' : 'One of the take-down dates has passed.';
    return '';
  }
  function save() {
    var list = included();
    var at = new Date(goDate + 'T' + goTime);
    var wrong = trouble(list, at);
    if (busy || !list.length) return;
    if (wrong) { D.toast(wrong); return; }
    var scheduled = when === 'schedule';
    var done = 0;
    var unticked = false;
    busy = true;
    saveLabel();
    list.reduce(function (chain, it) {
      return chain.then(function () {
        return window.DataService.createAnnouncement({
          title: it.title.trim(), body: window.AnnouncementRichText.sanitize(it.html) || null, priority: it.priority, featured_banner: false,
          expires_at: it.expires || null, status: scheduled ? 'published' : 'draft', publish_at: scheduled ? at.toISOString() : null
        });
      }).then(function () {
        // Saved, so it leaves the list at once: trying again after a failure can't post it twice.
        done++;
        items = items.filter(function (x) { return it.ids.indexOf(x.note) === -1; });
        return Promise.all(it.ids.map(function (id) {
          return N.setUsed(id, true).then(function () { notes = notes.filter(function (n) { return n.id !== id; }); }, function () { unticked = true; });
        }));
      });
    }, Promise.resolve()).then(function () {
      var what = done > 1 ? done + ' announcements' : 'announcement';
      dialog().close();
      view = 'notes';
      D.toast((scheduled ? (done > 1 ? done + ' announcements' : 'Announcement') + ' scheduled for ' + D.shortDate(at) + ' at ' + goTime + '.' : 'Saved ' + (done > 1 ? done + ' drafts' : 'as a draft') + '. Staff can’t see ' + (done > 1 ? 'them' : 'it') + ' yet.') +
        (unticked ? ' Some notes couldn’t be cleared, so remove them yourself.' : ''));
    }, function (err) {
      D.toast((done ? 'Saved ' + done + ', then stopped. ' : '') + message(err));
    }).then(function () {
      busy = false;
      count();
      if (dialog().open && view === 'write') redraw();
      if (done) D.load();
    });
  }

  /* ---- The pop-out ---- */

  function redraw() { if (dialog().open && dialog().querySelector('[data-write],[data-save]')) draw(); }
  function draw() {
    var box = dialog();
    var top = box.querySelector('.db-dlg-body') ? box.querySelector('.db-dlg-body').scrollTop : 0;
    var inBox = document.activeElement && document.activeElement.name === 'note';
    var toast = $('dbToast');
    if (box.contains(toast)) document.body.appendChild(toast);
    var key = document.activeElement && box.contains(document.activeElement) ? document.activeElement.getAttribute('data-fk') : '';
    var on = key ? document.activeElement : null;
    var caret = on && on.tagName === 'TEXTAREA' ? [on.selectionStart, on.selectionEnd] : null;
    // A save finishing in the background must not lose what is being changed in a note.
    var half = box.querySelector('[data-edit]');
    var halfText = half && half.getAttribute('data-edit') === editing ? half.value : null;
    // Taking out a box that is being typed in makes the browser report a change; don't listen to that one.
    box.oninput = box.onchange = null;
    box.innerHTML = '';
    D.openDialog(view === 'notes' ? notesHtml() : writeHtml(), click, true);
    box.oninput = box.onchange = changed;
    if (toast.classList.contains('show')) box.appendChild(toast);
    box.querySelector('.db-dlg-body').scrollTop = top;
    var back = key && box.querySelector('[data-fk="' + CSS.escape(key) + '"]');
    if (editing && box.querySelector('[data-edit]') && !inBox) back = box.querySelector('[data-edit]');
    if (halfText != null && box.querySelector('[data-edit]')) box.querySelector('[data-edit]').value = halfText;
    if (back) {
      back.focus({ preventScroll: true });
      if (back.tagName === 'TEXTAREA') back.setSelectionRange(caret ? caret[0] : back.value.length, caret ? caret[1] : back.value.length);
    }
    writeLabel();
    saveLabel();
    if (window.fhEmbedPatchLinks) window.fhEmbedPatchLinks();
  }
  function click(e) {
    function hit(name) { var b = e.target.closest('[data-' + name + ']'); return b && (b.getAttribute('data-' + name) || true); }
    var id;
    if ((id = hit('drop'))) drop(id);
    else if (hit('save-note')) saveEdit();
    else if ((id = hit('open-note'))) saveEdit().then(function (ok) { if (ok) { editing = id; draw(); } });
    else if (hit('write')) write();
    else if (busy) return;
    else if (hit('back')) { view = 'notes'; draw(); }
    else if (hit('save')) save();
    else if ((id = hit('set'))) {
      if (id === 'draft' || id === 'schedule') when = id;
      else if (id === 'one' && !together) {
        if (!items.some(function (it) { return it.on; })) { D.toast('Tick at least one announcement first.'); return; }
        gather();
        together = true;
      } else if (id === 'each') together = false;
      draw();
    }
  }
  function changed(e) {
    var t = e.target;
    var row = t.closest && t.closest('.db-ann-item');
    if (t.name === 'note') { typed = t.value; writeLabel(); }
    else if (t.hasAttribute('data-pick')) { left[t.getAttribute('data-pick')] = !t.checked; writeLabel(); }
    else if (t.hasAttribute('data-go-date')) goDate = t.value;
    else if (t.hasAttribute('data-go-time')) goTime = t.value;
    else if (row) {
      var it = current()[row.getAttribute('data-i')];
      if (t.hasAttribute('data-on')) { it.on = t.checked; row.classList.toggle('is-out', !it.on); saveLabel(); }
      else if (t.hasAttribute('data-title')) it.title = t.value;
      else if (t.hasAttribute('data-priority')) it.priority = t.value;
      else if (t.hasAttribute('data-expires')) it.expires = t.value;
      else if (t.hasAttribute('data-body')) it.html = t.innerHTML;
    }
  }
  function open() {
    var box = dialog();
    D.noForm();
    editing = '';
    // Closed half way through checking: come back to the same place.
    if (view === 'write' && !items.length) view = 'notes';
    draw();
    box.onsubmit = function (e) { e.preventDefault(); if (typed.trim()) { addTyped(); redraw(); } };
    box.onkeydown = function (e) {
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
      if (e.target.name === 'note') { e.preventDefault(); box.onsubmit(e); }
      else if (e.target.hasAttribute('data-edit')) { e.preventDefault(); saveEdit(); }
    };
    box.addEventListener('close', function () { box.oninput = box.onchange = box.onkeydown = null; }, { once: true });
    if (view === 'notes') {
      box.querySelector('[name="note"]').focus();
      load().then(redraw);
    }
  }

  /* From the meeting notes page: saves each line as a note, then writes up just those. Resolves with how many were saved. */
  D.writeNotes = function (texts) {
    var ids = [];
    return load().then(function () {
      if (problem) throw new Error(problem);
      return texts.reduce(function (chain, text) {
        return chain.then(function () { return N.add(text); }).then(function (n) { notes.push(n); ids.push(n.id); });
      }, Promise.resolve());
    }).then(function () {
      notes.forEach(function (n) { left[n.id] = ids.indexOf(n.id) === -1; });
      items = [];
      view = 'notes';
      open();
      write();
      return ids.length;
    }).catch(function (err) { D.toast(message(err)); return ids.length; });
  };

  D.openAnnNotes = open;
  if (!$('dbAnnNotes')) return;
  $('dbAnnNotes').addEventListener('click', open);
  $('dbAnnNew').addEventListener('click', function (e) {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    open();
  });
  var loaded = D.loaded;
  D.loaded = function (first) { loaded(first); load(); };
  // The first load can finish before this file runs.
  if ($('dbUpdated').textContent) load();
})();
