/**
 * Private sticky notes — personal reminders for the signed-in staff member.
 * Stored as stickyNotesV1 in pupil_data (synced via DataService).
 *
 * Shown on the Faculty Hub home page and the Head Hub dashboard, and all notes
 * share one saved document. Every change therefore reads the saved copy first,
 * changes only its own note and saves if nothing else got there before it, so
 * a page left open can never put old notes back over newer ones.
 */
(function() {
  var DATA_KEY = 'stickyNotesV1';
  var COLORS = ['yellow', 'mint', 'sky', 'peach', 'rose'];
  var MAX_NOTES = 24;
  var MAX_TEXT = 500;

  var state = { notes: [] };

  function rid() {
    return 'n' + Math.random().toString(36).substr(2, 11);
  }

  function isValidColor(c) {
    return COLORS.indexOf(c) >= 0;
  }

  function normalizeNote(n, i) {
    n = n || {};
    var text = typeof n.text === 'string' ? n.text : '';
    if (text.length > MAX_TEXT) text = text.slice(0, MAX_TEXT);
    var now = new Date().toISOString();
    return {
      id: n.id || rid(),
      text: text,
      color: isValidColor(n.color) ? n.color : 'yellow',
      pinned: !!n.pinned,
      sort: typeof n.sort === 'number' ? n.sort : (typeof i === 'number' ? i : 0),
      createdAt: n.createdAt || now,
      updatedAt: n.updatedAt || n.createdAt || now
    };
  }

  function ensureState(raw) {
    if (!raw || typeof raw !== 'object') raw = {};
    var notes = Array.isArray(raw.notes) ? raw.notes : [];
    state.notes = notes.map(normalizeNote).slice(0, MAX_NOTES);
    return state;
  }

  function sortNotes(list) {
    return list.slice().sort(function(a, b) {
      if (a.pinned && !b.pinned) return -1;
      if (!a.pinned && b.pinned) return 1;
      if ((a.sort || 0) !== (b.sort || 0)) return (a.sort || 0) - (b.sort || 0);
      return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
    });
  }

  function findIndex(id) {
    return state.notes.findIndex(function(n) { return n.id === id; });
  }

  // One at a time, in the order they were asked for.
  var queue = Promise.resolve();
  function inTurn(job) {
    var run = queue.then(job);
    queue = run.catch(function() {});
    return run;
  }

  // A failed read rejects. It must never look like "no notes".
  function read() {
    return window.DataService.getWithVersion(DATA_KEY).then(function(row) {
      ensureState(row.data);
      return row.updatedAt;
    });
  }

  // fn changes state.notes and returns a result, or undefined when there is nothing to save.
  function change(fn) {
    function attempt(left) {
      return read().then(function(version) {
        var result = fn();
        if (result === undefined) return null;
        return window.DataService.setIfUnchanged(DATA_KEY, { notes: state.notes }, version)
          .then(function() { return result; });
      }).catch(function(err) {
        if (err && err.code === 'conflict' && left > 0) return attempt(left - 1);
        throw err;
      });
    }
    return inTurn(function() { return attempt(4); });
  }

  window.StickyNotesService = {
    DATA_KEY: DATA_KEY,
    COLORS: COLORS.slice(),
    MAX_NOTES: MAX_NOTES,
    MAX_TEXT: MAX_TEXT,

    load: function() {
      var self = this;
      return inTurn(read).then(function() { return self.getState(); });
    },

    getState: function() {
      return { notes: sortNotes(state.notes) };
    },

    getNotes: function() {
      return sortNotes(state.notes);
    },

    /** Pass a whole note (with its id) to put back one that was deleted. */
    addNote: function(partial) {
      partial = partial || {};
      var id = partial.id || rid();
      var color = partial.color || COLORS[Math.floor(Math.random() * COLORS.length)];
      return change(function() {
        if (findIndex(id) >= 0) return undefined;
        if (state.notes.length >= MAX_NOTES) throw new Error('Note limit reached (' + MAX_NOTES + ')');
        var maxSort = state.notes.reduce(function(m, n) { return Math.max(m, n.sort || 0); }, -1);
        var note = normalizeNote({
          id: id,
          text: partial.text || '',
          color: color,
          pinned: !!partial.pinned,
          sort: typeof partial.sort === 'number' ? partial.sort : maxSort + 1,
          createdAt: partial.createdAt
        });
        state.notes.push(note);
        return note;
      });
    },

    updateNote: function(id, updates) {
      updates = updates || {};
      return change(function() {
        var idx = findIndex(id);
        if (idx < 0) return undefined;
        var cur = state.notes[idx];
        var next = normalizeNote(Object.assign({}, cur, updates), idx);
        // Leaving a note without changing it saves nothing.
        if (next.text === cur.text && next.color === cur.color && next.pinned === cur.pinned) return undefined;
        next.updatedAt = new Date().toISOString();
        state.notes[idx] = next;
        return next;
      });
    },

    setText: function(id, text) {
      return this.updateNote(id, { text: text });
    },

    setColor: function(id, color) {
      if (!isValidColor(color)) return Promise.resolve(null);
      return this.updateNote(id, { color: color });
    },

    togglePin: function(id) {
      return change(function() {
        var idx = findIndex(id);
        if (idx < 0) return undefined;
        var note = state.notes[idx] = Object.assign({}, state.notes[idx], {
          pinned: !state.notes[idx].pinned,
          updatedAt: new Date().toISOString()
        });
        return note;
      });
    },

    deleteNote: function(id) {
      return change(function() {
        var idx = findIndex(id);
        return idx < 0 ? undefined : state.notes.splice(idx, 1)[0];
      });
    }
  };
})();
