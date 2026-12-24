/**
 * Faculty Head Hub navigation: one sticky bar on every hub page, at every width.
 * Row 1 links back to the staff hub (hidden when the hub is embedded in it).
 * Row 2 holds the sections from FH_NAV.primary. When the current section
 * has children (Classes & Staff, Leadership), row 3 shows them.
 *
 * On a wide screen, outside the staff hub, the same bar becomes a navy sidebar
 * (see "Desktop sidebar" in fh-mobile-shell.css). Icons, nested children and the
 * My work links are in the markup at every width and only shown there.
 */
(function () {
  'use strict';

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function navHref(href) {
    return window.fhNavHref ? window.fhNavHref(href) : href;
  }

  function isEmbed() {
    return window.fhNavIsEmbed ? window.fhNavIsEmbed() : document.documentElement.getAttribute('data-fh-embed') === '1';
  }

  var SIDEBAR_MQ = '(min-width: 1100px)';
  var ICONS = {
    overview: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
    announcements: '<path d="M3 11v2a1 1 0 0 0 1 1h3l9 5V5L7 10H4a1 1 0 0 0-1 1z"/><path d="M19.5 9.5a4 4 0 0 1 0 5"/>',
    notes: '<path d="M5 3h10l4 4v14H5z"/><path d="M9 10h6M9 14h6M9 18h3"/>',
    'dm-planner': '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 8h5m-2 4h7m-4 4h4"/>',
    calendar: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4"/>',
    tracking: '<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>',
    people: '<circle cx="9" cy="8" r="4"/><path d="M2 21v-1a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v1M16 4.2a4 4 0 0 1 0 7.6M22 21v-1a5 5 0 0 0-3.5-4.8"/>',
    leadership: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
    'my-planner': '<path d="M4 5a2 2 0 0 1 2-2h13v18H6a2 2 0 0 1-2-2z"/><path d="M8 3v18M12 8h4"/>',
    'my-schoolwork': '<rect x="3" y="5" width="18" height="15" rx="2"/><path d="M9 5v15M15 5v15"/>',
    'my-tasks': '<path d="M9 11l3 3 8-9"/><path d="M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9"/>',
    'my-timetable': '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'
  };

  function isSidebar() {
    return !isEmbed() && !!window.matchMedia && window.matchMedia(SIDEBAR_MQ).matches;
  }

  function icon(id) {
    return ICONS[id]
      ? '<svg class="fh-side-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONS[id] + '</svg>'
      : '';
  }

  function tab(item, cls) {
    var active = window.fhNavIsActive(item);
    return (
      '<a class="' + cls + (active ? ' is-active' : '') + '" href="' + esc(navHref(item.href)) + '"' +
      (active ? ' aria-current="page"' : '') + (cls === 'fh-top-nav-subbtn' ? '' : ' title="' + esc(item.label) + '"') + '>' +
      (cls === 'fh-top-nav-subbtn' ? '' : icon(item.id)) +
      '<span class="fh-side-text">' + esc(item.label) + '</span>' +
      '</a>'
    );
  }

  function activeSection(cfg) {
    var list = cfg.primary || [];
    for (var i = 0; i < list.length; i++) {
      if (window.fhNavIsActive(list[i])) return list[i];
    }
    return null;
  }

  function renderTopNav() {
    var cfg = window.FH_NAV;
    if (!cfg) return null;
    var home = cfg.home;
    var section = activeSection(cfg);

    var bar = isEmbed()
      ? ''
      : '<div class="fh-top-nav-bar">' +
          '<a class="fh-top-nav-staff" href="' + esc(home.href) + '" title="Back to the staff Faculty Hub">' +
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg>' +
            '<span>' + esc(home.shortLabel || home.label) + '</span>' +
          '</a>' +
          '<div class="fh-top-nav-title">Faculty Head Hub</div>' +
        '</div>';

    var tabs = (cfg.primary || []).map(function (item) { 
      var kids = item === section && item.children && item.children.length
        ? '<div class="fh-side-children">' + item.children.map(function (c) { return tab(c, 'fh-side-link'); }).join('') + '</div>'
        : '';
      return tab(item, 'fh-top-nav-btn') + kids;
    }).join('');
    var myWork = !isEmbed() && cfg.myWork && cfg.myWork.length
      ? '<nav class="fh-side-mywork" aria-label="My work"><p class="fh-side-label">My work</p>' +
          cfg.myWork.map(function (item) { return tab(item, 'fh-side-link fh-side-link--icon'); }).join('') +
        '</nav>'
      : '';
    var sub = section && section.children && section.children.length
      ? '<div class="fh-top-nav-sub" role="navigation" aria-label="' + esc(section.label) + '">' +
          section.children.map(function (item) { return tab(item, 'fh-top-nav-subbtn'); }).join('') +
        '</div>'
      : '';

    var el = document.createElement('header');
    el.className = 'fh-top-nav';
    el.id = 'fhTopNav';
    el.innerHTML =
      bar +
      '<nav class="fh-top-nav-scroll" aria-label="Faculty Head Hub sections">' + tabs + '</nav>' +
      sub +
      myWork;
    return el;
  }

  function updateChromeHeight() {
    var nav = document.getElementById('fhTopNav');
    if (nav) {
      document.documentElement.style.setProperty('--fh-top-nav-h', (isSidebar() ? 0 : nav.offsetHeight) + 'px');
    }
    // Measure only the chrome around the iframe (card margins, padding, heading),
    // never the iframe itself — including it makes the calc circular and can
    // collapse the frame to its min-height.
    var chrome = 0;
    var card = document.querySelector('.fh-hub-page .card');
    var frame = card ? card.querySelector('.page-frame') : null;
    if (nav && card && frame && !document.body.classList.contains('fh-page-full')) {
      var navBottom = isSidebar() ? 0 : nav.getBoundingClientRect().bottom;
      var cardRect = card.getBoundingClientRect();
      var frameRect = frame.getBoundingClientRect();
      var above = Math.max(0, frameRect.top - navBottom);
      var below = Math.max(0, cardRect.bottom - frameRect.bottom);
      var marginBottom = parseFloat(getComputedStyle(card).marginBottom) || 0;
      chrome = Math.round(above + below + marginBottom);
    }
    document.documentElement.style.setProperty('--fh-card-chrome-h', chrome + 'px');
  }

  function observeChrome(nav) {
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', updateChromeHeight);
      return;
    }
    var ro = new ResizeObserver(updateChromeHeight);
    ro.observe(nav);
    var card = document.querySelector('.fh-hub-page .card');
    if (card) ro.observe(card);
  }

  // On a phone the tab row scrolls sideways; keep the current tab in view.
  function revealActiveTab(nav) {
    var scroller = nav.querySelector('.fh-top-nav-scroll');
    var active = scroller && scroller.querySelector('.is-active');
    if (!active) return;
    var left = active.offsetLeft - scroller.offsetLeft;
    if (left + active.offsetWidth > scroller.clientWidth) {
      scroller.scrollLeft = left - 12;
    }
  }

  /* The sidebar slides between a slim icon rail and the full menu, and every hub page
     remembers which. The rail is the starting point. */
  var SIDE_KEY = 'fh-sidebar';
  var root = document.documentElement;

  function sideClosed() { return root.getAttribute('data-fh-side') === 'closed'; }
  function labelToggle(btn) {
    var text = sideClosed() ? 'Open the menu' : 'Close the menu';
    btn.setAttribute('aria-expanded', String(!sideClosed()));
    btn.setAttribute('aria-label', text);
    btn.title = text;
  }
  function sideToggle() {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'fhSideToggle';
    btn.className = 'fh-side-toggle';
    btn.setAttribute('aria-controls', 'fhTopNav');
    btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M4 12h10M4 17h16"/></svg>';
    labelToggle(btn);
    btn.addEventListener('click', function () {
      var closing = !sideClosed();
      root.setAttribute('data-fh-side-moving', '');
      if (closing) root.setAttribute('data-fh-side', 'closed');
      else root.removeAttribute('data-fh-side');
      try { localStorage.setItem(SIDE_KEY, closing ? 'closed' : 'open'); } catch (e) { /* storage blocked: the choice just is not remembered */ }
      labelToggle(btn);
      setTimeout(function () {
        root.removeAttribute('data-fh-side-moving');
        updateChromeHeight();
      }, 320);
    });
    return btn;
  }
  root.setAttribute('data-fh-side', 'closed');
  try { if (localStorage.getItem(SIDE_KEY) === 'open') root.removeAttribute('data-fh-side'); } catch (e) { /* storage blocked: the choice just is not remembered */ }

  function mount() {
    if (!document.body.classList.contains('fh-hub-page')) return;
    var existing = document.getElementById('fhTopNav');
    if (existing) existing.remove();
    var nav = renderTopNav();
    if (!nav) return;
    document.body.insertBefore(nav, document.body.firstChild);
    if (!isEmbed()) nav.insertBefore(sideToggle(), nav.firstChild);
    document.body.classList.add('fh-has-top-nav');
    if (window.fhEmbedPatchLinks) window.fhEmbedPatchLinks();
    requestAnimationFrame(function () {
      updateChromeHeight();
      observeChrome(nav);
      revealActiveTab(nav);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount);
  } else {
    mount();
  }
  window.addEventListener('resize', function () {
    var nav = document.getElementById('fhTopNav');
    if (nav) {
      revealActiveTab(nav);
      updateChromeHeight();
    }
  });

  window.fhTopNavRefresh = mount;
})();
