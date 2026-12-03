/* Euro Fantasy Hoops mock-up: shared behaviour.
   - injects the header, status bar, fixtures strip and footer (so every page shares one copy)
   - header search suggestions, Results / Next round strip, flip card, signed-in header (data-signed-in on the mount)
   - light/dark switch, countdown, sortable tables, button groups that swap panels, line charts */
(function () {
  var NAV = [
    ['dashboard', 'Dashboard', 'dashboard.html'],
    ['players', 'Players', 'dashboard.html#all-players'],
    ['preview', 'Round preview', 'preview.html'],
    ['injuries', 'Injuries', 'injuries.html'],
    ['compare', 'Compare', 'compare.html'],
    ['projections', 'Projections', 'projections.html'],
    ['prices', 'Price radar', 'prices.html']
  ];
  var FIX = [
    ['ist', 'EFS', 'Thu 18:30', 'VBC', 'pam', 141], ['ulk', 'FBT', 'Thu 18:45', 'CZV', 'red', 142],
    ['hta', 'HTA', 'Thu 19:45', 'MIL', 'mil', 143], ['mun', 'BAY', 'Thu 20:00', 'PBB', 'prs', 144],
    ['mad', 'RMB', 'Thu 20:45', 'BAR', 'bar', 145], ['bas', 'KBA', 'Thu 21:00', 'MTA', 'tel', 146],
    ['vir', 'VIR', 'Thu 21:00', 'PAR', 'par', 147], ['bes', 'BJK', 'Fri 18:00', 'PAO', 'pan', 148],
    ['zal', 'ZAL', 'Fri 19:00', 'DUB', 'dub', 149], ['oly', 'OLY', 'Fri 20:15', 'ASV', 'asv', 150]
  ];
  /* round 14 results: home crest, home code, score, away code, away crest */
  var RES = [
    ['bes', 'BJK', '76–88', 'PBB', 'prs'], ['red', 'CZV', '84–108', 'VIR', 'vir'],
    ['mun', 'BAY', '79–87', 'MTA', 'tel'], ['pam', 'VBC', '83–86', 'PAO', 'pan'],
    ['asv', 'ASV', '91–95', 'MIL', 'mil'], ['bar', 'BAR', '77–83', 'FBT', 'ulk'],
    ['dub', 'DUB', '71–84', 'PAR', 'par'], ['oly', 'OLY', '104–79', 'HTA', 'hta'],
    ['bas', 'KBA', '86–81', 'EFS', 'ist'], ['mad', 'RMB', '108–93', 'ZAL', 'zal']
  ];
  var LEAD = [
    ['vezenkov-sasha', 'Sasha Vezenkov', '23.9'], ['maledon-theo', 'Theo Maledon', '20.9'], ['shorts-tj', 'TJ Shorts', '19.8'],
    ['bryant-elijah', 'Elijah Bryant', '19.6'], ['hifi-nadir', 'Nadir Hifi', '19.6'], ['diarra-aliou', 'Aliou Diarra', '19.2'],
    ['valanciunas-jonas', 'Jonas Valanciunas', '18.6'], ['nunn-kendrick', 'Kendrick Nunn', '17.8'], ['kabengele-mfiondu', 'Mfiondu Kabengele', '17.7'],
    ['jones-carlik', 'Carlik Jones', '17.3'], ['lessort-mathias', 'Mathias Lessort', '17.3'], ['bacon-dwayne', 'Dwayne Bacon', '17.1']
  ];
  /* short built-in list for the header search: kind (p = player, c = club), name, small line, image */
  var SEARCH = [
    ['p', 'Moses Wright', 'MIL · C', 'img/p-wright-moses.png'], ['p', 'Sasha Vezenkov', 'OLY · F', 'img/p-vezenkov-sasha.png'],
    ['p', 'Theo Maledon', 'RMB · G', 'img/p-maledon-theo.png'], ['p', 'TJ Shorts', 'VBC · G', 'img/p-shorts-tj.png'],
    ['p', 'Elijah Bryant', 'HTA · G', 'img/p-bryant-elijah.png'], ['p', 'Nadir Hifi', 'PBB · G', 'img/p-hifi-nadir.png'],
    ['p', 'Aliou Diarra', 'VIR · C', 'img/p-diarra-aliou.png'], ['p', 'Jonas Valanciunas', 'ZAL · C', 'img/p-valanciunas-jonas.png'],
    ['p', 'Kendrick Nunn', 'PAO · G', 'img/p-nunn-kendrick.png'], ['p', 'Mfiondu Kabengele', 'DUB · C', 'img/p-kabengele-mfiondu.png'],
    ['c', 'Armani Olimpia Milan', 'MIL', 'img/club-mil.png'], ['c', 'Olympiacos Piraeus', 'OLY', 'img/club-oly.png'],
    ['c', 'Real Madrid', 'RMB', 'img/club-mad.png'], ['c', 'Fenerbahce Istanbul', 'FBT', 'img/club-ulk.png'],
    ['c', 'LDLC ASVEL Villeurbanne', 'ASV', 'img/club-asv.png']
  ];
  var I = {
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
    sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    cal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" width="15" height="15"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
    user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>',
    ball: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3v18M5.6 5.6c3 2.6 3 10.200 0 12.800M18.400 5.600c-3 2.600-3 10.200 0 12.800"/></svg>'
  };

  /* two copies in a row so the slow scroll can loop without a jump; the second copy is hidden from assistive tech */
  function loop(html) {
    return '<div class="marq">' + html + html.replace(/<a class="([^"]*)"/g, '<a class="$1 dup" aria-hidden="true" tabindex="-1"') + '</div>';
  }
  function header(active, signedIn) {
    var nav = NAV.map(function (n) {
      return '<a href="' + n[2] + '"' + (n[0] === active ? ' aria-current="page"' : '') + '>' + n[1] + '</a>';
    }).join('');
    return '<header class="topbar">' +
      '<a class="brand" href="dashboard.html"><span class="mark">' + I.ball + '</span><span><b>Euro Fantasy Hoops</b><span class="sub">EuroLeague dashboard</span></span></a>' +
      '<label class="search">' + I.search + '<input id="site-search" type="search" placeholder="Search players, clubs…" aria-label="Search players and clubs" autocomplete="off" aria-controls="site-sugg" aria-expanded="false"><span class="sugg" id="site-sugg" hidden></span></label>' +
      '<nav class="navpills" aria-label="Main">' + nav + '</nav>' +
      '<span class="season">' + I.cal + ' 26/27</span>' +
      '<button class="iconbtn" id="mode-toggle" aria-label="Switch between light and dark">' + I.sun + '</button>' +
      (signedIn
        ? '<a class="btn ghost acct" href="account.html" aria-label="Account"><span class="acct-av">' + I.user + '</span><span class="lbl">Account</span></a>'
        : '<a class="btn" href="login.html" aria-label="Sign in">' + I.user + '<span class="lbl">Sign in</span></a>') +
      '</header>';
  }
  function statusbar() {
    var chips = LEAD.map(function (l) {
      return '<a class="tchip" href="player.html"><img class="av sm" src="img/p-' + l[0] + '.png" alt="">' + l[1] + ' <em>' + l[2] + '</em></a>';
    }).join('');
    return '<section class="statusbar" aria-label="Season status">' +
      '<div class="cell"><span class="k">Round</span><span class="v">R14</span></div>' +
      '<div class="cell"><span class="k">Until round 15</span><span class="v" id="countdown">02:21<small>:17</small></span></div>' +
      '<div class="cell two"><div class="col"><span class="k">Avg PIR</span><span class="k">Best PIR</span></div><div class="col"><span class="v">8.6</span><span class="v">23.9</span></div></div>' +
      '<div class="ticker"><span class="lab">PIR leaders</span><div class="run">' + loop(chips) + '</div></div>' +
      '</section>';
  }
  /* kind: "next" = round 15 fixtures with tip-off times, "results" = round 14 final scores */
  function strip(kind) {
    var res = kind === 'results';
    return loop((res ? RES : FIX).map(function (f) {
      return '<a class="fx" href="match.html"><img class="crest" src="img/club-' + f[0] + '.png" alt="">' + f[1] + '<span class="t' + (res ? ' sc' : '') + '">' + f[2] + '</span>' + f[3] + '<img class="crest" src="img/club-' + f[4] + '.png" alt=""></a>';
    }).join(''));
  }
  function fixtures() {
    return '<div class="rowbar"><div class="ptabs" role="group" aria-label="Fixtures"><button aria-pressed="false" data-fx="results">Results</button><button aria-pressed="true" data-fx="next">Next round</button></div>' +
      '<a class="btn sm push" href="preview.html"><span class="only-desk">Round preview</span><span class="only-phone">Preview</span> →</a><span class="btn sm" id="fx-round">R15</span></div>' +
      '<div class="fxstrip" id="fxstrip">' + strip('next') + '</div>';
  }
  function footer() {
    return '<footer class="footer"><div><a class="brand" href="dashboard.html"><span class="mark">' + I.ball + '</span><span><b>Euro Fantasy Hoops</b></span></a>' +
      '<p>Stats, form, prices and injuries for EuroLeague fantasy managers. Updated after every game.</p></div>' +
      '<div><h4>Pages</h4><a href="dashboard.html">Dashboard</a><a href="preview.html">Round preview</a><a href="injuries.html">Injury report</a><a href="compare.html">Player comparison</a><a href="projections.html">Projections</a><a href="prices.html">Price radar</a></div>' +
      '<div><h4>Site</h4><a href="login.html">Sign in</a><a href="account.html">Your account</a><a href="#">About the numbers</a><a href="#">Privacy</a></div>' +
      '<p class="legal">Unofficial fan site. Not affiliated with or endorsed by Euroleague Basketball or the EuroLeague Fantasy Challenge. Club crests and player photos belong to their owners.</p></footer>';
  }

  var mount = document.getElementById('site-header');
  if (mount) {
    var bare = mount.hasAttribute('data-bare');
    mount.outerHTML = header(mount.getAttribute('data-active'), mount.hasAttribute('data-signed-in')) + (bare ? '' : statusbar() + fixtures());
  }
  var fm = document.getElementById('site-footer');
  if (fm) fm.outerHTML = footer();

  /* ---------- phone layout helpers (720px and narrower) ---------- */
  var PHONE = window.matchMedia ? window.matchMedia('(max-width:720px)') : { matches: false };
  var $all = function (sel, root) { return [].slice.call((root || document).querySelectorAll(sel)); };

  /* the nav row sits inside the header on a desktop; on a phone it moves out, so only the slim header sticks */
  function placeNav() {
    var bar = document.querySelector('.topbar'), nav = document.querySelector('.navpills');
    if (!bar || !nav) return;
    if (PHONE.matches) { if (nav.parentNode === bar) bar.parentNode.insertBefore(nav, bar.nextSibling); }
    else if (nav.parentNode !== bar) bar.insertBefore(nav, bar.querySelector('.season'));
  }
  placeNav();
  if (PHONE.addEventListener) PHONE.addEventListener('change', placeNav);

  /* table[data-phone-order="0,3,4,1,2"]: on a phone, put the leading columns in this order (done once, before any sorting is wired) */
  if (PHONE.matches) $all('table[data-phone-order]').forEach(function (t) {
    var order = t.getAttribute('data-phone-order').split(',').map(Number);
    $all('tr', t).forEach(function (r) {
      if (r.cells.length < order.length) return;
      var cells = order.map(function (i) { return r.cells[i]; }), after = r.cells[order.length] || null;
      cells.forEach(function (c) { r.insertBefore(c, after); });
    });
  });

  /* scrolling rows and table wrappers: .more-l / .more-r say which side still hides something (the CSS fades that edge) */
  var ROWS = '.tw, .seg, .ptabs, .chips, .navpills, .hscroll';
  function edge(el) {
    var max = el.scrollWidth - el.clientWidth;
    el.classList.toggle('more-l', max > 4 && el.scrollLeft > 4);
    el.classList.toggle('more-r', max > 4 && el.scrollLeft < max - 4);
  }
  function edges() { $all(ROWS).forEach(edge); }
  document.addEventListener('scroll', function (ev) { if (ev.target.matches && ev.target.matches(ROWS)) edge(ev.target); }, true);
  /* keep the chosen button of a scrolling row in view */
  function reveal(b) {
    var row = b && b.parentElement;
    if (!row || row.scrollWidth <= row.clientWidth) return;
    var br = b.getBoundingClientRect(), rr = row.getBoundingClientRect();
    if (br.left < rr.left + 24 || br.right > rr.right - 24) row.scrollLeft += br.left - rr.left - (rr.width - br.width) / 2;
  }
  function revealAll() { $all('.seg [aria-pressed="true"], .ptabs [aria-pressed="true"], .navpills [aria-current="page"]').forEach(reveal); }
  window.addEventListener('load', function () { revealAll(); edges(); });
  setTimeout(function () { revealAll(); edges(); }, 0);

  /* .filters.fold: the "Filters" button opens the folded controls and counts the ones in use */
  function foldCount(box) {
    var n = 0, out = box.querySelector('.fold-btn .fcount');
    $all('select, input, button[aria-pressed]', box).forEach(function (c) {
      if (c.closest('.keep, .fold-btn') || c.hasAttribute('data-nocount')) return;
      if (c.tagName === 'BUTTON' ? c.getAttribute('aria-pressed') === 'true' : c.value !== '') n++;
    });
    if (out) { out.textContent = n; out.hidden = !n; }
  }
  $all('.filters.fold').forEach(function (box) {
    var recount = function () { setTimeout(function () { foldCount(box); }, 0); };
    box.addEventListener('click', recount); box.addEventListener('change', recount);
    foldCount(box);
  });
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest('.fold-btn, .clampbtn, .morebtn[data-open]');
    if (b && b.classList.contains('fold-btn')) {
      var open = b.closest('.filters').classList.toggle('open');
      b.setAttribute('aria-expanded', open ? 'true' : 'false');
    } else if (b && b.classList.contains('clampbtn')) {
      var on = b.previousElementSibling.classList.toggle('open');
      b.textContent = on ? 'Less' : 'More'; b.setAttribute('aria-expanded', on ? 'true' : 'false');
    } else if (b) {
      var box = document.querySelector(b.getAttribute('data-open'));
      if (box) box.classList.add('open');
      b.hidden = true;
    }
    if (ev.target.closest('button, a, summary')) setTimeout(function () { edges(); var p = ev.target.closest('.seg button, .ptabs button, .chips button'); if (p) reveal(p); }, 30);
  });
  /* .clamp-ph: long intro text is cut to two lines on a phone, with a "More" button after it */
  $all('.clamp-ph').forEach(function (p) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'clampbtn only-phone'; b.textContent = 'More'; b.setAttribute('aria-expanded', 'false');
    p.parentNode.insertBefore(b, p.nextSibling);
  });

  /* fixtures strip: Results shows round 14 scores, Next round shows the round 15 fixtures */
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest('button[data-fx]'), box = document.getElementById('fxstrip');
    if (!b || !box) return;
    var kind = b.getAttribute('data-fx');
    box.innerHTML = strip(kind);
    box.scrollLeft = 0;
    var rd = document.getElementById('fx-round');
    if (rd) rd.textContent = kind === 'results' ? 'R14' : 'R15';
  });

  /* header search: typing lists matching players and clubs from the short built-in list */
  var si = document.getElementById('site-search'), sg = document.getElementById('site-sugg');
  if (si && sg) {
    var esc = function (t) { return t.replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
    var shut = function () { sg.hidden = true; si.setAttribute('aria-expanded', 'false'); };
    var fill = function () {
      var q = si.value.trim().toLowerCase();
      if (!q) { shut(); return; }
      var hit = SEARCH.filter(function (e) { return (e[1] + ' ' + e[2]).toLowerCase().indexOf(q) > -1; });
      var part = function (kind, title) {
        var rows = hit.filter(function (e) { return e[0] === kind; });
        return rows.length ? '<span class="sg-h">' + title + '</span>' + rows.map(function (e) {
          return '<a href="' + (kind === 'p' ? 'player.html' : 'club.html') + '"><img class="' + (kind === 'p' ? 'av' : 'crest md') + '" src="' + e[3] + '" alt=""><span>' + e[1] + '<small>' + e[2] + '</small></span></a>';
        }).join('') : '';
      };
      sg.innerHTML = hit.length ? part('p', 'Players') + part('c', 'Clubs') : '<span class="none">Nothing found for “' + esc(si.value.trim()) + '”. This mock-up searches a short list only.</span>';
      sg.hidden = false; si.setAttribute('aria-expanded', 'true');
    };
    si.addEventListener('input', fill);
    si.addEventListener('focus', fill);
    var wrap = si.parentNode;
    wrap.addEventListener('focusout', function (ev) { if (!wrap.contains(ev.relatedTarget)) shut(); });
    wrap.addEventListener('keydown', function (ev) {
      var links = [].slice.call(sg.querySelectorAll('a')), at = links.indexOf(document.activeElement);
      if (ev.key === 'Escape') { shut(); si.focus(); }
      else if (ev.key === 'ArrowDown' && links.length && !sg.hidden) { ev.preventDefault(); links[Math.min(at + 1, links.length - 1)].focus(); }
      else if (ev.key === 'ArrowUp' && at > -1) { ev.preventDefault(); (at === 0 ? si : links[at - 1]).focus(); }
      else if (ev.key === 'Enter' && document.activeElement === si && links.length && !sg.hidden) { ev.preventDefault(); links[0].click(); }
    });
  }

  /* trading card: a click turns it over; the pointer tilts it a little (not when the visitor asked for less motion) */
  document.querySelectorAll('button.pcard.flip').forEach(function (c) {
    var tilt = c.querySelector('.pc-tilt'), name = c.getAttribute('data-name') || 'this player';
    c.addEventListener('click', function () {
      var back = c.getAttribute('aria-pressed') !== 'true';
      c.setAttribute('aria-pressed', back ? 'true' : 'false');
      c.setAttribute('aria-label', 'Player card for ' + name + '. Turn to the ' + (back ? 'front' : 'back') + '.');
    });
    if (!tilt || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
    c.addEventListener('pointermove', function (ev) {
      var r = c.getBoundingClientRect(), px = (ev.clientX - r.left) / r.width - 0.5, py = (ev.clientY - r.top) / r.height - 0.5;
      tilt.style.setProperty('--ty', (px * 14).toFixed(1) + 'deg');
      tilt.style.setProperty('--tx', (-py * 12).toFixed(1) + 'deg');
      tilt.style.setProperty('--sc', '1.025');
    });
    c.addEventListener('pointerleave', function () { ['--tx', '--ty', '--sc'].forEach(function (k) { tilt.style.removeProperty(k); }); });
  });

  /* light / dark */
  var root = document.documentElement;
  try { var saved = localStorage.getItem('efh-mode'); if (saved) root.setAttribute('data-mode', saved); } catch (e) {}
  var mt = document.getElementById('mode-toggle');
  if (mt) mt.addEventListener('click', function () {
    var next = root.getAttribute('data-mode') === 'light' ? 'dark' : 'light';
    root.setAttribute('data-mode', next);
    try { localStorage.setItem('efh-mode', next); } catch (e) {}
  });

  /* countdown (mock: counts down from the value on the page) */
  var cd = document.getElementById('countdown');
  if (cd) {
    var left = 2 * 3600 + 21 * 60 + 17;
    var two = function (n) { return (n < 10 ? '0' : '') + n; };
    setInterval(function () {
      if (left > 0) left--;
      cd.innerHTML = two(Math.floor(left / 3600)) + ':' + two(Math.floor(left % 3600 / 60)) + '<small>:' + two(left % 60) + '</small>';
    }, 1000);
  }

  /* button groups: aria-pressed toggles, optional data-show="#panel" swaps panels in the same data-group */
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest('.seg button, .ptabs button');
    if (!b) return;
    var group = b.parentElement;
    group.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
    var show = b.getAttribute('data-show');
    if (show) {
      group.querySelectorAll('button[data-show]').forEach(function (x) {
        var p = document.querySelector(x.getAttribute('data-show'));
        if (p) p.hidden = x !== b;
      });
      drawAll();
    }
    var chart = b.getAttribute('data-chart');
    if (chart) {
      var svg = document.querySelector(chart);
      if (svg) { svg.setAttribute('data-values', b.getAttribute('data-values')); drawChart(svg); }
    }
  });

  /* sortable tables: click a header. Cells sort by data-v when present, else by their text. */
  document.querySelectorAll('table.dt:not([data-nosort])').forEach(function (t) {
    var hr = t.tHead && t.tHead.rows[t.tHead.rows.length - 1]; if (!hr) return;
    var ths = [].slice.call(hr.cells);
    ths.forEach(function (th, i) {
      th.addEventListener('click', function () {
        var asc = th.getAttribute('aria-sort') === 'descending';
        ths.forEach(function (x) { x.removeAttribute('aria-sort'); });
        th.setAttribute('aria-sort', asc ? 'ascending' : 'descending');
        var body = t.tBodies[0], rows = [].slice.call(body.rows);
        var val = function (r) { var c = r.cells[i]; var v = c.getAttribute('data-v') || c.textContent.trim(); var n = parseFloat(v.replace('%', '')); return isNaN(n) ? v.toLowerCase() : n; };
        rows.sort(function (a, b) { var x = val(a), y = val(b); return (x > y ? 1 : x < y ? -1 : 0) * (asc ? 1 : -1); });
        rows.forEach(function (r) { body.appendChild(r); });
        /* when one column carries the td.hi highlight, move it to the column just sorted */
        var his = [].slice.call(body.querySelectorAll('td.hi'));
        if (i > 0 && his.length && his.every(function (c) { return c.cellIndex === his[0].cellIndex; })) {
          his.forEach(function (c) { c.classList.remove('hi'); });
          rows.forEach(function (r) { if (r.cells[i]) r.cells[i].classList.add('hi'); });
        }
      });
    });
  });

  /* line charts: <svg class="chart" data-values="19,32,14" data-labels="R3,R4,R5" data-wins="0,1,0" data-bands="1" data-moves="1"> */
  function drawChart(svg) {
    var v = svg.getAttribute('data-values').split(',').map(Number);
    var labels = (svg.getAttribute('data-labels') || '').split(',');
    var wins = (svg.getAttribute('data-wins') || '').split(',');
    var bands = svg.hasAttribute('data-bands'), moves = svg.hasAttribute('data-moves');
    var W = Math.max(280, Math.round(svg.clientWidth || svg.parentNode.clientWidth || 720)), H = +(svg.getAttribute('data-h') || 210), L = 12, R = 18, T = 26, B = 28;
    var dec = svg.getAttribute('data-dec'); var fmt = function (n) { return dec === null ? n : n.toFixed(+dec); };
    var step = Math.ceil(v.length * 34 / (W - L - R));
    var lo = Math.min.apply(null, v), hi = Math.max.apply(null, v), pad = (hi - lo) * 0.18 || 1;
    lo -= pad; hi += pad;
    var x = function (i) { return L + (v.length === 1 ? 0 : i * (W - L - R) / (v.length - 1)); };
    var y = function (n) { return T + (hi - n) / (hi - lo) * (H - T - B); };
    var col = function (n, i) {
      if (moves) return i === 0 || n === v[i - 1] ? 'var(--ink)' : n > v[i - 1] ? 'var(--green)' : 'var(--red)';
      if (!bands) return 'var(--accent)';
      return n >= 25 ? 'var(--accent)' : n >= 15 ? 'var(--green)' : n >= 7 ? 'var(--fdr2)' : 'var(--ink)';
    };
    var s = '';
    [0.25, 0.5, 0.75].forEach(function (f) { var gy = T + f * (H - T - B); s += '<line class="gl" x1="' + L + '" x2="' + (W - R) + '" y1="' + gy + '" y2="' + gy + '"/>'; });
    var pts = v.map(function (n, i) { return x(i).toFixed(1) + ',' + y(n).toFixed(1); }).join(' ');
    s += '<polygon class="ar" points="' + x(0) + ',' + (H - B) + ' ' + pts + ' ' + x(v.length - 1) + ',' + (H - B) + '"/>';
    s += '<polyline class="ln" points="' + pts + '"/>';
    /* phones: print a value only where it does not run into one already printed (first, last, highest and lowest go first) */
    var show = v.map(function () { return true; });
    if (PHONE.matches && v.length > 1) {
      var lw = Math.max.apply(null, v.map(function (n) { return String(fmt(n)).length; })) * 6.6 + 6, placed = [];
      var want = [v.indexOf(Math.max.apply(null, v)), v.indexOf(Math.min.apply(null, v)), v.length - 1, 0];
      v.forEach(function (n, i) { if (want.indexOf(i) < 0) want.push(i); });
      show = v.map(function () { return false; });
      want.forEach(function (i) {
        var cx = i === 0 ? x(i) + lw / 2 : i === v.length - 1 ? x(i) - lw / 2 : x(i);
        if (placed.every(function (p) { return Math.abs(p - cx) >= lw; })) { placed.push(cx); show[i] = true; }
      });
    }
    v.forEach(function (n, i) {
      if (wins[i] === '1') s += '<circle cx="' + x(i) + '" cy="' + y(n) + '" r="7" fill="none" stroke="var(--ink)" stroke-width="1.5"/>';
      s += '<circle cx="' + x(i) + '" cy="' + y(n) + '" r="4" fill="var(--card)" stroke="' + col(n, i) + '" stroke-width="2.2"/>';
      if (show[i]) s += '<text x="' + x(i) + '" y="' + (y(n) - 11) + '" text-anchor="' + (i === 0 ? 'start' : i === v.length - 1 ? 'end' : 'middle') + '">' + fmt(n) + '</text>';
      if (labels[i] && (i === v.length - 1 || (i % step === 0 && (!PHONE.matches || x(v.length - 1) - x(i) > 30)))) s += '<text class="ax" x="' + x(i) + '" y="' + (H - 8) + '" text-anchor="' + (i === 0 ? 'start' : i === v.length - 1 ? 'end' : 'middle') + '">' + labels[i] + '</text>';
    });
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.style.height = H + 'px';
    svg.innerHTML = s;
  }
  var drawAll = function () { document.querySelectorAll('svg.chart[data-values]').forEach(function (s) { if (s.clientWidth || s.parentNode.clientWidth) drawChart(s); }); };
  drawAll();
  var rz; window.addEventListener('resize', function () { clearTimeout(rz); rz = setTimeout(function () { drawAll(); edges(); }, 150); });

  /* ---------- collapsible sections (phone only) ----------
     <section class="card" id="value-board" data-fold="closed" data-fold-sum="Diarra · 1.67 points per credit">
     - data-fold="open" | "closed": how the section starts on a phone. The visitor's own choice is kept per page and id.
     - data-fold-sum: one line shown under the title while the section is closed (a page script may change it).
     - The header is the first child that is [data-fold-head], .ch, h2 or h3. Its title becomes a button with a chevron;
       everything after the header moves into a body that opens and closes. A header h3 puts the summary on the title row.
     - <main data-fold-all> adds an "Expand all / Collapse all" button at the top of the page.
     Built only at 720px and narrower, and taken apart again above that, so the desktop page is untouched. */
  var FOLD_PAGE = (location.pathname.split('/').pop() || 'index').replace(/\.html?$/, '');
  var CHEV = '<svg class="fold-chev" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';
  var CALM = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: true };
  function foldMemory(id, open) {
    var k = 'efh-fold:' + FOLD_PAGE + ':' + id;
    try {
      if (open === undefined) { var v = localStorage.getItem(k); return v === null ? null : v === '1'; }
      localStorage.setItem(k, open ? '1' : '0');
    } catch (e) { return null; }
  }
  function foldHead(sec) {
    for (var c = sec.firstElementChild; c; c = c.nextElementSibling) if (c.matches('[data-fold-head], .ch, h2, h3')) return c;
    return null;
  }
  function foldRefresh(body) {
    $all('svg.chart[data-values]', body).forEach(function (s) { if (s.clientWidth || s.parentNode.clientWidth) drawChart(s); });
    edges();
    try { window.dispatchEvent(new Event('resize')); } catch (e) {}
  }
  function foldSet(sec, open, animate) {
    var f = sec._fold; if (!f) return;
    var txt = sec.getAttribute('data-fold-sum') || '';
    f.sum.textContent = txt; f.sum.hidden = !txt;
    f.btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (f.anim) { f.anim.cancel(); f.anim = null; f.body.classList.remove('fold-anim'); }
    var was = !f.body.hidden;
    sec.classList.toggle('is-shut', !open);
    if (!animate || CALM.matches || !f.body.animate || was === open) {
      f.body.hidden = !open;
      if (open) foldRefresh(f.body);
      return;
    }
    var h;
    f.body.classList.add('fold-anim');
    if (open) {
      f.body.hidden = false; h = f.body.scrollHeight; foldRefresh(f.body);
      f.anim = f.body.animate([{ height: '0px', opacity: 0 }, { height: h + 'px', opacity: 1 }], { duration: 220, easing: 'cubic-bezier(.2,0,0,1)' });
    } else {
      h = f.body.offsetHeight;
      f.anim = f.body.animate([{ height: h + 'px', opacity: 1 }, { height: '0px', opacity: 0 }], { duration: 170, easing: 'cubic-bezier(.4,0,1,1)' });
    }
    f.anim.onfinish = function () { f.anim = null; f.body.classList.remove('fold-anim'); if (!open) f.body.hidden = true; };
  }
  function foldSetup(sec) {
    if (sec._fold) return;
    var hd = foldHead(sec); if (!hd) return;
    var tt = hd.matches('h2, h3, .ct') ? hd : (hd.querySelector('h2, h3, .ct') || hd);
    if (!sec.id) { sec.id = 'fold-' + tt.textContent.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40); sec._foldId = true; }
    var btn = document.createElement('button'), label = document.createElement('span'), sum = document.createElement('span'), links = [];
    btn.type = 'button'; btn.className = 'fold-tg'; label.className = 'fold-tt'; sum.className = 'fold-sum';
    while (tt.firstChild) label.appendChild(tt.firstChild);
    /* a link inside the title cannot sit inside the button: keep its text, put the link back above 720px */
    $all('a', label).forEach(function (a) {
      var s = document.createElement('span');
      s.className = 'fold-unlink';
      while (a.firstChild) s.appendChild(a.firstChild);
      a.parentNode.replaceChild(s, a); links.push([s, a]);
    });
    btn.appendChild(label); btn.appendChild(sum); btn.insertAdjacentHTML('beforeend', CHEV);
    tt.appendChild(btn);
    var body = document.createElement('div');
    body.className = 'fold-body'; body.id = sec.id + '-body';
    while (hd.nextSibling) body.appendChild(hd.nextSibling);
    sec.appendChild(body);
    btn.setAttribute('aria-controls', body.id);
    hd.classList.add('fold-hd'); sec.classList.add('foldsec');
    if (hd.tagName === 'H3') sec.classList.add('fold-sub');
    sec._fold = { hd: hd, tt: tt, btn: btn, label: label, sum: sum, body: body, links: links };
    var mem = foldMemory(sec.id);
    foldSet(sec, mem === null ? sec.getAttribute('data-fold') !== 'closed' : mem, false);
  }
  function foldTeardown(sec) {
    var f = sec._fold; if (!f) return;
    if (f.anim) f.anim.cancel();
    f.links.forEach(function (p) { while (p[0].firstChild) p[1].appendChild(p[0].firstChild); p[0].parentNode.replaceChild(p[1], p[0]); });
    while (f.label.firstChild) f.tt.insertBefore(f.label.firstChild, f.btn);
    f.tt.removeChild(f.btn);
    while (f.body.firstChild) sec.insertBefore(f.body.firstChild, f.body);
    sec.removeChild(f.body);
    f.hd.classList.remove('fold-hd'); sec.classList.remove('foldsec', 'fold-sub', 'is-shut');
    if (sec._foldId) { sec.removeAttribute('id'); delete sec._foldId; }
    delete sec._fold;
  }
  function foldAllLabel() {
    var b = document.querySelector('.foldall-btn'); if (!b) return;
    var shut = $all('.foldsec').some(function (s) { return s.classList.contains('is-shut'); });
    b.textContent = shut ? 'Expand all' : 'Collapse all';
  }
  /* open every closed section around an element (a link to #id, a search hit) */
  function foldReveal(el) {
    var s = el && el.closest ? el.closest('.foldsec.is-shut') : null;
    while (s) { foldSet(s, true, false); s = s.parentElement ? s.parentElement.closest('.foldsec.is-shut') : null; }
    foldAllLabel();
  }
  function foldHash() {
    if (location.hash.length < 2) return;
    try { foldReveal(document.getElementById(decodeURIComponent(location.hash.slice(1)))); } catch (e) {}
  }
  function folds(on) {
    $all('[data-fold]').forEach(on ? foldSetup : foldTeardown);
    var main = document.querySelector('main[data-fold-all]'), bar = document.querySelector('.foldall');
    if (on && main && !bar) {
      bar = document.createElement('div');
      bar.className = 'foldall';
      bar.innerHTML = '<button type="button" class="foldall-btn"></button>';
      var first = main.firstElementChild;
      if (first && first.classList.contains('backlink')) { bar.classList.add('beside'); main.insertBefore(bar, first.nextSibling); }
      else main.insertBefore(bar, first);
    } else if (!on && bar) bar.parentNode.removeChild(bar);
    if (on) { foldAllLabel(); foldHash(); }
  }
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest('.fold-tg, .foldall-btn');
    if (!b) return;
    if (b.classList.contains('foldall-btn')) {
      var open = b.textContent === 'Expand all';
      $all('.foldsec').forEach(function (s) { foldSet(s, open, false); foldMemory(s.id, open); });
    } else {
      var sec = b.closest('.foldsec'), on = b.getAttribute('aria-expanded') !== 'true';
      foldSet(sec, on, true); foldMemory(sec.id, on);
    }
    foldAllLabel();
  });
  window.addEventListener('hashchange', foldHash);
  if (PHONE.matches) folds(true);
  if (PHONE.addEventListener) PHONE.addEventListener('change', function (e) { folds(e.matches); });

  window.EFH = { drawChart: drawChart, edges: edges, phone: PHONE, reveal: foldReveal };
})();
