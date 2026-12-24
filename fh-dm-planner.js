/* The Head Hub's view of the same year document as the staff PLI planner.
   A card's priorities are the agenda in order, never a separate copy. */
(function () {
  'use strict';
  var service = window.DmPlannerService;
  var $ = function (id) { return document.getElementById(id); };
  var board = $('dpBoard');
  var calendar = $('dpCalendar');
  var editor = $('dpEditor');
  var types = document.querySelectorAll('[data-type]');
  var plan, year, all, visible, next, active, first, busy, editable;
  var filter = 'all';
  var timer, scrollFrame;
  var icons = {
    left: 'M15 6l-6 6 6 6', right: 'M9 6l6 6-6 6', plus: 'M12 5v14M5 12h14',
    close: 'M6 6l12 12M18 6L6 18', up: 'M5 11l7-7 7 7M12 4v16',
    search: 'M16.5 16.5L21 21M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0',
    book: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5Q17 3 12 6v14',
    refresh: 'M21 11a9 9 0 1 0-2 7M21 4v7h-7',
    edit: 'M14 6l4 4M4 20l5-1L21 7l-4-4L5 15z',
    person: 'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M5 21v-2a7 5 0 0 1 14 0v2',
    share: 'M11 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M1 20a6 5 0 0 1 12 0M15 4a4 4 0 0 1 0 8m1 3q6 0 6 5',
    mod: 'M12 2L2 8l10 6 10-6zM2 12l10 6 10-6M2 16l10 6 10-6',
    prep: 'M9 5H5v16h14V5h-4M9 3h6v4H9zM9 14l2 2 4-5',
    note: 'M4 3h16v13l-5 5H4zM15 21v-5h5M8 8h8M8 12h5',
    bell: 'M5 11a7 7 0 0 1 14 0v3l2 3H3l2-3zM10 20q2 2 4 0M12 2v2',
    moon: 'M21 13a9 9 0 1 1-10-10 8 8 0 0 0 10 10',
    sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2',
    copy: 'M9 9h12v12H9zM5 15H3V3h12v2', check: 'M4 12l5 5L20 6'
  };
  function icon(key) {
    return '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' + icons[key] + '"/></svg>';
  }
  function esc(value) {
    return String(value == null ? '' : value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function today() {
    var d = new Date();
    return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
  }
  function format(iso, options) {
    var d = new Date(iso + 'T12:00:00');
    return isNaN(d) ? 'Undated' : d.toLocaleDateString('en-GB', options || { weekday: 'short', day: 'numeric', month: 'short' });
  }
  function label(m) {
    if (m.code === 'MOD 3' && m.id === 'mod-3-prelim') return 'MOD 3P';
    if (m.code === 'MOD 3' && m.id === 'mod-3-interim') return 'MOD 3C';
    return m.code || m.type;
  }
  function lines(text, prep) {
    return String(text || '').split(prep ? /[;\n]+/ : /\n/).map(function (s) {
      return s.trim().replace(/^(?:[•●▪]|[-*]\s+|\d+[.)]\s+)\s*/, '');
    }).filter(Boolean);
  }
  function recorded(m) { return m.status === 'held' || m.status === 'actions-closed'; }
  function actions(m) { return m.actionsAgreed === '(Complete after meeting)' ? '' : m.actionsAgreed; }
  function notify(message) {
    clearTimeout(timer);
    $('dpToast').textContent = message;
    timer = setTimeout(function () { $('dpToast').textContent = ''; }, 3800);
  }
  function theme() {
    var dark = document.documentElement.getAttribute('data-db-theme') === 'dark';
    $('dpTheme').innerHTML = icon(dark ? 'sun' : 'moon');
    $('dpTheme').title = 'Use ' + (dark ? 'light' : 'dark') + ' theme';
    $('dpTheme').setAttribute('aria-label', $('dpTheme').title);
  }
  function sync(text) {
    $('dpSync').innerHTML = icon('share') + esc(text);
  }
  function isMatch(m) {
    var term = $('dpTerm').value;
    var q = $('dpSearch').value.trim().toLowerCase();
    if (term && term !== m.term) return false;
    if (filter !== 'all' && filter !== m.type) return false;
    return !q || [label(m), m.code, m.title, m.lead, m.date, format(m.date), m.grandChallenges, m.qiRefs,
      m.agenda, m.preparation, m.reminders, m.intendedOutcomes, m.trackingEntered, m.collegialActivity,
      m.minutes, m.notes, actions(m)].join(' ').toLowerCase().includes(q);
  }

  // Every marked date is a real session. Use IDs, as the two MOD 3s have the same code.
  function drawYear() {
    if (window.renderPliQuality) window.renderPliQuality(all, jump);
    else document.getElementById('pliMonths').textContent = 'QA activities unavailable. Open the full calendar below.';
    $('dpYear').hidden = !all.length;
    var jumpMeeting = next || all[all.length - 1];
    if (!jumpMeeting) return;
    $('dpNext').innerHTML = '<span>' + (next ? 'Next meeting' : 'Last meeting') + '</span><strong>' +
      esc(label(jumpMeeting)) + ' <i>·</i> ' + esc(format(jumpMeeting.date)) + '</strong>' + icon('right');
    var groups = [];
    all.forEach(function (m) {
      var key = String(m.date).slice(0,7);
      var group = groups[groups.length - 1];
      if (!group || group.key !== key) {
        group = { key: key, items: [] };
        groups.push(group);
      }
      group.items.push(m);
    });
    calendar.innerHTML = groups.map(function (g) {
      return '<div class="dp-month" style="--days:' + g.items.length + '"><b>' +
        esc(format(g.items[0].date, { month: 'short' })) + '</b><div>' + g.items.map(function (m) {
          var hint = esc([label(m), format(m.date), m.title].join(', '));
          return '<button type="button" data-jump="' + esc(m.id) + '" title="' + hint + '" aria-label="' + hint + '" class="' +
            (m.type === 'MOD' ? 'moderation ' : '') + (m === next ? 'upcoming' : m.date < today() ? 'past' : '') +
            '"><i></i><span>' + esc(format(m.date, { day: 'numeric' })) + '</span></button>';
        }).join('') + '</div></div>';
    }).join('');
  }

  function card(m) {
    var agenda = lines(m.agenda);
    var mod = m.type === 'MOD';
    var tag = m === next ? (m.date === today() ? 'Today' : 'Up next') :
      m.status === 'actions-closed' ? 'Actions closed' : recorded(m) ? 'Held' : m.date < today() ? 'Past' : '';
    var detail = [
      [recorded(m) && actions(m), 'Actions agreed', 'check', 'record', 'actionsAgreed'],
      [m.preparation, 'Preparation', 'prep', 'prep', 'preparation'],
      [m.trackingEntered, 'Tracking', 'note', 'prep', 'trackingEntered'],
      [m.intendedOutcomes, 'Outcomes', 'check', 'prep', 'intendedOutcomes']
    ].find(function (d) { return d[0] && d[0].trim(); }) || ['', 'Preparation', 'prep', 'prep', 'preparation'];
    var details = lines(detail[0], detail[4] === 'preparation');
    var challenges = (m.grandChallenges || []).map(function (x) { return '<span>' + esc(x) + '</span>'; }).join('');
    var reminders = lines(m.reminders);
    var code = esc(label(m));
    return '<article class="dp-card' + (mod ? ' is-mod' : '') + (m === next ? ' is-next' : '') +
      '" data-id="' + esc(m.id) + '" aria-label="' + code + ', ' + esc(format(m.date)) + '">' +
      '<button type="button" class="dp-summary" data-tab="plan">' +
      '<span class="dp-meta"><span class="dp-code">' + icon(mod ? 'mod' : 'share') + code + '</span>' +
      '<span>' + (mod ? 'Moderation' : 'Department') + '</span>' +
      (tag ? '<span class="dp-state">' + esc(tag) + '</span>' : '') + '</span>' +
      '<time datetime="' + esc(m.date) + '">' + esc(format(m.date)) + '</time>' +
      '<span class="dp-title">' + esc(m.title || 'Untitled meeting') + '</span></button>' +
      '<div class="dp-content">' +
      '<button type="button" class="dp-priorities" data-tab="plan" data-field="agenda">' +
      '<span class="dp-section">Priorities' + (agenda.length > 3 ? '<small>+' + (agenda.length - 3) + ' more</small>' : '') + '</span>' +
      (agenda.length ? agenda.slice(0,3).map(function (item, i) {
        return '<span class="dp-point"><b>' + (i + 1) + '</b><span>' + esc(item) + '</span></span>';
      }).join('') : '<span class="dp-blank">' + (editable ? icon('plus') + 'Set priorities' : 'No priorities yet') + '</span>') +
      '</button>' +
      '<div class="dp-context">' +
      (reminders.length ? '<button type="button" class="dp-reminder" data-tab="prep" data-field="reminders">' +
        icon('bell') + '<span>' + esc(reminders.join(' · ')) + '</span></button>' : '') +
      '<button type="button" class="dp-detail" data-tab="' + detail[3] + '" data-field="' + detail[4] + '">' +
      '<span class="dp-section">' + icon(detail[2]) + detail[1] + '</span><span>' +
      esc(details.join(' · ') || (editable ? 'Add preparation' : 'Nothing listed')) + '</span></button></div>' +
      (challenges ? '<div class="dp-labels">' + challenges + '</div>' : '') +
      '</div><div class="dp-foot"><span>' + icon('person') + esc(m.lead || 'No lead') + '</span>' +
      '<button type="button" class="dp-btn" data-tab="plan" aria-label="' + (editable ? 'Edit ' : 'View ') + code + '">' +
      icon(editable ? 'edit' : 'book') + (editable ? 'Edit plan' : 'View plan') + '</button></div></article>';
  }

  // Measure after layout so the arrows and visible range also work when the
  // sidebar slides or the iPad changes orientation.
  function position() {
    if (!board.firstElementChild || board.hidden) return;
    var start = board.getBoundingClientRect().left;
    var right = start + board.clientWidth;
    var onScreen = Array.from(board.children).filter(function (el) {
      var r = el.getBoundingClientRect();
      return (r.left + r.right) / 2 >= start && (r.left + r.right) / 2 <= right;
    });
    if (!onScreen.length) return;
    first = onScreen[0];
    var a = visible.findIndex(function (m) { return m.id === first.dataset.id; }) + 1;
    var b = a + onScreen.length - 1;
    $('dpRange').textContent = (a === b ? a : a + '–' + b) + ' of ' + visible.length;
    $('dpPrevious').disabled = board.scrollLeft < 2;
    $('dpForward').disabled = board.scrollLeft + board.clientWidth >= board.scrollWidth - 2;
    calendar.querySelectorAll('[data-jump]').forEach(function (el) {
      el.classList.toggle('in-view', onScreen.some(function (node) { return node.dataset.id === el.dataset.jump; }));
    });
  }
  function scrollToMeeting(id, instant) {
    var item = Array.from(board.children).find(function (node) { return node.dataset.id === id; });
    if (!item) return;
    var smooth = !instant && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    board.scrollTo({ left: item.offsetLeft, behavior: smooth ? 'smooth' : 'instant' });
    if (active) active.classList.remove('is-picked');
    active = item;
    if (id && id !== (next && next.id)) item.classList.add('is-picked');
    var pin = Array.from(calendar.querySelectorAll('[data-jump]')).find(function (el) { return el.dataset.jump === id; });
    if (pin && calendar.scrollWidth > calendar.clientWidth) {
      calendar.scrollLeft += pin.getBoundingClientRect().left - calendar.getBoundingClientRect().left - calendar.clientWidth / 2;
    }
    position();
  }
  function step(delta) {
    if (!first) return;
    var item = delta === 1 ? first.nextElementSibling : first.previousElementSibling;
    if (item) scrollToMeeting(item.dataset.id);
  }
  function resetFilters() {
    filter = 'all';
    $('dpTerm').value = '';
    $('dpSearch').value = '';
  }
  function render(id) {
    visible = all.filter(isMatch);
    types.forEach(function (btn) {
      btn.setAttribute('aria-pressed', btn.dataset.type === filter);
      btn.querySelector('span').textContent = all.filter(function (m) {
        return btn.dataset.type === 'all' || m.type === btn.dataset.type;
      }).length;
    });
    first = null;
    board.innerHTML = visible.map(card).join('');
    board.hidden = !visible.length;
    $('dpEmpty').hidden = !!visible.length;
    document.querySelector('.dp-controls').hidden = !visible.length;
    $('dpGuide').hidden = !visible.length;
    if (!visible.length) {
      $('dpEmpty').innerHTML = all.length ? 'No matching meetings. <button type="button" class="dp-btn" data-reset>Clear filters</button>' :
        (editable ? 'No meetings yet. Choose New meeting to plan your first session.' : 'No meetings yet.');
      return;
    }
    var target = visible.find(function (m) { return m.id === id; }) ||
      (!$('dpSearch').value && visible.find(function (m) { return m.date >= today() && !recorded(m); })) ||
      visible[$('dpSearch').value ? 0 : visible.length - 1];
    scrollToMeeting(target.id, true);
  }
  function jump(id) {
    if (visible.some(function (m) { return m.id === id; })) scrollToMeeting(id);
    else { resetFilters(); render(id); }
  }
  function termOptions(selected) {
    return (plan.terms || []).map(function (t) {
      return '<option value="' + esc(t.id) + '"' + (selected === t.id ? ' selected' : '') + '>' + esc(t.label) + '</option>';
    }).join('');
  }
  function show(data, id) {
    plan = data;
    all = data.meetings.slice().sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
    next = all.find(function (m) { return m.date >= today() && !recorded(m); });
    $('dpSession').textContent = ['Professional Learning and Improvement Meetings', plan.faculty, (plan.schoolYear || year).replace('-', '–')].filter(Boolean).join(' · ');
    $('dpMeetings').hidden = false;
    $('dpNew').hidden = !editable;
    $('dpTerm').innerHTML = '<option value="">All terms</option>' + termOptions($('dpTerm').value);
    $('dpTerm').hidden = !plan.terms || !plan.terms.length;
    drawYear();
    render(id);
    sync(!editable ? 'View only' : !service.isCloudEnabled() ? 'On this device' : 'Faculty plan');
  }

  /* The editor holds a draft until Save. Switching sections never rebuilds
     the fields, so text and the order of the priorities are kept intact. */
  var original, initial, saving = false;
  var form;
  function field(name, title, value, type, required) {
    var start = '<label class="dp-field">' + title;
    var attrs = ' name="' + name + '"' + (required ? ' required' : '');
    if (typeof type === 'number') return start + '<textarea rows="' + type + '"' + attrs + '>' + esc(value) + '</textarea></label>';
    return start + '<input type="' + (type || 'text') + '"' + attrs + ' value="' + esc(value) + '"></label>';
  }
  function select(name, title, value, options) {
    return '<label class="dp-field">' + title + '<select name="' + name + '">' + Object.keys(options).map(function (key) {
      return '<option value="' + esc(key) + '"' + (key === value ? ' selected' : '') + '>' + esc(options[key]) + '</option>';
    }).join('') + '</select></label>';
  }
  function priority(value) {
    return '<li><textarea rows="2" placeholder="Add an agenda item">' + esc(value) + '</textarea>' +
      (editable ? '<button type="button" data-promote title="Move to the top">' + icon('up') + '</button>' +
        '<button type="button" data-remove title="Remove item">' + icon('close') + '</button>' : '') + '</li>';
  }
  function numberRows() {
    $('dpItems').querySelectorAll('li').forEach(function (el, i) {
      el.querySelector('textarea').setAttribute('aria-label', 'Priority ' + (i + 1));
      if (!editable) return;
      el.querySelector('[data-promote]').disabled = i === 0;
      el.querySelector('[data-promote]').setAttribute('aria-label', 'Move priority ' + (i + 1) + ' to the top');
      el.querySelector('[data-remove]').setAttribute('aria-label', 'Remove priority ' + (i + 1));
    });
  }
  function tab(name, fieldName) {
    form.querySelectorAll('[data-section]').forEach(function (el) { el.hidden = el.dataset.section !== name; });
    form.querySelectorAll('[data-view]').forEach(function (btn) {
      btn.setAttribute('aria-pressed', btn.dataset.view === name);
    });
    var pane = $('dpPane');
    pane.scrollTop = 0;
    if (!fieldName) return;
    var input = fieldName === 'agenda' ? $('dpItems').querySelector('textarea') : form.elements.namedItem(fieldName);
    if (!input) return;
    input.focus({ preventScroll: true });
    pane.scrollTop = input.getBoundingClientRect().top - pane.getBoundingClientRect().top + pane.scrollTop - 60;
  }
  function snapshot() {
    var fields = {};
    form.querySelectorAll('[name]:not([type=checkbox])').forEach(function (el) {
      fields[el.name] = el.value.trim();
    });
    fields.qiRefs = fields.qiRefs.split(/[,/]/).map(function (s) { return s.trim(); }).filter(Boolean);
    fields.grandChallenges = Array.from(form.querySelectorAll('[name=challenge]:checked'), function (el) { return el.value; });
    fields.agenda = Array.from($('dpItems').querySelectorAll('textarea'), function (el) {
      return el.value.trim();
    }).filter(Boolean).map(function (line) { return '• ' + line; }).join('\n');
    return fields;
  }
  function equal(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  function changed() { return editor.open && !equal(initial, snapshot()); }
  function newMeeting() {
    return { type: filter === 'MOD' ? 'MOD' : 'DM', status: 'upcoming', term: $('dpTerm').value,
      grandChallenges: [], qiRefs: [] };
  }
  function open(m, section, fieldName) {
    original = m;
    m = m || newMeeting();
    var items = lines(m.agenda);
    var challenges = Array.from(new Set(['Progress', 'Wellbeing', 'Inclusion'].concat(m.grandChallenges || [])));
    var title = !original ? 'New meeting' : label(m) + ' · ' + format(m.date);
    editor.innerHTML = '<form id="dpForm" novalidate>' +
      '<header class="dp-editor-head"><div><h2 id="dpEditorTitle">' + esc(title) + '</h2>' +
      '<p>' + icon('share') + (editable ? 'Changes are shared with faculty' : 'Shared faculty plan · View only') + '</p></div>' +
      '<button type="button" aria-label="Close" data-cancel>' + icon('close') + '</button></header>' +
      '<div class="dp-tabs" role="group" aria-label="Meeting details">' +
      '<button type="button" data-view="plan">Meeting plan</button>' +
      '<button type="button" data-view="prep">Preparation</button>' +
      '<button type="button" data-view="record">Follow-up</button></div>' +
      '<div class="dp-pane" id="dpPane">' +
      '<fieldset data-section="plan">' +
      field('title', 'Meeting focus', m.title, 'text', true) +
      '<div class="dp-pair">' + field('date', 'Date', m.date, 'date', true) +
      select('type', 'Type', m.type, { DM: 'PLI', MOD: 'Moderation' }) + '</div>' +
      '<div class="dp-pair">' + field('code', 'Meeting code', m.code, 'text', true) + field('lead', 'Lead', m.lead) + '</div>' +
      '<div class="dp-agenda-title"><h3>Agenda &amp; priorities</h3>' +
      (editable ? '<button type="button" class="dp-btn" data-add>' + icon('plus') + 'Add item</button>' : '') +
      '</div><p>The first three items appear on the card.</p>' +
      '<ol id="dpItems">' + (items.length ? items : ['']).map(priority).join('') + '</ol>' +
      '<h3>Grand challenges</h3><div class="dp-challenges">' + challenges.map(function (x) {
        return '<label><input type="checkbox" name="challenge" value="' + esc(x) + '"' +
          ((m.grandChallenges || []).includes(x) ? ' checked' : '') + '>' + esc(x) + '</label>';
      }).join('') + '</div>' +
      '<div class="dp-pair">' + field('qiRefs', 'QI references', (m.qiRefs || []).join(', ')) +
      ((plan.terms || []).length ? '<label class="dp-field">Term<select name="term"><option value="">Unassigned</option>' +
        termOptions(m.term) + '</select></label>' : '') + '</div></fieldset>' +
      '<fieldset data-section="prep">' + field('preparation', 'Preparation required', m.preparation, 4) +
      field('reminders', 'Reminders and deadlines', m.reminders, 3) +
      field('collegialActivity', 'Collegial working', m.collegialActivity, 3) +
      field('intendedOutcomes', 'Intended outcomes', m.intendedOutcomes, 3) +
      field('trackingEntered', 'Tracking to enter', m.trackingEntered, 3) + '</fieldset>' +
      '<fieldset data-section="record">' +
      '<div class="dp-pair">' + select('status', 'Status', m.status, {
        upcoming: 'Planned', held: 'Held', 'actions-closed': 'Actions closed'
      }) + field('targetDate', 'Target date', m.targetDate) + '</div>' +
      field('minutes', 'Planner minutes', m.minutes, 6) + field('actionsAgreed', 'Actions agreed', actions(m), 4) +
      field('notes', 'Shared working notes', m.notes, 4) + '</fieldset></div>' +
      '<div id="dpError" role="alert" hidden></div>' +
      '<footer><button type="button" class="dp-btn" data-cancel>' + (editable ? 'Cancel' : 'Close') + '</button>' +
      (editable ? '<button type="submit" class="dp-btn dp-primary">Save meeting</button>' : '') +
      '</footer></form>';
    form = $('dpForm');
    if (!editable) form.querySelectorAll('fieldset').forEach(function (el) { el.disabled = true; });
    numberRows();
    initial = snapshot();
    tab(section || 'plan');
    editor.showModal();
    sizeEditor();
    if (fieldName) tab(section, fieldName);
    else if (!original) form.elements.namedItem('title').focus();
  }

  function closeEditor() {
    if (saving) return;
    if (changed()) {
      $('dpError').hidden = false;
      $('dpError').innerHTML = 'Discard unsaved changes? <button type="button" data-discard>Discard</button>' +
        '<button type="button" data-stay>Keep editing</button>';
      $('dpError').querySelector('[data-stay]').focus();
    } else editor.close();
  }
  function sizeEditor() {
    var v = window.visualViewport;
    if (!editor.open || !v) return;
    // In iPad Safari 100dvh still includes the keyboard.
    var reduced = v.scale === 1 && v.height < window.innerHeight - 80;
    editor.style.height = reduced ? Math.floor(v.height) + 'px' : '';
    editor.style.top = reduced ? Math.round(v.offsetTop) + 'px' : '';
    editor.classList.toggle('is-short', reduced && v.height < 490);
  }
  function markError(message) {
    $('dpError').textContent = message;
    $('dpError').hidden = false;
  }
  function validate(fields) {
    var missing = ['title', 'date', 'code'].find(function (name) { return !fields[name]; });
    if (!missing) return true;
    tab('plan', missing);
    markError('Enter ' + { title: 'a meeting focus', date: 'a date', code: 'a meeting code' }[missing] + ' before saving.');
    return false;
  }

  // The service stores the whole year. Read it again and only change the
  // fields edited here, so a colleague's work in another card is preserved.
  async function save() {
    if (!editable || saving) return;
    var fields = snapshot();
    if (!validate(fields)) return;
    if (original && !changed()) { editor.close(); return; }
    var submit = form.querySelector('[type=submit]');
    saving = true;
    submit.textContent = 'Saving…';
    $('dpError').hidden = true;
    form.inert = true;
    try {
      var fresh = await service.loadPlanner(year);
      var meeting;
      if (original) {
        meeting = fresh.meetings.find(function (m) { return m.id === original.id; });
        if (!meeting) throw new Error('This meeting has been removed elsewhere. Copy your edits before refreshing.');
        Object.keys(fields).forEach(function (key) {
          if (equal(fields[key], initial[key])) return;
          if (!equal(meeting[key], original[key]) && !equal(meeting[key], fields[key])) {
            throw new Error('This meeting has changed on another device. Copy your edits before refreshing the planner.');
          }
          meeting[key] = fields[key];
        });
      } else {
        meeting = Object.assign({ id: 'm-' + window.crypto.randomUUID() }, fields);
        fresh.meetings.push(meeting);
      }
      if (!original || fields.date !== original.date) {
        meeting.dateLabel = format(fields.date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
      }
      await service.savePlanner(fresh, year);
      editor.close();
      if (!isMatch(meeting)) resetFilters();
      show(fresh, meeting.id);
      notify(label(meeting) + ' saved');
    } catch (e) {
      markError(e.message || 'Could not save. Your edits are still here. Try again.');
    } finally {
      form.inert = false;
      submit.textContent = 'Save meeting';
      saving = false;
    }
  }
  editor.addEventListener('cancel', function (e) { e.preventDefault(); closeEditor(); });
  editor.addEventListener('submit', function (e) { e.preventDefault(); save(); });
  editor.addEventListener('change', function (e) {
    if (e.target.name === 'date' && form.elements.namedItem('term')) {
      var term = plan.terms.find(function (t) { return t.start <= e.target.value && t.end >= e.target.value; });
      form.elements.namedItem('term').value = term ? term.id : '';
    }
  });
  editor.addEventListener('click', function (e) {
    if (saving) return;
    var b = e.target.closest('button');
    if (e.target === editor || (b && b.hasAttribute('data-cancel'))) { closeEditor(); return; }
    if (!b) return;
    if (b.dataset.view) tab(b.dataset.view);
    else if (b.hasAttribute('data-stay')) $('dpError').hidden = true;
    else if (b.hasAttribute('data-discard')) editor.close();
    else if (editable && b.hasAttribute('data-add')) {
      $('dpItems').insertAdjacentHTML('beforeend', priority(''));
      numberRows();
      $('dpItems').lastElementChild.querySelector('textarea').focus();
    } else if (editable && b.hasAttribute('data-promote')) {
      var row = b.closest('li');
      $('dpItems').prepend(row);
      numberRows();
      row.querySelector('textarea').focus();
    } else if (editable && b.hasAttribute('data-remove')) {
      b.closest('li').remove();
      numberRows();
      form.querySelector('[data-add]').focus();
    }
  });
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', sizeEditor);
    window.visualViewport.addEventListener('scroll', sizeEditor);
  }
  window.addEventListener('beforeunload', function (e) {
    if (!changed()) return;
    e.preventDefault();
    e.returnValue = '';
  });

  async function load() {
    if (busy || editor.open || !window.__authReady || !window.fhCanManage()) return;
    busy = true;
    $('dpReload').disabled = true;
    $('dpNew').disabled = true;
    $('dpProblem').hidden = true;
    sync('Loading…');
    try {
      year = service.getSchoolYear();
      var data = await service.loadPlanner(year);
      editable = await service.ensureCanManage();
      show(data, first && first.dataset.id);
    } catch (e) {
      $('dpProblem').textContent = 'Could not load the latest planner. Check your connection and use Refresh to try again.';
      $('dpProblem').hidden = false;
      sync(plan ? 'Last loaded plan' : 'Unavailable');
    } finally {
      busy = false;
      $('dpReload').disabled = false;
      $('dpNew').disabled = false;
    }
  }
  document.querySelectorAll('[data-icon]').forEach(function (el) {
    el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon));
  });
  types.forEach(function (el) {
    el.addEventListener('click', function () { filter = el.dataset.type; render(); });
  });
  $('dpSearch').addEventListener('input', function () { render(); });
  $('dpTerm').addEventListener('change', function () { render(); });
  $('dpReload').addEventListener('click', load);
  $('dpTheme').addEventListener('click', function () {
    var root = document.documentElement;
    var mode = root.getAttribute('data-db-theme') === 'dark' ? 'light' : 'dark';
    root.setAttribute('data-db-theme', mode);
    try { localStorage.setItem('fh-theme', mode); } catch (e) { /* unavailable storage */ }
    theme();
  });
  $('dpPrevious').addEventListener('click', function () { step(-1); });
  $('dpForward').addEventListener('click', function () { step(1); });
  $('dpNew').addEventListener('click', function () { if (editable && !busy) open(null); });
  $('dpNext').addEventListener('click', function () {
    resetFilters();
    render((next || all[all.length - 1]).id);
  });
  $('dpEmpty').addEventListener('click', function (e) {
    if (e.target.closest('[data-reset]')) { resetFilters(); render(); }
  });
  calendar.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-jump]');
    if (btn) jump(btn.dataset.jump);
  });
  board.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-tab]');
    if (!btn || busy) return;
    var id = btn.closest('[data-id]').dataset.id;
    open(visible.find(function (m) { return m.id === id; }), btn.dataset.tab, btn.dataset.field);
  });
  board.addEventListener('scroll', function () {
    if (scrollFrame) return;
    scrollFrame = requestAnimationFrame(function () { scrollFrame = null; position(); });
  }, { passive: true });
  board.addEventListener('keydown', function (e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'ArrowRight') step(1);
    else if (e.key === 'ArrowLeft') step(-1);
    else if (e.key === 'Home' || e.key === 'End') scrollToMeeting(visible[e.key === 'Home' ? 0 : visible.length - 1].id);
    else return;
    e.preventDefault();
    board.focus({ preventScroll: true });
  });
  if (window.ResizeObserver) new ResizeObserver(position).observe(board);
  window.addEventListener('pageshow', function (e) { if (e.persisted) load(); });
  theme();
  if (window.__authReady) load();
  else window.addEventListener('auth-guard-ready', load, { once: true });
})();
