/**
 * Leadership dashboard: the thinking, with no page and no network.
 * Reads typed dates, plans free periods, shares out cover and writes the week's briefing.
 * Tests: node fh-dashboard-core.test.mjs
 */
(function (global) {
  'use strict';

  var DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  var MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  var DAY_RE = '(mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:day)?';
  var MONTH_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';

  function pad(n) { return String(n).padStart(2, '0'); }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseYmd(s) { var p = String(s).slice(0, 10).split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); }
  function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function indexOfStart(list, text) {
    for (var i = 0; i < list.length; i++) if (list[i].indexOf(text.toLowerCase().slice(0, 3)) === 0) return i;
    return -1;
  }
  // A real date, or null for things like 31 February.
  function realDate(y, m, d) {
    var out = new Date(y, m, d);
    return out.getMonth() === m && out.getDate() === d ? out : null;
  }

  /* "Order rails friday !" becomes a title, a date and a priority.
     A date only counts at the end, or after by, on or due, so "Plan May ball" keeps its words. */
  function parseCapture(text, today) {
    var raw = String(text || '').replace(/\s+/g, ' ').trim();
    var out = { title: raw, date: '', high: false };
    var bang = /(^|\s)!+(high|important)?(?=\s|$)/i;
    if (bang.test(out.title)) {
      out.high = true;
      out.title = out.title.replace(bang, ' ').replace(/\s+/g, ' ').trim();
    }
    // "every friday" is a repeating task, not a date.
    var every = new RegExp('(?:^|\\s)(?:every|each) ' + DAY_RE + 's?[.,]?$', 'i').exec(out.title);
    if (every && every.index > 0) {
      var dow = indexOfStart(DAYS, every[1]);
      if (dow > 0 && dow < 6) {
        out.title = out.title.slice(0, every.index).trim();
        out.repeat = dow;
        return out;
      }
    }
    var forms = [
      ['today|tonight', function () { return today; }],
      ['tomorrow|tmrw|tmr', function () { return addDays(today, 1); }],
      ['in (\\d{1,3}) (day|week)s?', function (m) { return addDays(today, Number(m[1]) * (m[2].toLowerCase() === 'week' ? 7 : 1)); }],
      ['next week', function () { return addDays(today, today.getDay() === 0 ? 1 : 8 - today.getDay()); }],
      ['(next )?' + DAY_RE, function (m) {
        var want = indexOfStart(DAYS, m[2]);
        // "next friday" is the Friday of next week, counting weeks from Monday.
        if (m[1]) return addDays(today, (today.getDay() === 0 ? -6 : 1 - today.getDay()) + 7 + (want === 0 ? 6 : want - 1));
        return addDays(today, ((want - today.getDay() + 7) % 7) || 7);
      }],
      ['(?:' + DAY_RE + ',? )?(\\d{1,2})(?:st|nd|rd|th)? ' + MONTH_RE + '(?: (\\d{4}))?', function (m) { return dated(Number(m[2]), indexOfStart(MONTHS, m[3]), m[4]); }],
      ['(\\d{1,2})/(\\d{1,2})(?:/(\\d{4}))?', function (m) { return dated(Number(m[1]), Number(m[2]) - 1, m[3]); }]
    ];
    function dated(d, m, y) {
      if (y) return realDate(Number(y), m, d);
      var hit = realDate(today.getFullYear(), m, d);
      return hit && ymd(hit) < ymd(today) ? realDate(today.getFullYear() + 1, m, d) : hit;
    }
    // The longest form that fits wins, so "fri 15 jan" is not read as the month alone.
    var best = null;
    forms.forEach(function (f) {
      var m = new RegExp('(?:^|\\s)(?:(?:by|on|due|for) )?(?:' + f[0] + ')[.,]?$', 'i').exec(out.title);
      if (!m) return;
      var d = f[1](m);
      if (d && (!best || m.index < best.at)) best = { at: m.index, date: d };
    });
    if (best) {
      var rest = out.title.slice(0, best.at).trim();
      if (rest) { out.title = rest; out.date = ymd(best.date); }
    }
    return out;
  }

  /* Most pressing first: late, then due soonest, then important, then the rest. */
  function rankTasks(tasks, todayIso) {
    function score(t) {
      var days = t.dueDate ? Math.round((parseYmd(t.dueDate) - parseYmd(todayIso)) / 86400000) : 30;
      return days - (t.priority === 'high' ? 6 : 0) + (t.priority === 'low' ? 6 : 0);
    }
    return tasks.map(function (t, i) { return { t: t, s: score(t), i: i }; })
      .sort(function (a, b) { return a.s - b.s || a.i - b.i; }).map(function (x) { return x.t; });
  }
  function groupTasks(tasks, todayIso) {
    var t = parseYmd(todayIso);
    var sunday = ymd(addDays(t, t.getDay() === 0 ? 0 : 7 - t.getDay()));
    var groups = [['late', 'Overdue'], ['today', 'Today'], ['week', 'This week'], ['later', 'Later'], ['none', 'No date']]
      .map(function (g) { return { key: g[0], label: g[1], tasks: [] }; });
    rankTasks(tasks, todayIso).forEach(function (x) {
      var i = !x.dueDate ? 4 : x.dueDate < todayIso ? 0 : x.dueDate === todayIso ? 1 : x.dueDate <= sunday ? 2 : 3;
      groups[i].tasks.push(x);
    });
    return groups.filter(function (g) { return g.tasks.length; });
  }

  /* One task per empty free period, most pressing first. Leaves what is already planned alone. */
  function suggestPlan(freePeriods, plan, tasks, todayIso) {
    var out = {};
    var used = {};
    Object.keys(plan || {}).forEach(function (p) {
      out[p] = plan[p].slice();
      plan[p].forEach(function (id) { used[id] = true; });
    });
    var queue = rankTasks(tasks, todayIso).filter(function (t) { return !used[t.id]; });
    freePeriods.forEach(function (p) {
      if ((out[p] || []).length || !queue.length) return;
      out[p] = [queue.shift().id];
    });
    return out;
  }

  /* ---- Cover ----
     staff: [{ name, short, department, codes: { period: class } }] for one day.
     absent: names. extra: classes already out to cover, as a row of the same shape.
     picks: { "name|period": coverer's name }. */
  function coverSlots(staff, absent, extra, periods) {
    var rows = staff.filter(function (s) { return absent.indexOf(s.name) !== -1; });
    if (extra) rows = rows.concat(extra);
    var out = [];
    for (var p = 1; p <= periods; p++) {
      rows.forEach(function (r) {
        if (r.codes[p]) out.push({ key: r.name + '|' + p, period: p, code: r.codes[p], from: r });
      });
    }
    return out;
  }
  function coverOptions(slot, staff, absent, picks) {
    return staff.filter(function (s) {
      if (absent.indexOf(s.name) !== -1 || s.codes[slot.period]) return false;
      return !Object.keys(picks).some(function (k) {
        return k !== slot.key && picks[k] === s.name && Number(k.split('|').pop()) === slot.period;
      });
    }).map(function (s) {
      var given = Object.keys(picks).filter(function (k) { return k !== slot.key && picks[k] === s.name; }).length;
      var classes = Object.keys(s.codes).filter(function (p) { return s.codes[p]; }).length;
      return { name: s.name, short: s.short, classes: classes, given: given, same: s.department === slot.from.department, mayBeOut: !classes };
    }).sort(function (a, b) {
      return (a.mayBeOut - b.mayBeOut) || (b.same - a.same) || (a.given - b.given) || (a.classes + a.given - b.classes - b.given) || a.short.localeCompare(b.short);
    });
  }
  /* Shares classes out fairly: fewest covers so far, then own subject, then the lighter day.
     Never chooses someone with no classes that day, because they may not be in school. */
  function suggestCover(slots, staff, absent, picks) {
    var out = {};
    slots.forEach(function (s) { if (picks[s.key]) out[s.key] = picks[s.key]; });
    slots.forEach(function (slot) {
      if (out[slot.key]) return;
      var best = coverOptions(slot, staff, absent, out).filter(function (o) { return !o.mayBeOut; })
        .sort(function (a, b) { return a.given - b.given || b.same - a.same || a.classes - b.classes || a.short.localeCompare(b.short); })[0];
      if (best) out[slot.key] = best.name;
    });
    return out;
  }
  function coverText(dayLabel, slots, staff, absent, picks) {
    function short(name) { var s = staff.filter(function (x) { return x.name === name; })[0]; return s ? s.short : name; }
    return ['Cover for ' + dayLabel].concat(absent.length ? ['Absent: ' + absent.map(short).join(', ')] : [], [''], slots.map(function (s) {
      return 'Period ' + s.period + ': ' + s.code + (s.from.room && s.from.room !== 'TBC' ? ', ' + s.from.room : '') + ' - ' + (picks[s.key] ? short(picks[s.key]) : 'cover needed');
    })).join('\n');
  }

  /* ---- Class visits: the last one for each teacher. Names are typed by hand on the form. ---- */
  function visitCoverage(staff, visits) {
    return staff.map(function (s) {
      var surname = new RegExp('(^|[^a-z])' + s.short.toLowerCase() + '($|[^a-z])');
      var mine = visits.filter(function (v) {
        return (!v.metadata || v.metadata.status !== 'draft') && surname.test(String((v.data && v.data.teacher) || '').toLowerCase());
      });
      var last = mine.map(function (v) { return String((v.data && v.data.date) || v.created_at || '').slice(0, 10); }).sort().pop() || '';
      return { name: s.name, short: s.short, count: mine.length, last: last };
    });
  }

  /* ---- The week's briefing ---- */
  function briefingText(o) {
    function when(iso) { return parseYmd(iso).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }); }
    var out = [];
    if (o.focus) out.push('Focus this week: ' + o.focus, '');
    function part(title, rows) { if (rows.length) out.push(title, rows.join('\n'), ''); }
    part('This week', o.events.map(function (e) { return '- ' + when(e.date) + ': ' + e.title; }));
    if (o.meeting) {
      out.push('Next meeting', '- ' + when(o.meeting.date) + ': ' + (o.meeting.code ? o.meeting.code + ', ' : '') + o.meeting.title);
      if (o.meeting.prep.length) out.push('Please bring or prepare:', o.meeting.prep.map(function (x) { return '- ' + x; }).join('\n'));
      out.push('');
    }
    part('Coming up', o.later.map(function (e) { return '- ' + when(e.date) + ': ' + e.title; }));
    return out.join('\n').trim() || 'Nothing is on the calendar for this week.';
  }

  /* ---- Weeks ahead: how much lands in each, so a busy one shows early. ----
     kind(e) names the lane, off(date) is true when school is shut. */
  function weekLoad(events, monday, weeks, kind, off) {
    var out = [];
    for (var i = 0; i < weeks; i++) {
      var from = addDays(monday, i * 7);
      var a = ymd(from);
      var b = ymd(addDays(from, 6));
      var list = events.filter(function (e) { var d = String(e.date).slice(0, 10); return d >= a && d <= b; })
        .sort(function (x, y) { return String(x.date).localeCompare(String(y.date)); });
      var shut = [0, 1, 2, 3, 4].filter(function (n) { return off(addDays(from, n)); }).length;
      out.push({ from: a, to: b, events: list, shut: shut, kinds: list.map(kind) });
    }
    // Busy means clearly above the usual week, not just the biggest of a quiet run.
    var open = out.filter(function (w) { return w.shut < 5; });
    var mean = open.reduce(function (n, w) { return n + w.events.length; }, 0) / (open.length || 1);
    out.forEach(function (w) { w.busy = w.events.length >= 3 && w.events.length >= mean * 1.5; });
    return out;
  }

  /* ---- Find a time: who is free in each period of the week. ----
     staff: [{ name, short, week: { Monday: { 1: '1A' } } }] */
  function commonFree(staff, days, periodsForDay) {
    var out = {};
    days.forEach(function (day) {
      out[day] = {};
      for (var p = 1; p <= periodsForDay(day); p++) {
        var busy = staff.filter(function (s) { return (s.week[day] || {})[p]; });
        out[day][p] = { busy: busy.map(function (s) { return s.short; }), free: staff.length - busy.length, all: staff.length > 0 && !busy.length };
      }
    });
    return out;
  }
  // People with nothing at all on a day may not be in school then.
  function emptyDays(staff, days) {
    var out = [];
    staff.forEach(function (s) {
      days.forEach(function (d) { var w = s.week[d] || {}; if (!Object.keys(w).some(function (p) { return w[p]; })) out.push({ short: s.short, day: d }); });
    });
    return out;
  }

  /* ---- Repeating tasks: each makes one task a week, on its day, once. ---- */
  function dueRepeats(repeats, today, isOpen) {
    var monday = addDays(today, today.getDay() === 0 ? -6 : 1 - today.getDay());
    return repeats.map(function (r) {
      var on = addDays(monday, r.day - 1);
      return { id: r.id, title: r.title, high: !!r.high, date: ymd(on), ok: ymd(on) >= ymd(today) && (r.last || '') < ymd(on) && isOpen(on) };
    }).filter(function (r) { return r.ok; });
  }

  /* ---- Agendas: one line each, with any "(20 min)" read as its time. ---- */
  function agendaItems(text) {
    return String(text || '').split(/\n+/).map(function (l) { return l.replace(/^[\s•*\-–]+/, '').trim(); }).filter(Boolean).map(function (l) {
      var m = /\(?\b(\d{1,3})\s*min(?:ute)?s?\b\)?/i.exec(l);
      // Only a time in brackets comes out of the wording: "spend 5 mins on X" still needs it.
      return { title: m && /^\(.*\)$/.test(m[0]) ? l.replace(m[0], '').replace(/\s+/g, ' ').trim() || l : l, minutes: m ? Number(m[1]) : 0 };
    });
  }
  function minutesText(o) {
    var out = [o.title, o.date, ''];
    o.items.forEach(function (it, i) {
      out.push((i + 1) + '. ' + it.title);
      if (it.notes) out.push(it.notes);
      if (it.actions) out.push('Actions:', it.actions.split(/\n+/).filter(Boolean).map(function (a) { return '- ' + a; }).join('\n'));
      out.push('');
    });
    return out.join('\n').trim();
  }

  /* ---- Search: every word must appear; earlier and whole-word matches rank higher. ---- */
  function search(items, query, limit) {
    var words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return items.map(function (it, i) {
      var label = it.label.toLowerCase();
      var hay = label + ' ' + String(it.more || '').toLowerCase();
      var score = 0;
      var ok = words.every(function (w) {
        if (hay.indexOf(w) === -1) return false;
        var at = label.indexOf(w);
        score += at === 0 ? 4 : at > 0 && /[^a-z0-9]/.test(label[at - 1]) ? 3 : at > 0 ? 2 : 1;
        return true;
      });
      return ok ? { it: it, s: score + (label === words.join(' ') ? 5 : 0), i: i } : null;
    }).filter(Boolean).sort(function (a, b) { return b.s - a.s || a.i - b.i; }).slice(0, limit || 20).map(function (x) { return x.it; });
  }

  global.FHDashboardCore = {
    ymd: ymd, parseYmd: parseYmd, addDays: addDays,
    parseCapture: parseCapture, rankTasks: rankTasks, groupTasks: groupTasks, suggestPlan: suggestPlan,
    coverSlots: coverSlots, coverOptions: coverOptions, suggestCover: suggestCover, coverText: coverText,
    visitCoverage: visitCoverage, briefingText: briefingText, search: search,
    weekLoad: weekLoad, commonFree: commonFree, emptyDays: emptyDays, dueRepeats: dueRepeats, agendaItems: agendaItems, minutesText: minutesText
  };
})(typeof window !== 'undefined' ? window : this);
