/**
 * Turns the faculty head's short notes into announcements, without any AI service.
 * It tidies and lays out what was written: a title, full dates, "Please ..." for things
 * staff have to do, a take-down date. It never adds a fact that is not in the note.
 * Anything it cannot be sure of comes back in `checks` for a person to look at.
 * Used by the notes pop-out on the leadership dashboard (fh-dashboard-notes.js).
 */
(function (global) {
  'use strict';

  var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var DOW = '(?:mon(?:day)?|tue(?:s(?:day)?)?|wed(?:s|nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)';
  var MON = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
  var DATE_RE = new RegExp(
    '\\b(?:(' + DOW + '),?\\s+(?:the\\s+)?)?(\\d{1,2})(st|nd|rd|th)?\\s+(?:of\\s+)?(' + MON + ')\\b(?:\\s+(20\\d\\d))?' + // 1-5: Fri 13 Nov 2026
    '|\\b(' + DOW + ')\\s+(\\d{1,2})/(\\d{1,2})\\b' +                          // 6-8: Fri 13/11
    '|\\b(' + DOW + ')\\s+(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)\\b' +          // 9-10: Friday 13th
    '|\\b(?:(next|last|every|each|this)\\s+)?(' + DOW + ')\\b' +               // 11-12: Friday
    '|\\b(today|tonight|tomorrow)\\b', 'gi');                                  // 13

  function pad(n) { return String(n).padStart(2, '0'); }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function midnight(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
  function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function dayIndex(word) { var w = word.slice(0, 3).toLowerCase(); return DAYS.findIndex(function (d) { return d.slice(0, 3).toLowerCase() === w; }); }
  function monthIndex(word) { var w = word.slice(0, 3).toLowerCase(); return MONTHS.findIndex(function (m) { return m.slice(0, 3).toLowerCase() === w; }); }
  function dayMonth(d) { return d.getDate() + ' ' + MONTHS[d.getMonth()]; }
  function full(d) { return DAYS[d.getDay()] + ' ' + dayMonth(d); }
  function capital(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  /* No year given: this year, unless that was months before the note was written. */
  function onDate(day, month, year, base) {
    var y = year || base.getFullYear();
    var d = new Date(y, month, day);
    if (d.getMonth() !== month || d.getDate() !== day) return null;
    if (!year && (base - d) / 864e5 > 60) d = new Date(y + 1, month, day);
    return d;
  }

  /* Days are worked out from when the note was written, so "tomorrow" still means the right day a week on. */
  function expandDates(text, base, checks) {
    var found = [];
    function wrongDay(word, d) {
      checks.push(full(d) + ' doesn’t match “' + word + '” in your note.');
    }
    var out = text.replace(DATE_RE, function (all, w1, d1, ord, m1, y1, w2, d2, m2, w3, d3, rel, w4, near) {
      var at = arguments[arguments.length - 2];
      var before = text.slice(0, at);
      var after = text.slice(at + all.length);
      var d;
      function keep(date, words) {
        found.push(date);
        // "Thursday 3.30" and "Thursday period 3" need a comma once the date is in full.
        return words + (/^\s+(?:\d|p\d|period\b)/i.test(after) ? ',' : '');
      }
      if (m1) {
        // "3 may need cover" is not a date.
        if (/^(may|mar|march)$/.test(m1) && !w1 && !ord) return all;
        d = onDate(Number(d1), monthIndex(m1), Number(y1) || 0, base);
        if (!d) return all;
        if (/(?:week\s+(?:of|beginning|commencing)|w\/?[cb]|w\/e)\s*$/i.test(before)) { found.push(addDays(d, /w\/e\s*$/i.test(before) ? 0 : 4)); return dayMonth(d); }
        if (/\d(?:st|nd|rd|th)?\s*(?:-|–|to|and|&)\s*$/i.test(before)) { found.push(d); return dayMonth(d); }
        if (w1 && dayIndex(w1) !== d.getDay()) { wrongDay(w1, d); found.push(d); return all; }
        return keep(d, full(d) + (y1 ? ' ' + y1 : ''));
      }
      if (w2) {
        d = onDate(Number(d2), Number(m2) - 1, 0, base);
        if (!d) return all;
        if (dayIndex(w2) !== d.getDay()) { wrongDay(w2, d); found.push(d); return all; }
        return keep(d, full(d));
      }
      if (w3) {
        for (var i = 0; i < 3; i++) {
          d = new Date(base.getFullYear(), base.getMonth() + i, Number(d3));
          if (d.getDate() === Number(d3) && d >= midnight(base) && d.getDay() === dayIndex(w3)) return keep(d, full(d));
        }
        checks.push('Couldn’t work out which month “' + all + '” is in.');
        return all;
      }
      if (w4) {
        var word = w4.toLowerCase();
        // Short forms only count with a capital ("Fri"), and Sat and Sun only in full: "sat" and "sun" are words too.
        if (word.length < 6 && (w4 === word || /^s/.test(word))) return all;
        if (/\d\s*$/.test(before) && /^(?:sat|sun)/.test(word)) return all;
        if (/^(?:every|each)$/i.test(rel || '') || /^\s+(?:mornings|afternoons|evenings|lunchtimes)/i.test(after)) return all;
        if (/^(?:next|last)$/i.test(rel || '')) { checks.push('Add the date for “' + all.trim() + '”, so nobody has to guess.'); return all; }
        var ahead = (dayIndex(w4) - base.getDay() + 7) % 7;
        d = addDays(base, ahead);
        return keep(d, full(d));
      }
      d = addDays(base, near.toLowerCase() === 'tomorrow' ? 1 : 0);
      var joined = !before.trim() || /(?:\b(?:on|by|from|until|till|before|after|for|is|due|to|since)|[-–:(.])\s*$/i.test(before);
      return keep(d, (joined ? '' : 'on ') + full(d) + (near.toLowerCase() === 'tonight' ? ' in the evening' : ''));
    });
    if (/\bnext week\b/i.test(out)) checks.push('“Next week” depends on when staff read it. Add the date if you can.');
    return { text: out, dates: found };
  }

  var WHO = '(?:(?:all\\s+)?(?:the\\s+)?(?:staff|everyone|everybody|people|teachers|colleagues|team|faculty|department|dept|folk))';
  var ASK_SPLIT = new RegExp('\\s*(?:[,;.–]|\\s-|\\band\\b)?\\s+(?=(?:please\\s+)?(?:remind|tell|ask|let)\\s+' + WHO + '\\b)', 'i');
  var ASK = new RegExp('^(?:(?:i\\s+)?(?:need|want)\\s+to\\s+|please\\s+|remember\\s+to\\s+)?(?:remind|tell|ask|let|inform|update|thank)\\s+' + WHO + '(\\s+know)?\\b[\\s:,]*(to|that|about|of)?\\s+', 'i');

  function tidy(s) {
    return s.replace(/\b(?:tmrw|tmw|tomoz)\b/gi, 'tomorrow').replace(/\b(?:pls|plz)\b/gi, 'please').replace(/\bmtg\b/gi, 'meeting')
      .replace(/\bdept\b/g, 'department').replace(/\bDept\b/g, 'Department').replace(/\basap\b/gi, 'as soon as possible')
      .replace(/(^|\s)i(?=\s|['’](?:m|ll|ve|d)\b)/g, '$1I').replace(/[ \t]{2,}/g, ' ').trim();
  }

  function sentences(line) {
    var parts = [];
    line.split(ASK_SPLIT).forEach(function (bit) {
      var re = /[.!?](?=\s+[A-Z£“"])/g;
      var from = 0, m;
      while ((m = re.exec(bit))) {
        if (/\b(?:Mr|Mrs|Ms|Dr|St|No|e\.g|i\.e)$/.test(bit.slice(0, m.index))) continue;
        parts.push(bit.slice(from, m.index + 1));
        from = m.index + 1;
      }
      parts.push(bit.slice(from));
    });
    return parts.map(sentence).filter(Boolean);
  }
  function sentence(raw) {
    var s = raw.trim().replace(/^[,;–-]\s*/, '');
    var ask = s.match(ASK);
    if (ask && !/^thank/i.test(ask[0])) {
      s = s.slice(ask[0].length);
      if (/^to$/i.test(ask[2] || '')) s = 'please ' + s;
    }
    s = s.replace(/^remember\s+to\s+/i, 'please ');
    if (!s) return '';
    s = capital(s);
    return /[.!?:…]$/.test(s) ? s : s + '.';
  }

  function headline(first) {
    var t = first.replace(/^please\s+/i, '').replace(/[.:;,]+$/, '');
    if (t.length > 60) {
      // Stop at the last natural break that still leaves a sensible length.
      var cut = 0;
      t.replace(/,\s|;\s|\s[-–]\s|\.\s/g, function (sep, at) { if (at <= 60 && t.slice(0, at).split(' ').length >= 3) cut = at; return sep; });
      if (cut) t = t.slice(0, cut);
    }
    if (t.length > 80) t = t.slice(0, 79).replace(/\s+\S*$/, '').replace(/[,;:]$/, '') + '…';
    return capital(t);
  }

  /** note: { id, body, createdAt }. Returns { ids, title, body, priority, expires, checks }. body is the small Markdown the announcements page reads. */
  function write(note, today) {
    var now = midnight(today || new Date());
    var base = midnight(note.createdAt ? new Date(note.createdAt) : now);
    var checks = [];
    var raw = tidy(String(note.body || '').replace(/\r/g, ''));
    var priority = /\b(?:urgent|as soon as possible|important|immediately)\b/i.test(raw) ? 'high' : /\b(?:remind|reminder|remember|don['’]?t forget)\b/i.test(raw) ? 'low' : 'none';
    raw = raw.replace(/^(?:urgent|important|reminder|note|nb|fyi)\s*[:!–-]+\s*/i, '');
    var got = expandDates(raw, base, checks);
    var lines = got.text.split('\n').map(function (l) { return l.trim(); });
    while (lines.length && !lines[0]) lines.shift();
    var own = lines.length > 1 && !/[.!?]$/.test(lines[0]) && lines[0].length <= 80 && !ASK.test(lines[0]); // a first line that is already a title
    var firstBits = sentences(lines.length ? lines[0].replace(/^[-*•]\s+/, '') : '');
    var title = own ? capital(lines[0].replace(/^[-*•]\s+/, '').replace(/[:,;]$/, '')) : headline(firstBits[0] || '');
    // Don't say it twice: the opening sentence is dropped when the title already carries all of it.
    var said = title.toLowerCase() === (firstBits[0] || '').replace(/^please\s+/i, '').replace(/[.]$/, '').toLowerCase();
    var opening = own ? '' : (said ? firstBits.slice(1) : firstBits).join(' ');
    var rest = lines.slice(1).map(function (l) {
      var li = l.match(/^[-*•]\s+(.*)$/);
      return li ? '- ' + capital(li[1]) : l ? sentences(l).join(' ') : '';
    });
    var body = [opening].concat(rest).join('\n').replace(/\n{3,}/g, '\n\n').trim();
    var todayIso = ymd(now);
    var isos = got.dates.map(ymd).sort();
    var last = isos[isos.length - 1] || '';
    if (last && last < todayIso) checks.push('The date in this note has passed. Is it still needed?');
    return { ids: [note.id], title: title, body: body, priority: priority, expires: last >= todayIso ? last : '', checks: checks };
  }

  /** The details of one announcement holding every item. The page sets the bodies one after another. monday is the week it is for. */
  function roundUp(items, monday) {
    var friday = ymd(addDays(monday, 4));
    return {
      ids: items.reduce(function (all, it) { return all.concat(it.ids); }, []),
      title: 'Staff update, week of ' + dayMonth(monday),
      priority: items.some(function (it) { return it.priority === 'high'; }) ? 'high' : 'none',
      expires: items.reduce(function (last, it) { return it.expires > last ? it.expires : last; }, friday),
      checks: items.reduce(function (all, it) { return all.concat(it.checks); }, [])
    };
  }

  /** A pasted list becomes one note per bullet. */
  function splitNotes(text) {
    var lines = String(text || '').split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
    var bullet = /^(?:[-*•]|\d+[.)])\s+/;
    return lines.length > 1 && lines.every(function (l) { return bullet.test(l); }) ? lines.map(function (l) { return l.replace(bullet, ''); }) : [String(text || '').trim()].filter(Boolean);
  }

  /** A note with its days spelled out from the day it was written, so it can be written up later. */
  function fullDates(text, day) { return expandDates(tidy(String(text)), midnight(day), []).text; }

  global.AnnouncementWriter = { fullDates: fullDates, write: write, roundUp: roundUp, splitNotes: splitNotes };
})(typeof window !== 'undefined' ? window : globalThis);
