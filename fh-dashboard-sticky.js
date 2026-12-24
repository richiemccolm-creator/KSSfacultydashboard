/* My sticky notes on the leadership dashboard. The same private notes as the
   Faculty Hub home page: sticky-notes-service.js saves them, one note at a time. */
(function () {
  'use strict';
  var D = window.FHDash;
  var S = window.StickyNotesService;
  var board = document.getElementById('dbSticky');
  if (!D || !S || !board) return;
  var $ = function (id) { return document.getElementById(id); };
  var esc = D.esc;
  var panel = board.closest('.db-card');
  // The Faculty Hub home page uses this key too, so hiding notes covers both.
  var HIDDEN_KEY = 'stickyNotesHiddenV1';
  var NAMES = { yellow: 'Yellow', mint: 'Green', sky: 'Blue', peach: 'Orange', rose: 'Pink' };
  var ICONS = {
    pin: 'M9 4h6l-1 6 4 4H6l4-4zM12 14v6',
    bin: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13'
  };
  var notes = null;   // null until the first load works
  var failed = false;
  var drafts = {};    // id -> { text, timer }: typed here, not saved yet
  var busy = 0;

  function covered() { try { return localStorage.getItem(HIDDEN_KEY) === '1'; } catch (e) { return false; } }
  function setCovered(on) {
    try { if (on) localStorage.setItem(HIDDEN_KEY, '1'); else localStorage.removeItem(HIDDEN_KEY); } catch (e) { /* this visit only */ }
  }
  function find(id) { return notes && notes.filter(function (n) { return n.id === id; })[0]; }
  function sort() { notes.sort(function (a, b) { return Number(b.pinned) - Number(a.pinned) || (a.sort || 0) - (b.sort || 0); }); }
  function state(text, bad) {
    $('dbStickyState').textContent = text;
    $('dbStickyState').classList.toggle('is-bad', !!bad);
  }
  function svg(name) { return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + ICONS[name] + '"/></svg>'; }

  function card(n) {
    var id = esc(n.id);
    var text = drafts[n.id] ? drafts[n.id].text : n.text;
    return '<article class="db-sticky is-' + n.color + (n.pinned ? ' is-pinned' : '') + '" data-note="' + id + '">' +
      '<textarea rows="2" maxlength="' + S.MAX_TEXT + '" data-fk="st-' + id + '" placeholder="Write a reminder…" aria-label="Sticky note">' + esc(text) + '</textarea>' +
      '<div class="db-sticky-foot"><div role="group" aria-label="Note colour">' + S.COLORS.map(function (c) {
        return '<button type="button" class="db-sticky-dot is-' + c + '" data-color="' + c + '" data-fk="st-' + id + '-' + c + '" aria-pressed="' + (c === n.color) + '" aria-label="' + NAMES[c] + '" title="' + NAMES[c] + '"></button>';
      }).join('') + '</div>' +
      '<button type="button" data-pin data-fk="st-' + id + '-pin" aria-pressed="' + !!n.pinned + '" aria-label="Keep at the front" title="Keep at the front">' + svg('pin') + '</button>' +
      '<button type="button" data-bin aria-label="Delete note" title="Delete">' + svg('bin') + '</button></div></article>';
  }
  function fit(area) {
    area.style.height = 'auto';
    if (area.scrollHeight) area.style.height = area.scrollHeight + 'px';
  }
  function fitAll() { board.querySelectorAll('textarea').forEach(fit); }

  function draw() {
    var hide = covered();
    var n = notes ? notes.length : 0;
    $('dbStickyHide').textContent = hide ? 'Show' : 'Hide';
    $('dbStickyHide').setAttribute('aria-expanded', String(!hide));
    $('dbStickyAdd').hidden = hide;
    $('dbStickyAdd').disabled = !notes || n >= S.MAX_NOTES;
    $('dbStickyAdd').title = n >= S.MAX_NOTES ? 'You have the most notes allowed, ' + S.MAX_NOTES : '';
    if (!notes) {
      board.innerHTML = '<p class="db-note">' + (failed ? 'Your sticky notes didn’t load. Use Refresh to try again.' : 'Loading…') + '</p>';
      return;
    }
    // While hidden, no note text is on the page at all.
    if (hide) { board.innerHTML = '<p class="db-note">' + D.plural(n, 'note') + ' hidden.</p>'; return; }
    if (!n) { board.innerHTML = '<p class="db-note">No sticky notes yet. Use Add note for a quick reminder to yourself.</p>'; return; }
    // The cards hold the current words already, so paint has no typing to carry over.
    board.querySelectorAll('textarea').forEach(function (t) { t.defaultValue = t.value; });
    D.paint(board, notes.map(card).join(''));
    fitAll();
  }

  function working(change) {
    busy++;
    state('Saving…');
    return change.then(function (r) { busy--; if (!busy) state('Saved'); return r; }, function (err) {
      busy--;
      state('Not saved', true);
      throw err;
    });
  }
  function problem(err) {
    D.toast(/limit/i.test(err && err.message) ? 'You have the most notes allowed, ' + S.MAX_NOTES + '.' : 'That didn’t save. Check your connection and try again.');
  }

  function saveText(id) {
    var draft = drafts[id];
    if (!draft) return Promise.resolve();
    clearTimeout(draft.timer);
    if (draft.saving) return draft.saving;
    var n = find(id);
    var text = draft.text;
    if (!n || n.text === text) { delete drafts[id]; return Promise.resolve(); }
    draft.saving = working(n.isNew
      ? S.addNote({ id: id, text: text, color: n.color, pinned: n.pinned })
      : S.setText(id, text).then(function (saved) {
        // Deleted on another page while it was being written here: keep the words.
        return saved || S.getNotes().some(function (x) { return x.id === id; }) ? saved : S.addNote({ id: id, text: text, color: n.color, pinned: n.pinned, sort: n.sort });
      })).then(function (saved) {
      draft.saving = null;
      if (saved) n.sort = saved.sort;
      n.text = text;
      n.isNew = false;
      if (draft.text === text) delete drafts[id];
      else return saveText(id);
    }, function (err) {
      draft.saving = null;
      problem(err);
    });
    return draft.saving;
  }
  function saveAll() { return Promise.all(Object.keys(drafts).map(saveText)); }

  function load() {
    return S.load().then(function (st) {
      failed = false;
      // Never redraw over words not saved yet.
      if (Object.keys(drafts).length || busy || (notes && notes.some(function (n) { return n.isNew; }))) return;
      var before = notes && notes.map(card).join('');
      notes = st.notes;
      if (before && before === notes.map(card).join('')) return;
      var on = board.contains(document.activeElement) && document.activeElement;
      var caret = on && on.selectionStart;
      draw();
      on = document.activeElement;
      if (caret != null && board.contains(on) && on.setSelectionRange) on.setSelectionRange(caret, caret);
    }, function () {
      failed = true;
      if (!notes) draw(); else state('Couldn’t check for changes', true);
    });
  }

  function add() {
    if (D.desk ? !D.desk.reveal('sticky') : panel.hidden) return;
    if (covered()) { setCovered(false); draw(); }
    if (!notes) { D.toast('Your sticky notes didn’t load. Use Refresh to try again.'); return; }
    var fresh = notes.filter(function (n) { return n.isNew; })[0];
    if (!fresh) {
      if (notes.length >= S.MAX_NOTES) { problem({ message: 'limit' }); return; }
      fresh = {
        id: 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), text: '', isNew: true, pinned: false,
        color: S.COLORS[notes.length % S.COLORS.length], sort: notes.reduce(function (m, n) { return Math.max(m, n.sort || 0); }, -1) + 1
      };
      notes.push(fresh);
      draw();
    }
    var area = board.querySelector('[data-note="' + CSS.escape(fresh.id) + '"] textarea');
    area.scrollIntoView({ block: 'center' });
    area.focus({ preventScroll: true });
  }

  function show() {
    if (D.desk ? !D.desk.reveal('sticky') : panel.hidden) return;
    panel.tabIndex = -1;
    panel.focus({ preventScroll: true });
    panel.scrollIntoView({ block: 'center' });
  }

  // Change it here at once, then save. A failed save puts it back.
  function update(n, key, value) {
    var was = n[key];
    n[key] = value;
    sort();
    draw();
    if (n.isNew) return;
    var fields = {};
    fields[key] = value;
    working(S.updateNote(n.id, fields)).catch(function (err) {
      if (n[key] === value) { n[key] = was; sort(); draw(); }
      problem(err);
    });
  }
  function remove(n) {
    var draft = drafts[n.id];
    var at = board.querySelector('[data-note="' + CSS.escape(n.id) + '"]');
    var next = at.nextElementSibling || at.previousElementSibling;
    var nextId = next && next.dataset.note;
    if (draft) { clearTimeout(draft.timer); n.text = draft.text; }
    delete drafts[n.id];
    notes = notes.filter(function (x) { return x !== n; });
    draw();
    var to = nextId && board.querySelector('[data-note="' + CSS.escape(nextId) + '"] [data-bin]');
    (to || $('dbStickyAdd')).focus({ preventScroll: true });
    function putBack() {
      if (find(n.id)) return;
      notes.push(n);
      sort();
      draw();
    }
    // A brand new note may still be on its way to being saved.
    var gone = (draft && draft.saving || Promise.resolve()).then(function () { delete drafts[n.id]; });
    if (n.isNew && !(draft && draft.saving)) { if (n.text.trim()) undo(function () { putBack(); drafts[n.id] = { text: n.text }; n.text = ''; saveText(n.id); }); return; }
    var text = n.text;
    var done = gone.then(function () { n.text = text; return working(S.deleteNote(n.id)); });
    done.catch(function (err) { putBack(); problem(err); });
    undo(function () {
      done.then(function () {
        putBack();
        return working(S.addNote(n));
      }).catch(problem);
    });
  }
  function undo(fn) { D.toast('Sticky note deleted.', fn); }

  board.addEventListener('input', function (e) {
    var id = e.target.closest('[data-note]').dataset.note;
    var draft = drafts[id] || (drafts[id] = {});
    draft.text = e.target.value;
    clearTimeout(draft.timer);
    draft.timer = setTimeout(function () { saveText(id); }, 600);
    fit(e.target);
  });
  board.addEventListener('focusout', function (e) {
    var box = e.target.closest('[data-note]');
    if (!box) return;
    var id = box.dataset.note;
    saveText(id);
    // An untouched new note goes away once you leave it.
    setTimeout(function () {
      var n = find(id);
      if (!n || !n.isNew || drafts[id]) return;
      var now = board.querySelector('[data-note="' + CSS.escape(id) + '"]');
      if (now && now.contains(document.activeElement)) return;
      notes = notes.filter(function (x) { return x !== n; });
      draw();
    }, 0);
  });
  board.addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    var n = find(b.closest('[data-note]').dataset.note);
    if (!n) return;
    if (b.dataset.color) { if (b.dataset.color !== n.color) update(n, 'color', b.dataset.color); }
    else if (b.hasAttribute('data-pin')) update(n, 'pinned', !n.pinned);
    else remove(n);
  });
  // Buttons take the focus on press, so a tap on a new note's colour doesn't count as leaving it (Safari).
  board.addEventListener('mousedown', function (e) {
    var b = e.target.closest('button');
    if (b) { e.preventDefault(); b.focus({ preventScroll: true }); }
  });
  $('dbStickyAdd').addEventListener('click', add);
  $('dbStickyJump').addEventListener('click', show);
  $('dbStickyHide').addEventListener('click', function () {
    saveAll();
    setCovered(!covered());
    draw();
  });
  window.addEventListener('storage', function (e) { if (e.key === HIDDEN_KEY) draw(); });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') saveAll();
    else if (window.__authReady) load();
  });
  window.addEventListener('beforeunload', function (e) {
    if (!Object.keys(drafts).some(function (id) { var n = find(id); return n && drafts[id].text !== n.text; })) return;
    saveAll();
    e.preventDefault();
    e.returnValue = '';
  });
  if (window.ResizeObserver) {
    var width = 0;
    new ResizeObserver(function () {
      if (board.clientWidth === width) return;
      width = board.clientWidth;
      fitAll();
    }).observe(board);
  }
  if (document.fonts) document.fonts.ready.then(fitAll);

  D.moreActions = (D.moreActions || []).concat([
    { label: 'Add a sticky note', more: 'reminder post-it note to self', hint: 'Dashboard', run: add },
    { label: 'My sticky notes', more: 'reminders post-its', hint: 'Dashboard', run: show }
  ]);
  var loadNotes = D.loadNotes;
  D.loadNotes = function () { return Promise.all([loadNotes(), load()]); };
  // Sign-in can finish before this file arrives, and the first load then goes without the notes.
  if (window.__authReady) load();
})();
