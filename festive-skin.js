/* ============================================================
   Festive skin: Christmas decorations for the Faculty Hub.

   Switches itself on from 1 December to 6 January and does
   nothing at all on any other day, so it needs no tidying up
   after the holidays.

   To preview it on another date, open the page with ?festive=1
   To turn it off early, open the page with ?festive=0, or delete
   the <script src="festive-skin.js"> line from faculty-hub.html.
   ============================================================ */
(function () {
  'use strict';

  var SNOW_KEY = 'fh_festive_snow';
  var params = new URLSearchParams(location.search);
  var forced = params.get('festive');

  function inSeason(d) {
    var m = d.getMonth();
    var day = d.getDate();
    return m === 11 || (m === 0 && day <= 6);
  }

  if (forced === '0') return;
  if (forced !== '1' && !inSeason(new Date())) return;

  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var root = document.documentElement;
  root.classList.add('fh-festive');

  var css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = 'festive-skin.css' + (window.APP_VERSION ? '?v=' + encodeURIComponent(window.APP_VERSION) : '');
  document.head.appendChild(css);

  var SVG_NS = 'http://www.w3.org/2000/svg';

  function snowOn() {
    try { return localStorage.getItem(SNOW_KEY) !== 'off'; } catch (e) { return true; }
  }

  /* ---------- Garland ---------- */
  var BAUBLE_COLOURS = [
    ['#e0533f', '#9c2a1d'], // red
    ['#f6d77a', '#b7861f'], // gold
    ['#3fa36f', '#1a5e3b'], // green
    ['#6f9be0', '#2f64bf'], // drama blue
    ['#e08a52', '#b85820']  // art orange
  ];

  function buildGarland(host) {
    var w = Math.max(320, host.clientWidth);
    var n = Math.max(2, Math.round(w / 170));
    var sw = w / n;
    var top = 3;
    var sag = 15;
    var d = '';
    for (var i = 0; i < n; i++) {
      var x0 = i * sw;
      d += (i === 0 ? 'M' + x0 + ',' + top : '') +
        ' Q' + (x0 + sw / 2) + ',' + (top + sag * 2) + ' ' + (x0 + sw) + ',' + top;
    }

    var s = '<svg xmlns="' + SVG_NS + '" viewBox="0 0 ' + w + ' 34" preserveAspectRatio="none" aria-hidden="true">' +
      '<defs><linearGradient id="fxTinsel" x1="0" y1="0" x2="1" y2="0">' +
      '<stop offset="0" stop-color="#c9962c"/><stop offset=".5" stop-color="#f6d77a"/><stop offset="1" stop-color="#c9962c"/>' +
      '</linearGradient>' +
      '<radialGradient id="fxShine" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/></radialGradient>' +
      '</defs>' +
      '<path d="' + d + '" fill="none" stroke="rgba(15,26,48,.18)" stroke-width="7" transform="translate(0,2)"/>' +
      '<path d="' + d + '" fill="none" stroke="url(#fxTinsel)" stroke-width="6" stroke-linecap="round"/>' +
      '<path d="' + d + '" fill="none" stroke="#fff3c4" stroke-width="8" stroke-dasharray="1 3.5" stroke-linecap="round" opacity=".8"/>' +
      '<path d="' + d + '" fill="none" stroke="#a87a1e" stroke-width="9" stroke-dasharray=".6 5" stroke-dashoffset="2" stroke-linecap="round" opacity=".7"/>';

    for (var j = 1; j < n; j++) {
      var c = BAUBLE_COLOURS[(j - 1) % BAUBLE_COLOURS.length];
      var bx = j * sw;
      var by = top + 14;
      s += '<g class="fx-bauble">' +
        '<line x1="' + bx + '" y1="' + top + '" x2="' + bx + '" y2="' + (by - 6) + '" stroke="#8a6a24" stroke-width="1"/>' +
        '<rect x="' + (bx - 2.2) + '" y="' + (by - 7.5) + '" width="4.4" height="3" rx=".8" fill="#c9962c"/>' +
        '<circle cx="' + bx + '" cy="' + by + '" r="6" fill="' + c[0] + '" stroke="' + c[1] + '" stroke-width="1"/>' +
        '<circle cx="' + bx + '" cy="' + by + '" r="6" fill="url(#fxShine)"/>' +
        '<ellipse class="fx-bauble-glint" cx="' + (bx - 2) + '" cy="' + (by - 2.2) + '" rx="1.6" ry="1.1" fill="#fff"/>' +
        '</g>';
    }
    s += '</svg>';
    host.innerHTML = s;
  }

  function addGarland() {
    var bar = document.querySelector('.topbar');
    if (!bar || bar.querySelector('.fh-garland')) return;
    var g = document.createElement('div');
    g.className = 'fh-garland';
    bar.appendChild(g);
    buildGarland(g);
    if (window.ResizeObserver) {
      var last = 0;
      new ResizeObserver(function () {
        var w = g.clientWidth;
        if (Math.abs(w - last) > 40) { last = w; buildGarland(g); }
      }).observe(g);
    }
  }

  /* ---------- Greeting plate: snow cap, holly, countdown ---------- */
  function snowcapPath() {
    var d = 'M0,12 Q2,6 10,6';
    var x = 10;
    var seed = 7;
    function rnd() { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; }
    while (x < 990) {
      var step = 28 + rnd() * 46;
      var nx = Math.min(990, x + step);
      var peak = 1 + rnd() * 4;
      d += ' Q' + (x + (nx - x) / 2) + ',' + peak + ' ' + nx + ',' + (5 + rnd() * 2);
      if (rnd() > .72 && nx < 960) {
        d += ' q3,7 6,0';
        nx += 6;
      }
      x = nx;
    }
    d += ' Q998,6 1000,12 L1000,14 Q500,10 0,14 Z';
    return d;
  }

  function hollySvg() {
    return '<svg xmlns="' + SVG_NS + '" viewBox="0 0 54 46" aria-hidden="true">' +
      '<path d="M8 30 C10 22 16 18 26 20 C23 22 24 25 21 26 C22 29 18 30 18 33 C15 31 12 33 8 30Z" fill="#1f7a4d" stroke="#145a37" stroke-width="1"/>' +
      '<path d="M26 20 C20 24 14 27 8 30" fill="none" stroke="#145a37" stroke-width=".9"/>' +
      '<path d="M46 12 C38 12 32 16 28 22 C31 22 32 25 34 24 C35 27 39 26 40 29 C42 26 45 25 46 21 C44 19 47 16 46 12Z" fill="#2a8f5c" stroke="#145a37" stroke-width="1"/>' +
      '<path d="M28 22 C33 19 40 15 46 12" fill="none" stroke="#145a37" stroke-width=".9"/>' +
      '<circle cx="25" cy="25" r="4" fill="#d23b2c" stroke="#8e2015" stroke-width=".8"/>' +
      '<circle cx="31" cy="27" r="3.6" fill="#c0392b" stroke="#8e2015" stroke-width=".8"/>' +
      '<circle cx="27" cy="30.5" r="3.4" fill="#d9483a" stroke="#8e2015" stroke-width=".8"/>' +
      '<circle cx="24" cy="23.8" r="1.1" fill="#fff" opacity=".8"/>' +
      '<circle cx="30" cy="26" r="1" fill="#fff" opacity=".75"/>' +
      '</svg>';
  }

  function countdownText(now) {
    var m = now.getMonth();
    var day = now.getDate();
    if (m === 11 && day < 25) {
      var xmas = new Date(now.getFullYear(), 11, 25);
      var today = new Date(now.getFullYear(), m, day);
      var sleeps = Math.round((xmas - today) / 86400000);
      return sleeps === 1 ? '1 sleep until Christmas' : sleeps + ' sleeps until Christmas';
    }
    if (m === 11 && day === 25) return 'Merry Christmas!';
    if (m === 11) return 'Happy holidays';
    return 'Happy New Year';
  }

  function decoratePlate() {
    var plate = document.querySelector('.home-register-plate');
    if (!plate || plate.querySelector('.fh-snowcap')) return;

    var cap = document.createElement('div');
    cap.className = 'fh-snowcap';
    cap.innerHTML = '<svg xmlns="' + SVG_NS + '" viewBox="0 0 1000 18" preserveAspectRatio="none" aria-hidden="true">' +
      '<path d="' + snowcapPath() + '" fill="#fff" style="filter:drop-shadow(0 1.5px 1px rgba(15,26,48,.25))"/></svg>';
    plate.appendChild(cap);

    var holly = document.createElement('div');
    holly.className = 'fh-holly';
    holly.innerHTML = hollySvg();
    plate.appendChild(holly);

    var date = document.getElementById('homeCurrentDate');
    if (date && !document.querySelector('.fh-countdown')) {
      var pill = document.createElement('div');
      pill.className = 'fh-countdown';
      pill.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2l2.6 6.6L21.5 9l-5.3 4.5L18 20.5 12 16.8 6 20.5l1.8-7L2.5 9l6.9-.4z"/></svg><span></span>';
      pill.querySelector('span').textContent = countdownText(new Date());
      date.insertAdjacentElement('afterend', pill);
    }
  }

  /* ---------- Snow toggle ---------- */
  function addToggle(snow) {
    var actions = document.querySelector('.topbar-actions');
    if (!actions || reduceMotion) return;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'topbar-print-btn fh-snow-toggle';
    btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">' +
      '<path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7"/><path d="M9 4l3 2 3-2M9 20l3-2 3 2M4 10.5l3.4-.6L6 6.8M20 13.5l-3.4.6 1.4 3.1M4 13.5l3.4.6L6 17.2M20 10.5l-3.4-.6L18 6.8"/></svg>' +
      '<span>Snow</span>';
    function sync() {
      var on = snowOn();
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.title = on ? 'Turn the falling snow off' : 'Turn the falling snow on';
      root.classList.toggle('fh-snow-off', !on);
      if (on) snow.start(); else snow.stop();
    }
    btn.addEventListener('click', function () {
      try { localStorage.setItem(SNOW_KEY, snowOn() ? 'off' : 'on'); } catch (e) {}
      sync();
    });
    actions.insertBefore(btn, actions.firstChild);
    sync();
  }

  /* ---------- Falling snow (canvas) ---------- */
  function makeSnow() {
    var canvas = document.createElement('canvas');
    canvas.id = 'fh-snow';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(canvas);
    var ctx = canvas.getContext('2d');
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var W = 0, H = 0, flakes = [], raf = 0, running = false, lastT = 0;

    function sprite(size, crystal) {
      var c = document.createElement('canvas');
      var px = Math.ceil(size * 2 * dpr) + Math.ceil(6 * dpr);
      c.width = c.height = px;
      var g = c.getContext('2d');
      var m = px / 2;
      // Snow is white, so bake a faint shadow in to keep it visible on white cards.
      g.shadowColor = 'rgba(30,45,74,.4)';
      g.shadowBlur = 2 * dpr;
      if (crystal) {
        g.strokeStyle = 'rgba(255,255,255,.95)';
        g.lineWidth = Math.max(1, .9 * dpr);
        g.lineCap = 'round';
        var r = size * dpr;
        for (var a = 0; a < 6; a++) {
          var ang = a * Math.PI / 3;
          var cx = Math.cos(ang), cy = Math.sin(ang);
          g.beginPath(); g.moveTo(m, m); g.lineTo(m + cx * r, m + cy * r); g.stroke();
          var bx = m + cx * r * .55, by = m + cy * r * .55;
          for (var s = -1; s <= 1; s += 2) {
            var ba = ang + s * Math.PI / 4;
            g.beginPath(); g.moveTo(bx, by);
            g.lineTo(bx + Math.cos(ba) * r * .32, by + Math.sin(ba) * r * .32); g.stroke();
          }
        }
      } else {
        var grad = g.createRadialGradient(m, m, 0, m, m, size * dpr);
        grad.addColorStop(0, 'rgba(255,255,255,1)');
        grad.addColorStop(.45, 'rgba(255,255,255,.85)');
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = grad;
        g.beginPath(); g.arc(m, m, size * dpr, 0, Math.PI * 2); g.fill();
      }
      return c;
    }

    var sprites = {
      soft: [sprite(2, false), sprite(3.2, false), sprite(4.5, false)],
      crystal: [sprite(6, true), sprite(8.5, true)]
    };

    function newFlake(randomY) {
      var crystal = Math.random() < .18;
      var depth = Math.random();
      var set = crystal ? sprites.crystal : sprites.soft;
      return {
        img: set[Math.floor(Math.random() * set.length)],
        x: Math.random() * W,
        y: randomY ? Math.random() * H : -20,
        vy: 18 + depth * 38 + (crystal ? 6 : 0),
        sway: 10 + Math.random() * 22,
        phase: Math.random() * Math.PI * 2,
        freq: .4 + Math.random() * .7,
        rot: Math.random() * Math.PI,
        vr: (Math.random() - .5) * .6,
        alpha: .45 + depth * .5,
        crystal: crystal
      };
    }

    function resize() {
      W = window.innerWidth; H = window.innerHeight;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      var target = Math.round(Math.min(130, Math.max(35, (W * H) / 13000)));
      while (flakes.length < target) flakes.push(newFlake(true));
      flakes.length = target;
    }

    function frame(t) {
      if (!running) return;
      var dt = Math.min(.05, (t - (lastT || t)) / 1000);
      lastT = t;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      var time = t / 1000;
      for (var i = 0; i < flakes.length; i++) {
        var f = flakes[i];
        f.y += f.vy * dt;
        f.rot += f.vr * dt;
        var x = f.x + Math.sin(time * f.freq + f.phase) * f.sway;
        if (f.y > H + 20) { flakes[i] = newFlake(false); continue; }
        var sz = f.img.width;
        ctx.globalAlpha = f.alpha;
        if (f.crystal) {
          ctx.save();
          ctx.translate(x * dpr, f.y * dpr);
          ctx.rotate(f.rot);
          ctx.drawImage(f.img, -sz / 2, -sz / 2);
          ctx.restore();
        } else {
          ctx.drawImage(f.img, x * dpr - sz / 2, f.y * dpr - sz / 2);
        }
      }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(frame);
    }

    var api = {
      start: function () {
        if (running || reduceMotion || document.hidden) return;
        running = true; lastT = 0;
        raf = requestAnimationFrame(frame);
      },
      stop: function () {
        running = false;
        cancelAnimationFrame(raf);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    };

    resize();
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { running = false; cancelAnimationFrame(raf); }
      else if (snowOn()) api.start();
    });
    return api;
  }

  /* Tuck the garland up once anything on the page has scrolled. */
  function watchScroll() {
    var ticking = false;
    function check(e) {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(function () {
        ticking = false;
        var t = e && e.target && e.target.nodeType === 1 ? e.target : null;
        var y = window.scrollY || (t ? t.scrollTop : 0);
        // Only the main page scroll counts, not small scrolling lists inside cards.
        if (t && t !== document.documentElement && !t.matches('.main, .content, .app, body')) return;
        root.classList.toggle('fh-scrolled', y > 8);
      });
    }
    document.addEventListener('scroll', check, true);
  }

  function init() {
    addGarland();
    watchScroll();
    decoratePlate();
    var snow = makeSnow();
    if (reduceMotion) return;
    if (document.querySelector('.topbar-actions')) addToggle(snow);
    else if (snowOn()) snow.start();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
