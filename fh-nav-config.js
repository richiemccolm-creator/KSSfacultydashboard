/**
 * Single source of truth for Faculty Head Hub navigation.
 * Used by the top nav on every hub page, the Leadership page, and overview links.
 */
window.FH_NAV = {
  home: {
    id: 'faculty-hub',
    label: 'Faculty Hub',
    shortLabel: 'Staff Hub',
    href: 'faculty-hub.html'
  },
  fhHub: {
    id: 'overview',
    label: 'Faculty Head Hub',
    shortLabel: 'Hub',
    href: 'faculty_head_hub.html',
    paths: ['faculty_head_hub.html']
  },
  // A section with children shows them as a
  // second row of tabs while you are inside it.
  primary: [
    { id: 'overview', label: 'Overview', href: 'faculty_head_hub.html', paths: ['faculty_head_hub.html'] },
    { id: 'announcements', label: 'Announcements', href: 'fh_announcements.html', paths: ['fh_announcements.html'] },
    { id: 'dm-planner', label: 'PLI Planner', href: 'fh_dm_planner.html', paths: ['fh_dm_planner.html'], desc: 'PLIs, moderation, priorities and preparation' },
    { id: 'notes', label: 'Meeting notes', href: 'fh_notes.html', paths: ['fh_notes.html'] },
    { id: 'calendar', label: 'Calendar', href: 'fh_calendar.html', paths: ['fh_calendar.html'] },
    {
      id: 'tracking',
      label: 'Tracking',
      href: 'fh_tracking.html',
      paths: ['fh_tracking.html', 'tracking_monitoring_landing.html']
    },
    {
      id: 'people',
      label: 'Classes & Staff',
      href: 'fh_class_management.html',
      paths: ['fh_class_management.html', 'class_management.html', 'fh_staff.html'],
      children: [
        { id: 'classes', label: 'Classes', href: 'fh_class_management.html', paths: ['fh_class_management.html', 'class_management.html'] },
        { id: 'staff', label: 'Staff', href: 'fh_staff.html', paths: ['fh_staff.html'] }
      ]
    },
    {
      id: 'leadership',
      label: 'Leadership',
      href: 'fh_leadership.html',
      paths: ['fh_leadership.html', 'fh_department_meetings.html', 'department_meetings.html', 'fh_procurement.html', 'purchase_orders.html', 'tracker_export.html', 'fh_tracking_online.html', 'tracking_monitoring_online.html'],
      children: [
        { id: 'leadership-tools', label: 'All tools', href: 'fh_leadership.html', paths: ['fh_leadership.html'] },
        { id: 'meetings', label: 'Meetings', href: 'fh_department_meetings.html', paths: ['fh_department_meetings.html', 'department_meetings.html'] },
        { id: 'procurement', label: 'Procurement', href: 'fh_procurement.html', paths: ['fh_procurement.html', 'purchase_orders.html'] }
      ]
    }
  ],
  // The admin's own working pages, shown in the desktop sidebar only.
  myWork: [
    { id: 'my-planner', label: 'Teacher Planner', href: 'faculty-hub.html?panel=embed-teacher-planner' },
    { id: 'my-schoolwork', label: 'School work', href: 'faculty-hub.html?panel=embed-operations' },
    { id: 'my-tasks', label: 'My tasks', href: 'faculty-hub.html?panel=embed-teacher-tasks' },
    { id: 'my-timetable', label: 'Faculty timetable', href: 'faculty-hub.html?panel=embed-faculty-timetable' }
  ],
  // Cards on the Leadership page. Tools that live in the staff hub open there.
  leadershipTools: [
    {
      group: 'Improvement & quality',
      items: [
        { id: 'dip', label: 'Improvement Plan 26–27', desc: 'Faculty priorities, actions and department targets.', href: 'faculty-hub.html?panel=dip-main-2627', icon: 'dip' },
        { id: 'dm-planner', label: 'PLI Planner', desc: 'Plan PLIs and moderation across the year.', href: 'fh_dm_planner.html', icon: 'gantt' },
        { id: 'quality-cal', label: 'Quality Assurance Calendar', desc: 'Quality assurance activities through the year.', href: 'faculty-hub.html?panel=embed-quality-calendar', icon: 'quality' },
        { id: 'observations', label: 'Plan class visits', desc: 'Find classroom observations by year group and availability.', href: 'fh_observations.html', icon: 'visits' },
        { id: 'class-visits', label: 'Class Visits', desc: 'Record and review class visit feedback.', href: 'faculty-hub.html?panel=embed-class-visit', icon: 'visits' },
        { id: 'qs-attainment', label: 'QS Attainment', desc: 'SQA attainment snapshots for the improvement plan.', href: 'faculty-hub.html?panel=embed-qs-attainment', icon: 'targets' }
      ]
    },
    {
      group: 'Running the faculty',
      items: [
        { id: 'meetings', label: 'PLIs & Minutes', desc: 'Schedule PLIs and keep minutes.', href: 'fh_department_meetings.html', icon: 'meetings' },
        { id: 'procurement', label: 'Procurement', desc: 'Purchase requests and orders.', href: 'fh_procurement.html', icon: 'procurement' },
        { id: 'backup', label: 'Backup & Restore', desc: 'Download or restore a copy of faculty data.', href: 'faculty-hub.html?panel=data-backup', icon: 'backup' },
        { id: 'tracking-export', label: 'Export all tracking', desc: 'One Excel file of every tracker, for all staff. Admin only.', href: 'tracker_export.html', icon: 'backup', adminOnly: true },
        // Opens on its own: pupil names are read there, so it must not share a page with the hub's scripts or database.
        { id: 'tracker-setup', label: 'Tracker Setup', desc: 'Make the Drama, Art and Photography trackers from the class list. Admin only.', href: 'tracker-setup.html', icon: 'sheet', adminOnly: true, newTab: true },
        { id: 'senior-setup', label: 'Senior Phase Setup', desc: 'Make the Senior Phase tracker from online results and the class list. Admin only.', href: 'senior-setup.html', icon: 'sheet', adminOnly: true, newTab: true },
        { id: 'ci-setup', label: 'Creative Industries Setup', desc: 'Make the Creative Industries tracker from the class list and marks on the Hub. Admin only.', href: 'ci-setup.html', icon: 'sheet', adminOnly: true, newTab: true },
        { id: 'add-moderation', label: 'Add Moderation', desc: 'Add moderation forms, and cross marking for Senior Phase, to trackers you have already set up. Admin only.', href: 'add-moderation.html', icon: 'sheet', adminOnly: true, newTab: true },
        { id: 'add-evidence', label: 'Add Evidence', desc: 'Add evidence tabs to the NPA Photography tracker you have already set up. Admin only.', href: 'add-evidence.html', icon: 'sheet', adminOnly: true, newTab: true },
        { id: 'tracking-online', label: 'Online tracking', desc: 'The earlier tracking hub, built from scores entered online.', href: 'fh_tracking_online.html', icon: 'quality' }
      ]
    }
  ]
};

window.fhNavCurrentPath = function () {
  var path = '';
  try {
    path = (window.location.pathname || '').split('/').pop() || '';
  } catch (e) {
    path = '';
  }
  return path.toLowerCase();
};

window.fhNavIsEmbed = function () {
  if (document.documentElement.getAttribute('data-fh-embed') === '1') return true;
  try {
    var q = new URLSearchParams(window.location.search);
    if (q.get('embed') === '1' || q.get('embed') === 'true') return true;
  } catch (e) {}
  // See embed-chrome.js: the stored flag only counts inside a frame.
  if (window.top === window.self) return false;
  try {
    return sessionStorage.getItem('fh-embed') === '1';
  } catch (e2) {
    return false;
  }
};

window.fhNavHref = function (href, opts) {
  var h = String(href || '');
  if (!h || h.indexOf('#') === 0) return h;
  opts = opts || {};
  var isHubLink = h === 'faculty-hub.html' || h.indexOf('faculty-hub.html') === 0;
  if (isHubLink) return h;
  if (!window.fhNavIsEmbed() && !opts.forceEmbed) return h;
  if (/\bembed=1\b/.test(h)) return h;
  var join = h.indexOf('?') === -1 ? '?' : '&';
  return h + join + 'embed=1';
};

window.fhNavGo = function (href) {
  window.location.href = window.fhNavHref(href);
};

window.fhNavIsActive = function (item) {
  if (!item) return false;
  var path = window.fhNavCurrentPath();
  var paths = item.paths || [item.href.split('?')[0].split('/').pop()];
  if (paths.some(function (p) { return p.toLowerCase() === path; })) return true;
  if (item.href && item.href.indexOf('?') !== -1) {
    try {
      var want = new URL(item.href, window.location.href);
      if (want.pathname.split('/').pop().toLowerCase() === path) {
        var q = new URLSearchParams(window.location.search);
        var wantPanel = want.searchParams.get('panel');
        if (wantPanel && q.get('panel') === wantPanel) return true;
      }
    } catch (e2) {}
  }
  return false;
};

window.fhNavPatchPageLinks = function (root) {
  var scope = root || document;
  scope.querySelectorAll('a[href]').forEach(function (a) {
    var href = a.getAttribute('href');
    if (!href || href.indexOf('#') === 0) return;
    if (href.indexOf('faculty-hub.html') === 0) return;
    if (/^fh_|^faculty_head_hub\.html|^tracking_monitoring/.test(href)) {
      a.setAttribute('href', window.fhNavHref(href));
    }
  });
};
