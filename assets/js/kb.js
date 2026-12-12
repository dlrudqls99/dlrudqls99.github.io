(function () {
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var html = document.documentElement;

  // Theme pickers share one preference across the desktop and mobile layouts.
  var pickers = document.querySelectorAll('.theme-picker');
  var choices = document.querySelectorAll('[data-set-theme]');
  function syncTheme() {
    choices.forEach(function (choice) {
      choice.setAttribute('aria-pressed', String(choice.dataset.setTheme === html.dataset.theme));
    });
  }
  function closeTheme(picker, restoreFocus) {
    picker.open = false;
    if (restoreFocus) $('summary', picker).focus();
  }
  syncTheme();
  choices.forEach(function (choice) {
    choice.addEventListener('click', function () {
      var next = choice.dataset.setTheme;
      html.dataset.theme = next;
      try { localStorage.setItem('theme', next); } catch (e) {}
      syncTheme();
      closeTheme(choice.closest('.theme-picker'), true);
    });
  });
  pickers.forEach(function (picker) {
    picker.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && picker.open) {
        e.stopPropagation();
        closeTheme(picker, true);
      }
    });
  });
  document.addEventListener('click', function (e) {
    pickers.forEach(function (picker) {
      if (picker.open && !picker.contains(e.target)) closeTheme(picker, false);
    });
  });

  // Mobile sidebar
  var navToggle = $('#nav-toggle'), backdrop = $('#backdrop');
  var sidebar = $('#sidebar'), mobile = matchMedia('(max-width: 860px)');
  var behindNav = document.querySelectorAll('.skip-link, .topbar-title, .topbar-actions, #main');
  var oldOverflow = '';
  navToggle.setAttribute('aria-controls', sidebar.id);
  function setNav(open) {
    var wasOpen = document.body.classList.contains('nav-open');
    var focusInside = sidebar.contains(document.activeElement);
    open = mobile.matches && open;
    document.body.classList.toggle('nav-open', open);
    navToggle.setAttribute('aria-expanded', String(open));
    sidebar.inert = mobile.matches && !open;
    behindNav.forEach(function (el) { el.inert = open; });
    if (open) {
      if (!wasOpen) oldOverflow = html.style.overflow;
      html.style.overflow = 'hidden';
      sidebar.setAttribute('role', 'dialog');
      sidebar.setAttribute('aria-modal', 'true');
      sidebar.setAttribute('aria-label', 'Navigation');
      ($('#nav-close') || $('.sb-brand', sidebar)).focus({ preventScroll: true });
    } else {
      if (wasOpen) html.style.overflow = oldOverflow;
      sidebar.removeAttribute('role');
      sidebar.removeAttribute('aria-modal');
      sidebar.removeAttribute('aria-label');
      if (mobile.matches && (wasOpen || focusInside)) navToggle.focus({ preventScroll: true });
    }
  }
  function closeNav() { setNav(false); }
  navToggle.addEventListener('click', function () { setNav(!document.body.classList.contains('nav-open')); });
  backdrop.addEventListener('click', closeNav);
  var navClose = $('#nav-close');
  if (navClose) navClose.addEventListener('click', closeNav);
  mobile.addEventListener('change', closeNav);
  closeNav();
  document.addEventListener('keydown', function (e) {
    if (!document.body.classList.contains('nav-open')) return;
    if (e.key === 'Escape') { e.preventDefault(); closeNav(); return; }
    if (e.key !== 'Tab') return;
    var stops = Array.from(sidebar.querySelectorAll('a[href], button:not(:disabled), summary'))
      .filter(function (el) { return el.getClientRects().length; });
    var first = stops[0], last = stops[stops.length - 1];
    if (document.activeElement === (e.shiftKey ? first : last)) {
      e.preventDefault();
      (e.shiftKey ? last : first).focus();
    }
  });

  // Remember the folders opened by the reader, while keeping the current note visible.
  var groups = document.querySelectorAll('.sb-group');
  var opened = [];
  try { opened = JSON.parse(localStorage.getItem('kb-open-folders') || '[]'); } catch (e) {}
  if (!Array.isArray(opened)) opened = [];
  groups.forEach(function (group) {
    group.open = opened.indexOf(group.dataset.group) !== -1 || !!group.querySelector('.sb-link.active');
    group.querySelector('summary').addEventListener('click', function () {
      var name = group.dataset.group;
      opened = opened.filter(function (item) { return item !== name; });
      if (!group.open) opened.push(name);
      try { localStorage.setItem('kb-open-folders', JSON.stringify(opened)); } catch (e) {}
    });
  });

  // Keep the active note visible in the tree
  var active = $('.sb-nav .sb-link.active');
  if (active && active.scrollIntoView) active.scrollIntoView({ block: 'center' });

  // Outline (right column)
  var tocList = $('#toc-list');
  if (tocList) {
    var heads = document.querySelectorAll('.note-body h2, .note-body h3');
    if (heads.length < 2) { $('#toc').hidden = true; }
    else {
      var links = [];
      heads.forEach(function (h, i) {
        if (!h.id) h.id = 'h-' + i;
        var a = document.createElement('a');
        a.href = '#' + h.id; a.textContent = h.textContent; a.className = h.tagName === 'H3' ? 'lvl3' : '';
        var li = document.createElement('li'); li.appendChild(a); tocList.appendChild(li); links.push(a);
      });
      var io = new IntersectionObserver(function (es) {
        es.forEach(function (e) {
          if (!e.isIntersecting) return;
          links.forEach(function (l) { l.classList.toggle('on', l.hash === '#' + e.target.id); });
        });
      }, { rootMargin: '0px 0px -75% 0px' });
      heads.forEach(function (h) { io.observe(h); });
    }
  }

  // Copy button on code blocks
  document.querySelectorAll('.note-body pre').forEach(function (pre) {
    var b = document.createElement('button');
    b.className = 'copy'; b.type = 'button'; b.textContent = 'copy';
    b.addEventListener('click', function () {
      var code = pre.querySelector('code');
      var text = code ? code.innerText : Array.from(pre.childNodes).filter(function (node) { return node !== b; }).map(function (node) { return node.textContent; }).join('');
      if (!navigator.clipboard || !navigator.clipboard.writeText) { b.textContent = 'copy failed'; return; }
      navigator.clipboard.writeText(text).then(function () {
        b.textContent = 'copied';
      }).catch(function () { b.textContent = 'copy failed'; });
    });
    pre.appendChild(b);
  });

  // Search palette
  var dlg = $('#palette'), input = $('#palette-input'), list = $('#palette-list');
  var index = null, results = [], cursor = 0;
  var base = document.querySelector('script[src*="kb.js"]').getAttribute('src').replace(/assets\/js\/kb\.js(\?.*)?$/, '');

  var loading = false, failed = false;
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-controls', list.id);
  input.setAttribute('aria-expanded', 'true');
  input.setAttribute('aria-autocomplete', 'list');
  var retry = document.createElement('button');
  retry.type = 'button';
  retry.setAttribute('data-search-retry', '');
  retry.textContent = 'Retry search';
  retry.hidden = true;
  retry.addEventListener('click', function () { input.focus(); loadIndex(); });
  list.after(retry);
  function loadIndex() {
    if (index || loading) return;
    loading = true; failed = false; render();
    fetch(base + 'search.json').then(function (r) {
      if (!r.ok) throw new Error('Search unavailable');
      return r.json();
    }).then(function (d) {
      if (!Array.isArray(d)) throw new Error('Invalid search data');
      index = d;
    }).catch(function () { failed = true; }).finally(function () {
      loading = false; render();
    });
  }
  function openPalette() {
    closeNav();
    dlg.showModal(); input.value = ''; render(); input.focus();
    loadIndex();
  }
  function esc(s) { return s.replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function snippet(body, q) {
    var i = body.toLowerCase().indexOf(q);
    if (i < 0) return body.slice(0, 110);
    var s = Math.max(0, i - 50);
    return (s ? '…' : '') + body.slice(s, i) + '<mark>' + body.slice(i, i + q.length) + '</mark>' + body.slice(i + q.length, i + 70);
  }
  function render() {
    var q = input.value.trim().toLowerCase();
    input.removeAttribute('aria-activedescendant');
    retry.hidden = !failed;
    if (!index) {
      list.innerHTML = '<li class="empty" role="status">' + (failed ? 'Could not load notes.' : 'Loading…') + '</li>';
      return;
    }
    results = index.filter(function (p) {
      if (!q) return true;
      return (p.title + ' ' + p.category + ' ' + p.tags + ' ' + p.body).toLowerCase().indexOf(q) >= 0;
    }).sort(function (a, b) {
      var at = a.title.toLowerCase().indexOf(q) >= 0, bt = b.title.toLowerCase().indexOf(q) >= 0;
      return at === bt ? 0 : at ? -1 : 1;
    }).slice(0, 8);
    cursor = 0;
    if (!results.length) { list.innerHTML = '<li class="empty">No notes match.</li>'; return; }
    list.innerHTML = results.map(function (p, i) {
      var inBody = q && p.body.toLowerCase().indexOf(q) >= 0;
      var url = p.url + (inBody ? '?find=' + encodeURIComponent(input.value.trim()) : '');
      return '<li role="option" id="result-' + i + '" aria-selected="' + (i === 0) + '"' + (i === 0 ? ' class="on"' : '') + '><a href="' + esc(url) + '">' +
        '<span class="t">' + esc(p.title) + '</span><span class="m">' + esc(p.category || '') + ' · ' + p.date + '</span>' +
        (q ? '<span class="x">' + snippet(esc(p.body), q) + '</span>' : '') + '</a></li>';
    }).join('');
    input.setAttribute('aria-activedescendant', 'result-0');
  }
  function move(d) {
    var items = list.querySelectorAll('li[role=option]'); if (!items.length) return;
    items[cursor].setAttribute('aria-selected', 'false');
    items[cursor].classList.remove('on');
    cursor = (cursor + d + items.length) % items.length;
    items[cursor].setAttribute('aria-selected', 'true');
    input.setAttribute('aria-activedescendant', items[cursor].id);
    items[cursor].classList.add('on'); items[cursor].scrollIntoView({ block: 'nearest' });
  }
  document.querySelectorAll('[data-search-open]').forEach(function (b) { b.addEventListener('click', openPalette); });
  input.addEventListener('input', render);
  input.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (e.key === 'Enter' && results[cursor]) { e.preventDefault(); list.querySelectorAll('li[role=option] a')[cursor].click(); }
  });
  dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
  document.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); dlg.open ? dlg.close() : openPalette(); }
    else if (e.key === '/' && !dlg.open && !/input|textarea/i.test(document.activeElement.tagName)) { e.preventDefault(); openPalette(); }
  });
})();

/* Note hover preview (Obsidian-style): hover an internal note link, get a peek. */
(function () {
  if (!window.matchMedia || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  var script = document.querySelector('script[src*="kb.js"]');
  if (!script) return;
  var base = script.getAttribute('src').replace(/assets\/js\/kb\.js(\?.*)?$/, '');
  var map = null, loading = false, waiters = [];
  var card = null, timer = null, currentA = null;

  function ensureCard() {
    if (card) return card;
    card = document.createElement('div');
    card.className = 'note-preview';
    card.innerHTML = '<p class="np-title"></p><p class="np-meta"></p><p class="np-body"></p>';
    document.body.appendChild(card);
    return card;
  }
  function load(cb) {
    if (map) return cb(map);
    waiters.push(cb);
    if (loading) return;
    loading = true;
    fetch(base + 'search.json').then(function (r) { return r.json(); }).then(function (d) {
      map = {};
      d.forEach(function (p) { map[p.url] = p; });
      waiters.forEach(function (w) { w(map); });
      waiters = [];
    }).catch(function () { loading = false; waiters = []; });
  }
  function show(a, p) {
    ensureCard();
    card.querySelector('.np-title').textContent = p.title;
    var tags = (p.tags || '').split(' ').filter(Boolean).map(function (t) { return '#' + t; }).join(' ');
    card.querySelector('.np-meta').textContent = p.date + (p.category ? ' · ' + p.category : '') + (tags ? ' · ' + tags : '');
    card.querySelector('.np-body').textContent = (p.body || '').slice(0, 200) + '…';
    var r = a.getBoundingClientRect();
    card.style.display = 'block';
    var x = Math.min(r.left, window.innerWidth - 332);
    var y = r.bottom + 8;
    if (y + 160 > window.innerHeight) y = Math.max(8, r.top - 168);
    card.style.left = Math.max(8, x) + 'px';
    card.style.top = y + 'px';
  }
  function hide() { if (card) card.style.display = 'none'; currentA = null; }

  document.addEventListener('mouseover', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    clearTimeout(timer);
    if (!a) return;
    var href = a.getAttribute('href');
    if (!href) return;
    var path;
    try { path = new URL(href, location.origin).pathname; } catch (err) { return; }
    if (path === location.pathname) return;
    timer = setTimeout(function () {
      load(function (m) {
        var p = m[path];
        if (p && a.isConnected) { currentA = a; show(a, p); }
      });
    }, 320);
  });
  document.addEventListener('mouseout', function (e) {
    if (currentA && e.target === currentA && !currentA.contains(e.relatedTarget)) hide();
  });
  document.addEventListener('click', function () { clearTimeout(timer); hide(); });
  window.addEventListener('scroll', hide, { passive: true });
})();

/* Keyboard navigation (g then h/a/d) */
(function () {
  var script = document.querySelector('script[src*="kb.js"]');
  if (!script) return;
  var base = script.getAttribute('src').replace(/assets\/js\/kb\.js(\?.*)?$/, '');
  var seq = '', timer = null;
  document.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var tag = (document.activeElement && document.activeElement.tagName) || '';
    if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
    if (document.querySelector('dialog[open]')) return;
    if (e.key.length !== 1) return;
    var k = e.key.toLowerCase();
    if (seq === 'g') {
      clearTimeout(timer); seq = '';
      if (k === 'h') location.href = base;
      else if (k === 'a') location.href = base + 'posts/';
      else if (k === 'd') location.href = base + 'garden/';
      return;
    }
    if (k === 'g') { seq = 'g'; timer = setTimeout(function () { seq = ''; }, 600); }
  });
})();

/* Obsidian-style callouts: > [!NOTE] Title */
(function () {
  var TYPES = {
    note: ['✎', 'Note'], info: ['ℹ️', 'Info'], tip: ['💡', 'Tip'],
    success: ['✅', 'Success'], question: ['❓', 'Question'],
    warning: ['⚠️', 'Warning'], danger: ['⛔', 'Danger'],
    important: ['❗', 'Important'], example: ['📌', 'Example'], quote: ['❝', 'Quote']
  };
  document.querySelectorAll('.note-body blockquote').forEach(function (bq) {
    var p = bq.querySelector('p');
    if (!p) return;
    var parts = p.innerHTML.split(/<br\s*\/?>|\n/);
    var m = parts[0].match(/^\s*\[!([a-zA-Z]+)\]\s*(.*)$/);
    if (!m) return;
    var type = m[1].toLowerCase();
    if (!TYPES[type]) return;
    var title = m[2].replace(/<[^>]*>/g, '').trim() || TYPES[type][1];
    parts[0] = '';
    var rest = parts.join('<br>').replace(/^(<br>)+/, '');
    if (rest.trim()) { p.innerHTML = rest; } else { p.remove(); }
    bq.classList.add('callout', 'callout-' + type);
    var head = document.createElement('div');
    head.className = 'callout-title';
    head.innerHTML = '<span class="callout-icon"></span><span></span>';
    head.querySelector('.callout-icon').textContent = TYPES[type][0];
    head.querySelector('span:last-child').textContent = title;
    bq.insertBefore(head, bq.firstChild);
  });
})();

/* GoatCounter per-note view count (shows only when counts are public) */
(function () {
  var countEl = document.querySelector('[data-views-count]');
  if (!countEl) return;
  fetch('https://dlrudqls99.goatcounter.com/counter' + location.pathname + '.json')
    .then(function (r) { return r.json(); })
    .then(function (d) {
      var n = d && d.count != null ? parseInt(String(d.count).replace(/[^0-9]/g, ''), 10) : 0;
      if (!n) return;
      countEl.textContent = d.count;
      document.querySelectorAll('[data-views]').forEach(function (el) { el.classList.add('on'); });
    })
    .catch(function () {});
})();

/* Maturity, part 2: reads can promote a note's stage.
   The stage baked into the HTML is purely time-based (age + tending, see
   _includes/growth.html) — length counts for nothing. GoatCounter's counts
   are public for this site, so fetch each note's unique views and promote —
   never demote — a note that is genuinely read:
     >= 10 unique views   seedling -> growing
     >= 50 unique views   growing  -> evergreen
   Any failure (offline, counts made private) leaves the time stage as-is. */
(function () {
  var GC = 'https://dlrudqls99.goatcounter.com/counter';
  var STAGES = ['seedling', 'growing', 'evergreen'];
  var EMOJI = { seedling: '🌱', growing: '🌿', evergreen: '🌳' };
  var LABEL = { seedling: 'Seedling', growing: 'Growing', evergreen: 'Evergreen' };
  var marks = document.querySelectorAll('[data-growth]');
  var garden = document.querySelector('.page.garden');
  if (!marks.length && !garden) return;

  function stageOfMark(el) {
    for (var i = 0; i < STAGES.length; i++) {
      if (el.classList.contains('growth-' + STAGES[i])) return STAGES[i];
      if (el.getAttribute('title') === LABEL[STAGES[i]]) return STAGES[i];
    }
    return 'seedling';
  }
  function promoted(base, views) {
    var i = STAGES.indexOf(base);
    if (views != null && views >= 10 && i < 1) i = 1;
    if (views != null && views >= 50 && i < 2) i = 2;
    return STAGES[i];
  }
  function applyToMark(el, stage) {
    if (el.classList.contains('growth-badge')) {
      el.classList.remove('growth-seedling', 'growth-growing', 'growth-evergreen');
      el.classList.add('growth-' + stage);
      el.textContent = EMOJI[stage] + ' ' + LABEL[stage];
    } else {
      el.textContent = EMOJI[stage];
      el.setAttribute('title', LABEL[stage]);
    }
  }
  function fetchViews(path) {
    var key = 'kb-gc:' + path;
    try {
      var hit = JSON.parse(sessionStorage.getItem(key) || 'null');
      if (hit && Date.now() - hit.t < 6 * 3600 * 1000) return Promise.resolve(hit.v);
    } catch (e) {}
    return fetch(GC + path + '.json').then(function (r) { return r.json(); }).then(function (d) {
      var v = parseInt(d && (d.count_unique != null ? d.count_unique : d.count), 10);
      if (isNaN(v)) return null;
      try { sessionStorage.setItem(key, JSON.stringify({ v: v, t: Date.now() })); } catch (e) {}
      return v;
    }).catch(function () { return null; });
  }

  // Base (time) stage per note path. Garden sections (below) are
  // authoritative; rendered marks only fill paths the sections did not cover.
  var base = {};

  // On the Garden page, also collect the by-stage lists so they can be
  // regrouped, and take base stages from the sections for any note the
  // sidebar did not cover.
  var sections = null, items = [];
  if (garden) {
    sections = {};
    garden.querySelectorAll('h3').forEach(function (h) {
      var ul = h.nextElementSibling;
      if (!ul || ul.tagName !== 'UL') return;
      STAGES.forEach(function (s) {
        if (h.textContent.indexOf(LABEL[s]) >= 0) sections[s] = ul;
      });
    });
    if (!sections.seedling || !sections.growing || !sections.evergreen) sections = null;
    if (sections) {
      STAGES.forEach(function (s) {
        sections[s].querySelectorAll('li').forEach(function (li) {
          var a = li.querySelector('a[href]');
          if (!a) return;
          var path;
          try { path = new URL(a.getAttribute('href'), location.origin).pathname; } catch (e) { return; }
          var time = li.querySelector('time');
          items.push({ li: li, path: path, when: time ? time.getAttribute('datetime') || '' : '' });
          base[path] = s;
        });
      });
    }
  }

  marks.forEach(function (el) {
    var p = el.getAttribute('data-path');
    if (!(p in base)) base[p] = stageOfMark(el);
  });

  var paths = Object.keys(base);
  if (!paths.length) return;
  Promise.all(paths.map(function (p) {
    return fetchViews(p).then(function (v) { return { path: p, views: v }; });
  })).then(function (rows) {
    var finalStage = {};
    rows.forEach(function (r) { finalStage[r.path] = promoted(base[r.path], r.views); });

    marks.forEach(function (el) {
      var s = finalStage[el.getAttribute('data-path')];
      if (s && s !== stageOfMark(el)) applyToMark(el, s);
    });

    if (sections) {
      // Redistribute the by-stage list items, newest first within a stage.
      items.sort(function (a, b) { return a.when < b.when ? 1 : a.when > b.when ? -1 : 0; });
      var counts = { seedling: 0, growing: 0, evergreen: 0 };
      items.forEach(function (it) {
        var s = finalStage[it.path] || base[it.path];
        counts[s]++;
        sections[s].appendChild(it.li);
      });
      var total = items.length || 1;
      var bar = { seedling: '.seg-seed', growing: '.seg-grow', evergreen: '.seg-ever' };
      STAGES.forEach(function (s) {
        var seg = garden.querySelector(bar[s]);
        if (seg) seg.style.width = (counts[s] * 100 / total) + '%';
      });
      garden.querySelectorAll('.stage-legend li').forEach(function (li) {
        STAGES.forEach(function (s) {
          if (li.textContent.indexOf(LABEL[s]) >= 0) li.textContent = EMOJI[s] + ' ' + LABEL[s] + ' · ' + counts[s];
        });
      });
    }
  }).catch(function () {});
})();
