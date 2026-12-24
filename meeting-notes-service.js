/**
 * Meeting notes: the faculty head's private notes from meetings (fh_notes.html).
 * Table: public.meeting_notes (supabase/migrations/20261223110903_meeting_notes.sql).
 * Only the owner can read or change a note (RLS).
 *
 * update() only succeeds if the note has not changed since it was read, so a second
 * device can never be overwritten without the page knowing: it gets err.conflict instead.
 */
(function () {
  'use strict';

  var TABLE = 'meeting_notes';
  var COLUMNS = 'id, title, meeting_date, body, used, deleted_at, created_at, updated_at';
  var PAGE = 500;
  var WAIT_MS = 20000;

  function session() {
    var db = window.supabase;
    if (!db || !db.auth || typeof db.from !== 'function') return Promise.reject(new Error('Sign in to use your meeting notes.'));
    return db.auth.getSession().then(function (r) {
      var s = r && r.data ? r.data.session : null;
      if (!s || !s.user) throw new Error('Sign in to use your meeting notes.');
      return { db: db, user: s.user };
    });
  }
  function fail(err) {
    var text = String(err.message || '') + ' ' + String(err.code || '');
    var e = new Error(/meeting_notes.*(does not exist|schema cache)|PGRST205|42P01/i.test(text) ? 'Meeting notes aren’t set up in the database yet.'
      : /row-level security|permission|42501/i.test(text) ? 'You don’t have permission to do that.'
      : /23514/.test(text) ? 'That note is too long to save. Split it into two.'
      : 'Couldn’t reach your notes.');
    e.exists = String(err.code) === '23505';
    return e;
  }
  /* On poor wifi a request can hang without failing. Give up so the page can say so and try again. */
  function timed(fn) {
    return function () {
      var args = arguments;
      return new Promise(function (ok, no) {
        var t = setTimeout(function () { no(new Error('The connection is slow.')); }, WAIT_MS);
        fn.apply(null, args).then(function (v) { clearTimeout(t); ok(v); }, function (e) { clearTimeout(t); no(e); });
      });
    };
  }
  function read(row) {
    return { id: row.id, title: row.title || '', date: String(row.meeting_date).slice(0, 10), body: row.body || '', used: Array.isArray(row.used) ? row.used : [], deletedAt: row.deleted_at || '', createdAt: row.created_at, updatedAt: row.updated_at };
  }
  function fields(n) { return { title: n.title, meeting_date: n.date, body: n.body, used: n.used }; }
  function data(res) { if (res.error) throw fail(res.error); return res.data; }

  function list() {
    return session().then(function (s) {
      function from(at, got) {
        return s.db.from(TABLE).select(COLUMNS).eq('owner_id', s.user.id).order('meeting_date', { ascending: false }).order('created_at', { ascending: false }).order('id').range(at, at + PAGE - 1)
          .then(function (res) {
            var rows = data(res);
            got = got.concat(rows.map(read));
            return rows.length === PAGE ? from(at + PAGE, got) : got;
          });
      }
      return from(0, []);
    });
  }
  function get(id) {
    return session().then(function (s) { return s.db.from(TABLE).select(COLUMNS).eq('id', id).maybeSingle(); }).then(function (res) { var d = data(res); return d ? read(d) : null; });
  }
  function add(n) {
    return session().then(function (s) { return s.db.from(TABLE).insert(Object.assign({ id: n.id }, fields(n))).select(COLUMNS).single(); }).then(function (res) { return read(data(res)); });
  }
  function write(id, stamp, row) {
    return session().then(function (s) { return s.db.from(TABLE).update(row).eq('id', id).eq('updated_at', stamp).select(COLUMNS).maybeSingle(); }).then(function (res) {
      var d = data(res);
      if (d) return read(d);
      var e = new Error('This note changed on another device.');
      e.conflict = true;
      throw e;
    });
  }
  function update(n) { return write(n.id, n.updatedAt, fields(n)); }
  function setDeleted(n, gone) { return write(n.id, n.updatedAt, { deleted_at: gone ? new Date().toISOString() : null }); }
  /** Permanent. Only offered for notes already in Deleted. */
  function erase(id) {
    return session().then(function (s) { return s.db.from(TABLE).delete().eq('id', id).not('deleted_at', 'is', null); }).then(data);
  }

  window.MeetingNotes = {
    user: function () { return session().then(function (s) { return s.user.id; }); },
    list: timed(list), get: timed(get), add: timed(add), update: timed(update), setDeleted: timed(setDeleted), erase: timed(erase)
  };
})();
