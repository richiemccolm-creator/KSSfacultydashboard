/**
 * Class handover — one short note per lesson on shared classes.
 *
 * Table: public.class_handover_notes (see supabase/migrations/20261201120000_class_handover.sql),
 * unique on class, teacher, lesson date and period. Any signed-in member of staff can read
 * and write, like the shared spreadsheet. Clearing a note saves it as empty.
 * Changes from other people arrive over Supabase Realtime.
 */
(function () {
  'use strict';

  var MAX_TEXT = 600;
  var PAGE = 1000;
  var COLS = 'id, class_code, teacher, lesson_date, lesson_slot, body, updated_at';

  function client() {
    if (window.supabase && typeof window.supabase.from === 'function') return window.supabase;
    return null;
  }

  function session() {
    var db = client();
    if (!db || !db.auth) return Promise.reject(new Error('Sign in to the Faculty Hub to use class handover.'));
    return db.auth.getSession().then(function (r) {
      var s = r && r.data ? r.data.session : null;
      if (!s || !s.user) throw new Error('Sign in to the Faculty Hub to use class handover.');
      return { db: db, user: s.user };
    });
  }

  function friendlyError(err, fallback) {
    var msg = String((err && (err.message || err.details)) || '');
    var code = String((err && err.code) || '');
    if (/class_handover|does not exist|PGRST20[25]|42P01/i.test(msg + ' ' + code)) {
      return new Error('Class handover is not set up yet. Run the class_handover migration in Supabase.');
    }
    if (/row-level security|permission|42501/i.test(msg + ' ' + code)) return new Error('You don\'t have permission to do that.');
    if (/fetch|network/i.test(msg)) return new Error('No connection. Check your wifi and try again.');
    return err instanceof Error && msg ? err : new Error(fallback);
  }

  function run(query, fallback) {
    return Promise.resolve(query).then(function (res) {
      if (res && res.error) throw friendlyError(res.error, fallback);
      return res ? res.data : null;
    }, function (err) { throw friendlyError(err, fallback); });
  }

  function normalise(row) {
    return {
      id: row.id,
      classCode: String(row.class_code || ''),
      teacher: String(row.teacher || ''),
      lessonDate: String(row.lesson_date || '').slice(0, 10),
      lessonSlot: String(row.lesson_slot || ''),
      body: String(row.body || ''),
      updatedAt: row.updated_at || ''
    };
  }

  /** Notes from a date onwards. Read a page at a time: Supabase returns at most 1000 rows per request. */
  function list(fromDate) {
    return session().then(function (s) {
      var out = [];
      function page(start) {
        var q = s.db.from('class_handover_notes').select(COLS).order('lesson_date').order('id').range(start, start + PAGE - 1);
        if (fromDate) q = q.gte('lesson_date', fromDate);
        return run(q, 'Could not load the notes.').then(function (rows) {
          rows = rows || [];
          out = out.concat(rows.map(normalise));
          return rows.length === PAGE ? page(start + PAGE) : out;
        });
      }
      return page(0);
    });
  }

  /** input: { classCode, teacher, lessonDate, lessonSlot, body }. An empty body clears the note. */
  function save(input) {
    var body = String((input && input.body) || '').trim();
    if (body.length > MAX_TEXT) return Promise.reject(new Error('Keep it to ' + MAX_TEXT + ' characters.'));
    return session().then(function (s) {
      return run(
        s.db.from('class_handover_notes').upsert({
          class_code: input.classCode,
          teacher: input.teacher,
          lesson_date: input.lessonDate,
          lesson_slot: input.lessonSlot,
          body: body
        }, { onConflict: 'class_code,teacher,lesson_date,lesson_slot' }).select(COLS).single(),
        'Could not save the note.'
      ).then(normalise);
    });
  }

  /** handlers: { upsert(note) }. Returns a stop function. */
  function subscribe(handlers) {
    handlers = handlers || {};
    var channel = null;
    var stopped = false;
    session().then(function (s) {
      if (stopped || typeof s.db.channel !== 'function') return;
      channel = s.db.channel('class-handover-' + s.user.id)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'class_handover_notes' }, function (payload) {
          if (payload && payload.new && payload.new.id && handlers.upsert) handlers.upsert(normalise(payload.new));
        })
        .subscribe();
    }).catch(function () {});
    return function () {
      stopped = true;
      if (channel) {
        var gone = channel;
        channel = null;
        Promise.resolve().then(function () { return client().removeChannel(gone); }).catch(function () {});
      }
    };
  }

  window.ClassHandover = { MAX_TEXT: MAX_TEXT, list: list, save: save, subscribe: subscribe };
})();
