/* Default Head Hub layout. The dashboard still owns the data, dialogs, and
   refresh cycle. Moving the existing panels preserves their forms and handlers. */
(function () {
  'use strict';
  var D = window.FHDash;
  if (!D) return;
  var Week = window.FHDashboardWeek;
  var FT = window.FacultyTimetableData;
  var esc = D.esc;
  var $ = function (id) { return document.getElementById(id); };
  var dash = $('dashboard');
  var top = dash.querySelector('.db-top');
  var boardHead = dash.querySelector('.db-board .db-card-head');
  var today = function () { return D.ymd(new Date()); };
  var area = 'today';
  var weekFrom = null;
  var mobileDay = null;
  var chosen = '';
  var saving = false;
  var filter = 'all';
  var dates = [];
  var paths = {
    today: 'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0',
    week: 'M3 5h18v15H3zM8 3v4m8-4v4M3 10h18M9 10v10m6-10v10',
    ahead: 'M4 4v16h16M7 15l5-6 3 3 6-8m-5 0h5v5',
    clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
    tasks: 'M4 6l1.5 1.5L8 4M4 12l1.5 1.5L8 10M4 18l1.5 1.5L8 16M12 6h8m-8 6h8m-8 6h8',
    add: 'M12 5v14M5 12h14',
    notes: 'M14 4H4v16h16V10M9 15l1-4 9-9 3 3-9 9-4 1z',
    sticky: 'M4 4h16v10l-6 6H4zM20 14h-6v6',
    event: 'M3 5h18v15H3zM8 3v4m8-4v4M3 10h18m-9 2v6m-3-3h6',
    screen: 'M2 4h20v13H2zM8 21h8m-4-4v4',
    briefing: 'M4 3h12v16a2 2 0 0 0 4 0V7h-4M4 3v16q0 2 2 2h12M8 8h4m-4 4h4m-4 4h2',
    timer: 'M20 14a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 6V2M9 2h6m4 5 1-1m-8 8 3-4',
    grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    inbox: 'M3 13l3-9h12l3 9v7H3zM3 13h5l2 3h4l2-3h5',
    right: 'M9 5l7 7-7 7', left: 'M15 5l-7 7 7 7',
    cover: 'M3 20a7 7 0 0 1 12-5M14 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0m3 9h6m-3-3v6',
    find: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6M10 6v4l2 1',
    check: 'M4 12l5 5L20 6', back: 'M8 5l-5 5 5 5m-5-5h12a5 5 0 0 1 0 10h-2',
    lock: 'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3m-4 4v3',
    flag: 'M5 21V4c5-4 9 4 15 0v10c-6 4-10-4-15 0',
    people: 'M14 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M3 20a7 7 0 0 1 14 0M17 4a4 4 0 0 1 0 8m1 2q4 1 4 6',
    budget: 'M20 8H5a2 2 0 0 1 0-4h12v4M3 6v12q0 2 2 2h15zM20 12h-5v4h5',
    close: 'M6 6l12 12M6 18L18 6'
  };
  function icon(name) {
    return '<svg class="ds-icon" aria-hidden="true" viewBox="0 0 24 24"><path d="' + paths[name] + '"/></svg>';
  }
  function button(attr, label, glyph, cls) {
    return '<button type="button" class="ds-btn ' + (cls || '') + '" ' + attr + '>' + (glyph ? icon(glyph) : '') + label + '</button>';
  }
  function segment(attr, label, active, glyph) {
    return button(attr + ' aria-pressed="' + active + '"', label, glyph);
  }
  function add(parent, tag, cls, html) {
    var el = document.createElement(tag);
    el.className = cls;
    el.innerHTML = html;
    parent.appendChild(el);
    return el;
  }
  function short(d) { return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); }

  // Keep the old dashboard available without changing anyone's saved settings.
  function switchLink() {
    var other = new URL(location.href);
    if (D.useDesk) other.searchParams.set('view', 'classic');
    else other.searchParams.delete('view');
    other.hash = '';
    return '<a class="db-btn ds-switch" href="' + esc(other.href) + '">' + (D.useDesk ? icon('back') + 'Classic view' : 'New dashboard') + '</a>';
  }
  if (!D.useDesk) {
    top.querySelector('.db-hello').insertAdjacentHTML('beforeend', switchLink());
    return;
  }
  if (!D.openPlan || !FT || !Week) return;
  function ptLink(iso) { return esc(window.fhNavHref('fh_notes.html') + '#pt-' + iso); }
  D.desk = { reveal: reveal, drawDay: drawDay, tileIcons: tileIcons, boardReady: boardReady, positionMobile: positionMobile, suggestToday: suggestToday, refreshInbox: refreshInbox, ptLink: ptLink };
  document.body.classList.add('desk');
  var views = add(top, 'nav', 'ds-toggle ds-views',
    segment('data-area="today"', 'Today', true, 'today') +
    segment('data-area="week"', 'Week planner', false, 'week') +
    segment('data-area="ahead"', 'Look ahead', false, 'ahead'));
  views.setAttribute('aria-label', 'Dashboard views');
  views.insertAdjacentHTML('beforeend', button('data-desk="jump" aria-haspopup="dialog" aria-label="Jump to a section"', '', 'grid', 'ds-jump'));
  var narrow = window.matchMedia('(max-width: 760px)');
  function arrangeViews() {
    // On a phone pin only the view switcher below the existing hub navigation.
    if (narrow.matches) top.after(views);
    else top.insertBefore(views, $('dbSearch'));
  }
  arrangeViews();
  narrow.addEventListener('change', arrangeViews);
  $('dbSearch').querySelector('span').textContent = 'Search or add';
  $('dbSearch').setAttribute('aria-label', 'Search, or add anything');
  $('dbAnnNew').insertAdjacentHTML('afterbegin', icon('add'));
  $('dbToolsOpen').insertAdjacentHTML('afterbegin', icon('grid'));
  $('dbCoverOpen').insertAdjacentHTML('afterbegin', icon('cover'));
  var boardTools = add(boardHead, 'div', 'ds-board-tools', button('data-desk="find"', 'Find a time', 'find'));
  boardTools.appendChild($('dbCoverOpen'));
  var shortCuts = add(dash, 'nav', 'ds-shortcuts',
    '<a class="ds-btn" href="' + esc(window.fhNavHref('fh_notes.html?new=1')) + '">' + icon('notes') + 'Meeting notes</a>' +
    button('data-desk="event"', 'Add event', 'event') +
    button('data-desk="timer"', 'Focus timer', 'timer') +
    button('data-desk="briefing"', 'Weekly briefing', 'briefing') +
    button('data-desk="wall"', 'Big screen', 'screen') +
    button('data-desk="panels"', 'Customise', 'grid') + switchLink());
  shortCuts.setAttribute('aria-label', 'Shortcuts');
  shortCuts.appendChild($('dbUpdated'));
  var todayBox = add(dash, 'div', 'ds-page ds-today', '');
  var weekBox = add(dash, 'section', 'ds-page ds-week', '');
  var aheadBox = add(dash, 'div', 'ds-page ds-ahead', '');
  var trend = add(aheadBox, 'section', 'ds-trend', '');
  weekBox.setAttribute('aria-label', 'My week planner');
  trend.setAttribute('aria-label', 'Calendar workload');
  todayBox.append($('dbNow'), $('dbTiles'), dash.querySelector('.db-row-top'), dash.querySelector('.db-row-work'), dash.querySelector('.db-row-sticky'));
  aheadBox.append(dash.querySelector('.db-ahead'), dash.querySelector('.db-row-plan'), dash.querySelector('.db-row-2'));
  add(aheadBox, 'div', 'db-card ds-empty', '<p>Your Look ahead panels are hidden.</p>' + button('data-desk="panels"', 'Choose panels', 'grid'));
  dash.appendChild(shortCuts);
  var pages = { today: todayBox, week: weekBox, ahead: aheadBox };
  Object.keys(pages).forEach(function (key) {
    pages[key].id = 'desk-' + key;
    views.querySelector('[data-area="' + key + '"]').setAttribute('aria-controls', pages[key].id);
  });

  /* One inbox. Both sources keep their own action handlers and polling. */
  var tray = dash.querySelector('.db-tray');
  var inboxHead = tray.querySelector('.db-card-head');
  var feed = add(tray, 'div', 'ds-feed', '');
  feed.setAttribute('role', 'region');
  feed.setAttribute('aria-label', 'Inbox items');
  feed.tabIndex = 0;
  feed.append($('dbNotes'), $('dbTodo'));
  $('dbTodoTitle').textContent = 'Inbox';
  $('dbTodoTitle').insertAdjacentHTML('afterbegin', icon('inbox'));
  var filters = add(inboxHead, 'div', 'ds-toggle ds-filters',
    segment('data-inbox="all"', 'All', true) +
    segment('data-inbox="actions"', 'Actions <b></b>', false) +
    segment('data-inbox="updates"', 'Updates <b></b>', false));
  filters.setAttribute('role', 'group');
  filters.setAttribute('aria-label', 'Filter inbox');
  filters.querySelector('[data-inbox="actions"] b').replaceWith($('dbTodoCount'));
  var noNotes = add(tray, 'p', 'db-note ds-no-notes', 'No new notifications.');
  function refreshInbox() {
    var n = $('dbNotes').querySelectorAll('.db-nt').length;
    filters.querySelector('[data-inbox="updates"] b').textContent = n;
    noNotes.hidden = n > 0 || tray.dataset.inbox !== 'updates';
    feed.classList.toggle('ds-has-notes', n > 0);
    $('dbNotes').querySelectorAll('.is-postit,.is-chat').forEach(function (row) {
      if (row.querySelector('[data-follow]')) return;
      var acts = row.querySelector('.db-nt-acts');
      acts.insertAdjacentHTML('beforeend', '<button type="button" class="db-btn db-btn-sm" data-follow aria-label="Add a follow-up task">+ Task</button>');
    });
  }
  // Display the message for reference, but keep its contents out of My tasks.
  function followUp(row) {
    var text = row.querySelector('.db-nt-text') || row.querySelector('.db-nt-title');
    var dialog = $('dbDialog');
    D.noForm();
    D.openDialog(D.frame('Follow up', 'The message stays in your inbox.',
      '<p class="ds-quote">' + esc(text.textContent) + '</p><form class="db-event" id="dsFollow">' +
      '<label>Task<input name="title" type="text" required maxlength="200" autocomplete="off" placeholder="What do you need to do?"></label>' +
      '<label>Due date (optional)<input type="date" name="date"></label></form>',
      button('data-close', 'Cancel') + '<button type="submit" form="dsFollow" class="ds-btn ds-main">Add to My tasks</button>'));
    var form = $('dsFollow');
    form.elements.title.focus();
    dialog.onsubmit = function (e) {
      e.preventDefault();
      var title = form.elements.title.value.trim();
      if (!title) { form.elements.title.focus(); return; }
      var submit = dialog.querySelector('[form=dsFollow]');
      if (submit.disabled) return;
      submit.disabled = true;
      D.changeTasks(function () {
        return window.TeacherTasksService.addTask('todo', { title: title, dueDate: form.elements.date.value || null });
      }, 'Follow-up added to My tasks.').then(function (saved) {
        if (!form.isConnected) return;
        if (saved) dialog.close();
        else submit.disabled = false;
      });
    };
  }
  function chooseInbox(key) {
    tray.dataset.inbox = key;
    filters.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.inbox === key)); });
    feed.scrollTop = 0;
    refreshInbox();
  }
  filters.addEventListener('click', function (e) {
    var btn = e.target.closest('button');
    if (btn) chooseInbox(btn.dataset.inbox);
  });
  chooseInbox('all');

  function navigate(next, write) {
    if (!pages[next]) next = 'today';
    area = next;
    Object.keys(pages).forEach(function (key) {
      pages[key].hidden = key !== next;
      views.querySelector('[data-area="' + key + '"]').setAttribute('aria-pressed', String(key === next));
    });
    if (next === 'today') positionMobile();
    if (next === 'week') renderWeek();
    if (next === 'ahead') renderTrend();
    if (write && location.hash !== '#' + next) {
      var target = new URL(location.href);
      target.hash = next;
      history.pushState(null, '', target.href);
    }
    if (write) window.scrollTo(0, 0);
  }
  function fromUrl() {
    var hash = location.hash.slice(1);
    navigate(Object.hasOwn(pages, hash) ? hash : 'today', false);
  }
  window.addEventListener('popstate', fromUrl);
  function reveal(panel) {
    var el = dash.querySelector('[data-panel="' + panel + '"]');
    if (!el || el.hidden) { D.toast('This panel is hidden. Turn it on in Customise.'); return false; }
    navigate(el.closest('.ds-page') === todayBox ? 'today' : 'ahead', true);
    return true;
  }
  function jump() {
    var sections = [
      ['.db-tasks', 'My tasks', 'tasks'], ['.home-sw', 'School work', 'week'], ['.db-stickies', 'Sticky notes', 'sticky'],
      ['.db-tray', 'Inbox', 'inbox'], ['.db-board', 'Timetable', 'clock'],
      ['.db-cal', 'Calendar', 'event'], ['[data-panel="meeting"]', 'Next meeting', 'people'],
      ['[data-panel="announcements"]', 'Announcements', 'notes'], ['[data-panel="quality"]', 'Quality focus', 'flag'],
      ['[data-panel="budgets"]', 'Budgets', 'budget'], ['.ds-shortcuts', 'Shortcuts', 'grid']
    ];
    D.noForm();
    D.openDialog(D.frame('Jump to', '', '<div class="ds-jump-list">' + sections.map(function (s, i) {
      var target = dash.querySelector(s[0]);
      return target && !target.hidden ? button('data-section="' + i + '"', s[1], s[2]) : '';
    }).join('') + '</div>'), function (e) {
      var b = e.target.closest('[data-section]');
      if (!b) return;
      $('dbDialog').close();
      var target = dash.querySelector(sections[b.dataset.section][0]);
      var page = target.closest('.ds-page');
      if (page) navigate(page === todayBox ? 'today' : 'ahead', true);
      target.tabIndex = -1;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'start' });
    });
  }
  ['showTask', 'showDate', 'showBoard'].forEach(function (name) {
    var fn = D[name];
    D[name] = function () {
      if (name === 'showDate' || name === 'showTask') {
        if (!reveal(name === 'showDate' ? 'calendar' : 'tasks')) return;
      } else navigate('today', true);
      return fn.apply(D, arguments);
    };
  });

  // The dial counts the minutes left in this period, or until the next bell.
  // Out of hours the centre becomes a date countdown, with no false progress.
  function drawDay(day, keepOffset) {
    var box = $('dbNow').querySelector('.db-big');
    if (!box) return;
    var p = day.nowP && day.periods[day.nowP - 1];
    var next = day.nextP && day.periods[day.nextP - 1];
    var gap = next && next.p > 1 && day.periods[next.p - 2];
    var ratio = p ? (p.to - day.mins) / (p.to - p.from) :
      gap ? (next.from - day.mins) / (next.from - gap.to) : null;
    var ring = ratio === null ? '' : '<circle cx="60" cy="60" r="56" pathLength="100" stroke-dasharray="' +
      (100 * ratio) + ' 100" transform="rotate(-90 60 60)" class="ds-remaining"/>';
    box.insertAdjacentHTML('afterbegin', '<svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="56"/>' +
      ring + '<circle cx="60" cy="60" r="48" pathLength="120" stroke-dasharray=".6 1.4" class="ds-minute"/></svg>');
    var now = new Date();
    var time = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    var label = day.live ? (p ? 'Period ' + p.p : next ? 'Before P' + next.p : 'Today') : 'Next day';
    $('dbNow').querySelector('.db-now-text').insertAdjacentHTML('afterbegin',
      '<div class="ds-live"><i></i>' + time + '<span> / </span>' + esc(label) + '</div>');
    var strip = $('dbNow').querySelector('.db-track ol');
    strip.dataset.period = day.nowP;
    strip.dataset.next = day.nextP;
    if (keepOffset !== null) strip.scrollLeft = keepOffset;
    else positionMobile();
    if (area === 'week') renderWeek();
  }
  function positionMobile() {
    var strip = $('dbNow').querySelector('.db-track ol');
    if (strip && strip.scrollWidth > strip.clientWidth) {
      var current = strip.querySelector('[aria-current]') || strip.children[Number(strip.dataset.next) - 1];
      if (current) strip.scrollLeft += current.getBoundingClientRect().left - strip.getBoundingClientRect().left;
    }
    var board = $('dbBoard');
    var selected = board.querySelector('thead [aria-pressed="true"]');
    if (selected && board.scrollWidth > board.clientWidth) {
      var rect = selected.getBoundingClientRect();
      var inset = board.querySelector('tbody th').offsetWidth;
      board.scrollLeft += rect.left - board.getBoundingClientRect().left - inset - 5;
    }
  }
  function boardReady() {
    // Keep the class matrix a single keyboard stop. Arrows move between classes.
    var active = $('dbBoard').querySelector('[data-class]:focus') || $('dbBoard').querySelector('[data-class]');
    $('dbBoard').querySelectorAll('[data-class]').forEach(function (b) { b.tabIndex = b === active ? 0 : -1; });
    var selected = $('dbBoard').querySelector('thead [aria-pressed="true"]');
    var period = selected ? selected.textContent : '';
    if ($('dbBoard').dataset.visiblePeriod !== period) positionMobile();
    $('dbBoard').dataset.visiblePeriod = period;
  }
  $('dbBoard').addEventListener('keydown', function (e) {
    if (!e.target.matches('[data-class]') || !/^Arrow(Left|Right|Up|Down)$/.test(e.key)) return;
    e.preventDefault();
    var td = e.target.closest('td');
    var rows = td.closest('table').rows;
    var x = td.cellIndex, y = td.parentElement.rowIndex;
    var dx = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    var dy = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
    while (rows[y += dy] && rows[y].cells[x += dx]) {
      var b = rows[y].cells[x].querySelector('[data-class]');
      if (b) { e.target.tabIndex = -1; b.tabIndex = 0; b.focus(); break; }
    }
  });
  $('dbDays').addEventListener('click', positionMobile);
  window.addEventListener('resize', positionMobile);

  function tileIcons() {
    $('dbTiles').querySelectorAll('.db-kpi').forEach(function (tile, i) {
      if (tile.querySelector('.ds-icon')) return;
      tile.insertAdjacentHTML('afterbegin', icon(['week', 'flag', 'people', 'tasks', 'budget'][i]));
    });
  }
  tileIcons();
  $('dbTiles').addEventListener('click', function (e) {
    var a = e.target.closest('a');
    if (!a || e.metaKey || e.ctrlKey) return;
    var i = Array.prototype.indexOf.call($('dbTiles').children, a);
    var panel = ['', 'calendar', 'meeting', 'tasks', 'budgets'][i];
    if (!panel || dash.querySelector('[data-panel="' + panel + '"]').hidden) return;
    e.preventDefault();
    if (i === 1) {
      var deadline = D.upcoming(function (ev) { return D.kindOf(ev) === 'reporting'; })[0];
      if (deadline) { D.showDate(String(deadline.date).slice(0, 10)); return; }
    }
    reveal(panel);
    dash.querySelector('[data-panel="' + panel + '"]').scrollIntoView({ block: 'center' });
  });

  /* A Monday to Friday view of the same plan used by My day. */
  function currentWeek() { return D.mondayOf(D.boardDate(true)); }
  function personalHoliday(iso) {
    return (D.data.mine || []).some(function (ev) { return ev.date === iso && ev.category === 'holiday'; });
  }
  function getDay(d) {
    var day = D.myDay(d);
    var cover = D.coverOn(day.iso);
    var away = cover && cover.absent.indexOf(day.me.name) !== -1;
    day.closed = away ? 'Absent' : !D.isSchoolDay(d) ? D.closedReason(d) || 'Out of term' : '';
    // A private day off excludes suggestions only. The school's calendar
    // and timetable stay intact, and the head can still plan manually.
    day.personalHoliday = personalHoliday(day.iso);
    day.open = day.closed ? [] : day.free.filter(function (s) { return !s.past && !s.items.length; });
    day.minutes = day.open.reduce(function (n, s) {
      return n + s.to - (day.nowP === s.p ? day.mins : s.from);
    }, 0);
    return day;
  }
  function getDays() {
    var monday = weekFrom || currentWeek();
    return D.days.map(function (_, i) { return getDay(D.addDays(monday, i)); });
  }
  function prepare(days) {
    return Week.prepare(days, D.data.tasks || [], D.schoolWork(), D.data.store && D.data.store.plan || {}, today());
  }
  function jobDetail(job) {
    if (!job.date) return 'No due date';
    return (job.school ? 'School work · ' : job.date < today() ? 'Overdue · ' : 'Due ') + D.dayLabel(job.date);
  }
  function showTime(n) { return (n >= 60 ? Math.floor(n / 60) + 'h ' : '') + (n % 60 || !n ? n % 60 + 'm' : ''); }
  function ready() { return !!(D.data.store && D.data.tasks); }
  function dayCard(d, i, job) {
    var iso = d.iso;
    var date = d.date;
    var when = esc(D.longDate(date));
    var todayDay = iso === today();
    var events = D.calendarEvents().filter(function (e) { return String(e.date).slice(0, 10) === iso && !D.isHolidayEvent(e); });
    var list = events.map(function (ev) {
      var k = dates.push(ev) - 1;
      return '<button type="button" class="ds-event k-' + D.kindOf(ev) + '" data-week-event="' + k + '" data-fk="wed-' + k + '">' +
        (ev.mine ? icon('lock') + '<span class="db-sr">Only you</span>' : '<i></i>') + esc(ev.title) + '</button>';
    }).join('');
    var due = (D.data.tasks || []).filter(function (t) { return t.dueDate === iso; }).map(function (t) {
      return '<button type="button" class="ds-event ds-due" data-week-task="' + esc(t.id) + '" data-fk="due-' + esc(t.id) + '">' +
        icon('tasks') + '<span><b>Due</b> ' + esc(t.title) + '</span></button>';
    }).join('');
    var school = D.schoolWork().filter(function (t) { return t.date === iso; }).map(function (t) {
      return '<button type="button" class="ds-event ds-due" data-week-sw="' + esc(t.id) + '" data-fk="sw-' + esc(t.id) +
        '" aria-pressed="' + !!t.completed + '">' + icon(t.completed ? 'check' : 'week') + '<span><b>School work</b> ' + esc(t.title) + '</span></button>';
    }).join('');
    var periods = d.closed ? '<p class="ds-shut">' + esc(d.closed) + '</p>' : d.periods.map(function (s) {
      var label = 'Period ' + s.p + ', ' + when + ', ' + s.start;
      var cls = 'ds-period s-' + s.subj + (s.past ? ' is-gone' : '') + (s.p === d.nowP ? ' is-current' : '');
      var attr = '';
      var meeting = s.code === 'PT meeting';
      var caption = '';
      var planned = s.items.map(function (item) { return '<span' + (item.done ? ' class="is-done"' : '') + '>' + esc(item.title) + '</span>'; }).join('');
      if (s.code) {
        if (FT.slotKind(s.code) === 'teaching') attr = 'data-class="' + esc(s.code) + '"';
        if (meeting) attr = 'href="' + ptLink(iso) + '" title="Open my private PT meeting notes"';
        caption = esc((s.covering ? 'Cover · ' : '') + s.code);
        if (meeting) caption += icon('notes') + '<span class="db-sr">Open my private PT meeting notes</span>';
        if (planned) caption += '<small>Plan clashes with cover</small>' + planned;
      } else {
        if (!s.past && ready()) attr = 'data-week-slot="' + s.p + '" data-iso="' + iso + '"';
        if (planned) {
          cls += ' has-work';
          caption = planned;
        } else {
          caption = s.past ? 'Free' : job ? 'Place here' : 'Free';
          if (attr) caption += icon('add');
          if (job && attr) cls += ' is-target';
        }
      }
      var tag = meeting ? 'a' : attr ? 'button' : 'div';
      return '<' + tag + (tag === 'button' ? ' type="button"' : '') + (attr ? ' data-fk="block-' + i + '-' + s.p + '" ' + attr : '') +
        ' class="' + cls + '"><span class="ds-period-time"><b>P' + s.p + '</b> ' + esc(s.start) + '</span><span class="ds-content">' + caption +
        '</span><span class="db-sr">' + label + '</span></' + tag + '>';
    }).join('');
    return '<div class="ds-day' + (todayDay ? ' is-today' : '') + (i === mobileDay ? ' is-chosen' : '') + '">' +
      '<header><div><h3>' + esc(d.day) + ' ' + date.getDate() + '</h3><p>' +
      (d.closed ? 'No lessons' : d.personalHoliday ? 'Private day off' : d.minutes ? showTime(d.minutes) + ' unplanned' : iso < today() ? 'Finished' : 'No open periods') + '</p></div>' +
      button('data-add-date="' + iso + '" aria-label="Add calendar entry for ' + when + '" title="Add to calendar"', '', 'event') +
      '</header><div class="ds-periods">' + periods + '</div><div class="ds-dates">' + list + due + school + '</div></div>';
  }

  function renderWeek() {
    if (area !== 'week' || weekBox.classList.contains('is-dragging') || weekBox.querySelector('#dsAddTask input:read-only')) return;
    if (D.data.store === undefined || D.data.events === undefined || D.data.tasks === undefined) {
      weekBox.innerHTML = '<p role="status">Loading your plan…</p>';
      return;
    }
    var days = getDays();
    var week = prepare(days);
    var job = week.jobs.concat(week.planned).find(function (j) { return j.id === chosen; });
    if (!job) chosen = '';
    if (mobileDay === null) {
      var auto = D.ymd(D.boardDate(true));
      mobileDay = Math.max(0, days.findIndex(function (day) { return day.iso === auto; }));
    }
    dates = [];
    var working = days.filter(function (day) { return !day.personalHoliday; });
    var free = working.reduce(function (a, d) { return a + d.minutes; }, 0);
    var count = working.reduce(function (a, d) { return a + d.open.length; }, 0);
    var range = short(days[0].date) + ' – ' + short(days[4].date) + ' ' + days[4].date.getFullYear();
    var header = '<div class="ds-week-head"><div><h2>' + range + '</h2><p>' + (ready() ?
      (count ? showTime(free) + ' unplanned across ' + D.plural(count, 'free period') : 'No unplanned periods left') :
      'Couldn’t load your plan or tasks. Refresh to try again.') + '</p></div>' +
      '<div class="ds-week-actions">' +
      button('data-shift="-1" data-fk="prev" aria-label="Previous week"', '', 'left') +
      button('data-shift="0" data-fk="reset"', 'Current week') +
      button('data-shift="1" data-fk="next" aria-label="Next week"', '', 'right') +
      button('data-desk="suggest" data-fk="review"' + (!ready() || !week.jobs.length || saving ? ' disabled' : ''), 'Suggest a week', 'week', 'ds-main') + '</div></div>';
    var mobile = '<div class="ds-day-picker ds-toggle" role="group" aria-label="Show a day">' + days.map(function (d, i) {
      return segment('data-mobile="' + i + '" data-fk="pick-day-' + i + '"', d.day.slice(0, 3) + ' ' + d.date.getDate(), i === mobileDay);
    }).join('') + '</div>';
    var queue = '<aside class="ds-queue"><div class="ds-queue-head"><h3>To plan</h3><span>' + (ready() ? week.jobs.length : '') + '</span></div>' +
      (ready() ? '<form class="db-add" id="dsAddTask"><input type="text" maxlength="200" autocomplete="off" data-fk="wktask" placeholder="Add a task…" aria-label="Add a task to plan"><button class="db-btn db-btn-primary" type="submit">Add</button></form>' : '') +
      '<p>' + (!ready() ? 'Planning is unavailable.' : job ? 'Choose a free period or tap the task to cancel.' : week.jobs.length ? 'Select a task, then a free period. You can also drag it.' : 'All open tasks have a time.') + '</p>' +
      '<div class="ds-jobs">' + (ready() ? week.jobs.map(function (j) {
        return '<button type="button" draggable="true" data-job="' + esc(j.id) + '" data-fk="job-' + esc(j.id) + '" aria-pressed="' +
          (chosen === j.id) + '"><span>' + esc(j.title) + '</span><small' + (j.date && j.date < today() ? ' class="is-late"' : '') + '>' +
          esc(jobDetail(j)) + (j.high ? ' · Important' : '') + '</small></button>';
      }).join('') : '') + '</div>' +
      (ready() && week.planned.length ? '<div class="ds-reschedule"><h3>Planned this week</h3><div class="ds-jobs">' +
        week.planned.map(function (j) {
          var start = days.find(function (day) { return day.iso === j.from.iso; });
          var clash = start.closed || start.periods[j.from.p - 1] && start.periods[j.from.p - 1].code;
          return '<button type="button" data-move draggable="true" data-job="' + esc(j.id) + '" data-fk="move-' + esc(j.id) +
            '" aria-pressed="' + (chosen === j.id) + '"><span>' + esc(j.title) + '</span><small' + (clash ? ' class="is-late"' : '') + '>' +
            esc(start.day) + ' · P' + j.from.p + (clash ? ' · Clash' : '') + '<b>Move</b></small></button>';
        }).join('') + '</div></div>' : '') + '</aside>';
    var note = job ? '<div class="ds-placing" role="status"><b>Choose a free period for ' + esc(job.title) + '</b>' +
      button('data-desk="cancel"', 'Cancel', 'close') + '</div>' : '';
    var grid = '<div class="ds-columns">' + days.map(function (day, i) { return dayCard(day, i, job); }).join('') + '</div>';
    var scroll = Array.from(weekBox.querySelectorAll('.ds-jobs')).map(function (el) { return el.scrollTop; });
    var html = header + note + (D.data.mine === null ? '<p role="status">Your private calendar couldn’t be loaded. Use Refresh to try again.</p>' : '') +
      '<div class="ds-planner">' + mobile + grid + queue + '</div>';
    D.paint(weekBox, html);
    weekBox.querySelectorAll('.ds-jobs').forEach(function (el, i) { if (scroll[i]) el.scrollTop = scroll[i]; });
  }

  function book(picks) {
    if (saving || !picks.length) return Promise.resolve(false);
    saving = true;
    return D.changeStore(function (st) {
      Week.assign(st.plan, picks, today(), function (pick) {
        var on = D.parseYmd(pick.iso);
        var day = D.myDay(on);
        var slot = day.periods[pick.p - 1];
        var cover = D.coverOn(pick.iso);
        var task = D.planItem(pick.job.id);
        return task && !task.done && D.isSchoolDay(on) && !(cover && cover.absent.includes(day.me.name)) &&
          slot && !slot.past && !slot.code && (pick.manual || (!personalHoliday(pick.iso) && (!day.live || slot.to - day.mins >= 10)));
      });
    }).then(function (ok) {
      saving = false;
      if (ok) {
        chosen = '';
        D.toast(picks[0].job.from ? 'Task moved.' : D.plural(picks.length, 'period') + ' planned.', function () {
          D.changeStore(function (st) { Week.undo(st.plan, picks); });
        });
      }
      renderWeek();
      return ok;
    });
  }
  function suggestToday() {
    var day = getDay(D.boardDate(true));
    var plan = prepare([day]);
    if (!plan.jobs.length) { D.toast('Nothing else to plan.'); return; }
    review(plan.proposals, plan.waiting);
  }
  function review(picks, waiting) {
    D.noForm();
    var title = picks.length ? 'Review your plan' : 'No suitable periods';
    var list = picks.length ? '<ul class="db-list ds-review">' + picks.map(function (pick, i) {
      return '<li><label><input type="checkbox" checked value="' + i + '"><span><b>' + esc(pick.job.title) +
        '</b><small>' + esc(jobDetail(pick.job)) + '</small></span><strong>' + esc(D.shortDate(D.parseYmd(pick.iso))) + ' · P' + pick.p + ' · ' + pick.start + '</strong></label></li>';
    }).join('') + '</ul>' : '';
    if (waiting.length) list += '<p class="ds-warning">' + D.plural(waiting.length, 'job') +
      ' still to place. Suggestions skip days off and need an empty period with at least 10 minutes left, on the right school day or by the due date.</p>';
    if (picks.some(function (pick) { return pick.manual && personalHoliday(pick.iso); })) {
      list += '<p class="ds-warning">You marked this date as a private day off.</p>';
    }
    var ok = button('data-accept', 'Save plan', 'check', 'ds-main');
    D.openDialog(D.frame(title, 'Only your period plan changes. Dates and deadlines stay as they are.', list,
      button('data-close', picks.length ? 'Cancel' : 'Close') + (picks.length ? ok : '')), function (e) {
      var accept = e.target.closest('[data-accept]');
      if (!accept || saving) return;
      var rows = Array.from(dialog.querySelectorAll('.ds-review input:checked')).map(function (b) { return picks[Number(b.value)]; });
      accept.disabled = true;
      book(rows).then(function (saved) {
        if (!accept.isConnected) return;
        if (saved) dialog.close();
        else accept.disabled = false;
      });
    }, true);
    var dialog = $('dbDialog');
    dialog.onchange = function () {
      dialog.querySelector('[data-accept]').disabled = !dialog.querySelector('.ds-review input:checked');
    };
  }
  function place(iso, p, id) {
    var days = getDays();
    var week = prepare(days);
    var j = week.jobs.concat(week.planned).find(function (job) { return job.id === id; });
    var d = days.find(function (day) { return day.iso === iso; });
    if (!j || !d || !d.open.some(function (s) { return s.p === p; })) {
      D.toast('Choose an empty free period.');
      return;
    }
    var picks = [{ iso: iso, p: p, start: d.periods[p - 1].start, job: j, manual: true }];
    if (d.personalHoliday || j.date && (iso > j.date || (j.school && iso !== j.date))) review(picks, []);
    else book(picks);
  }
  function shift(n) {
    weekFrom = n ? D.addDays(weekFrom || currentWeek(), n * 7) : null;
    mobileDay = null;
    chosen = '';
    renderWeek();
  }
  weekBox.addEventListener('submit', function (e) {
    if (e.target.id !== 'dsAddTask') return;
    e.preventDefault();
    var field = e.target.querySelector('input');
    if (field.readOnly || !field.value.trim()) return;
    field.readOnly = true;
    D.addTask(field.value.trim()).then(function (ok) {
      field.readOnly = false;
      if (ok) field.value = '';
      renderWeek();
    });
  });
  weekBox.addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    var a = b.dataset;
    if (a.shift != null) shift(Number(a.shift));
    if (a.mobile) { mobileDay = Number(a.mobile); renderWeek(); }
    if (a.weekTask) D.showTask(a.weekTask);
    if (a.weekSw) window.SchoolWorkHome.setDone(a.weekSw, b.getAttribute('aria-pressed') !== 'true');
    if (a.addDate) D.openEvent(null, a.addDate);
    if (a.weekEvent) {
      var ev = dates[Number(a.weekEvent)];
      if (ev.mine || ev.id) D.openEvent(ev); else D.showDate(ev.date);
    }
    if (a.job) {
      chosen = chosen === a.job ? '' : a.job;
      renderWeek();
      if (chosen && window.matchMedia('(max-width: 760px)').matches) {
        weekBox.querySelector('.ds-placing').scrollIntoView({ block: 'start' });
      }
    }
    if (a.weekSlot) {
      if (chosen) place(a.iso, Number(a.weekSlot), chosen);
      else D.openPlan(Number(a.weekSlot), D.parseYmd(a.iso));
    }
  });
  weekBox.addEventListener('dragstart', function (e) {
    var target = e.target.closest('[data-job]');
    if (!target) return;
    e.dataTransfer.setData('text/x-week-job', target.dataset.job);
    e.dataTransfer.effectAllowed = 'copy';
    weekBox.classList.add('is-dragging');
  });
  weekBox.addEventListener('dragend', function () { weekBox.classList.remove('is-dragging'); });
  weekBox.addEventListener('dragover', function (e) {
    if (e.target.closest('[data-week-slot]:not(.has-work)')) e.preventDefault();
  });
  weekBox.addEventListener('drop', function (e) {
    var target = e.target.closest('[data-week-slot]');
    var id = e.dataTransfer.getData('text/x-week-job');
    if (!target || !id) return;
    e.preventDefault();
    weekBox.classList.remove('is-dragging');
    place(target.dataset.iso, Number(target.dataset.weekSlot), id);
  });

  /* The chart and the named events below it share the same filtered weeks.
     Heights are counts, not a judgement about how much work an event takes. */
  function renderTrend() {
    if (area !== 'ahead') return;
    D.renderAhead();
  }
  D.onWeeks = function (weeks) {
    var total = weeks.reduce(function (n, w) { return n + w.events.length; }, 0);
    var peak = Math.max.apply(null, weeks.map(function (w) { return w.events.length; }));
    var peakWeek = weeks.find(function (w) { return w.events.length === peak; });
    var kinds = [['all', 'All dates'], ['reporting', 'Reports'], ['meeting', 'Meetings'], ['other', 'Events']];
    var bars = weeks.map(function (w, index) {
      var label = short(D.parseYmd(w.from));
      var counts = kinds.slice(1).map(function (k) {
        return { key: k[0], name: k[1].toLowerCase(), n: w.kinds.filter(function (kind) { return kind === k[0]; }).length };
      });
      var hint = 'Week of ' + label + ', ' + counts.map(function (c) { return c.n + ' ' + c.name; }).join(', ');
      return '<button type="button" data-bar="' + index + '" data-fk="bar-' + index + '" title="' + hint + '" aria-label="' + hint + '">' +
        '<span class="ds-stack"><b>' + w.events.length + '</b>' + counts.filter(function (c) { return c.n; }).map(function (c) {
          return '<i class="k-' + c.key + '" style="height:' + (c.n / peak * 76) + '%"></i>';
        }).join('') + '</span><span>' + label + '</span></button>';
    }).join('');
    var unit = filter === 'all' ? 'dates' : kinds.find(function (k) { return k[0] === filter; })[1].toLowerCase();
    D.paint(trend, '<div class="ds-trend-text"><h2>12-week calendar</h2><strong>' + total + '</strong> ' +
      (total === 1 ? unit.slice(0, -1) : unit) +
      '<p>' + (peak ? 'Busiest week starts ' + short(D.parseYmd(peakWeek.from)) + ' (' + peak + ')' : 'No matching dates') + '</p>' +
      '<div class="ds-toggle" role="group" aria-label="Filter calendar">' + kinds.map(function (k) {
        return segment('data-kind="' + k[0] + '" data-fk="kind-' + k[0] + '"', k[1], filter === k[0]);
      }).join('') + '</div></div><div class="ds-bars">' + bars + '</div>');
  };

  var tools = {
    jump: jump, find: D.openFind, timer: function () { D.focusOn(null); }, briefing: D.openBriefing, wall: D.openWall,
    event: function () { D.openEvent(); }, panels: D.openPanels, cancel: function () { chosen = ''; renderWeek(); },
    suggest: function () { var week = prepare(getDays()); review(week.proposals, week.waiting); }
  };
  dash.addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    var a = b.dataset;
    if (a.area) navigate(a.area, true);
    if (a.follow != null) followUp(b.closest('li'));
    if (a.class) D.openClass(a.class);
    if (a.desk) tools[a.desk]();
    if (a.kind) {
      filter = a.kind;
      D.aheadKind = filter === 'all' ? '' : filter;
      renderTrend();
    }
    if (a.bar != null) D.openWeek(Number(a.bar));
  });
  D.moreActions = D.moreActions.concat([
    { label: 'Week planner', more: 'plan my week free periods tasks', hint: 'Dashboard', run: function () { navigate('week', true); } },
    { label: 'Look ahead', more: '12 weeks deadlines reports', hint: 'Dashboard', run: function () { navigate('ahead', true); } }
  ]);
  fromUrl();
  if (D.watchVisiblePostits) D.watchVisiblePostits();
  D.renderBoard();
  D.renderNow();
  positionMobile();
})();
