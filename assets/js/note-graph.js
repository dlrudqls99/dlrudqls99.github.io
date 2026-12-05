function openOverview(notes) {
  var canvas = document.getElementById('graph-canvas');
  if (!canvas) return;
  var nodes = notes.map(function (n) {
    return { title: n.title, url: n.url, cat: n.cat || 'Misc', tags: n.tags || [], x: 0, y: 0, vx: 0, vy: 0, deg: 0 };
  });
  var edges = [];
  var byTag = new Map();
  nodes.forEach(function (node, i) {
    var weights = new Map();
    node.tags.forEach(function (tag) {
      if (!byTag.has(tag)) byTag.set(tag, []);
      var prior = byTag.get(tag);
      prior.forEach(function (j) { weights.set(j, (weights.get(j) || 0) + 1); });
      prior.push(i);
    });
    weights.forEach(function (weight, j) {
      edges.push({ a: j, b: i, w: weight });
      nodes[j].deg++;
      node.deg++;
    });
  });
  nodes.forEach(function (n) { n.r = 5 + Math.min(n.deg, 6) * 1.4; });

  var VAR_NAMES = ['--accent', '--accent-2', '--green', '--orange', '--yellow', '--red'];
  var FALLBACK = ['#ff6ca4', '#bda0ff', '#36dec6', '#ff9550', '#ffd05a', '#ff7365'];
  var catColor = {}, fgColor = '#f8eef6', borderColor = '#3a2158';
  function readColors() {
    var cs = getComputedStyle(document.documentElement);
    var cats = [];
    nodes.forEach(function (n) { if (cats.indexOf(n.cat) < 0) cats.push(n.cat); });
    cats.forEach(function (c, k) {
      var v = cs.getPropertyValue(VAR_NAMES[k % VAR_NAMES.length]).trim();
      catColor[c] = v || FALLBACK[k % FALLBACK.length];
    });
    fgColor = cs.getPropertyValue('--fg').trim() || fgColor;
    borderColor = cs.getPropertyValue('--border').trim() || borderColor;
    var legend = document.getElementById('graph-legend');
    if (legend) {
      legend.innerHTML = cats.map(function (c) {
        return '<span class="gleg"><span class="gdot" style="background:' + catColor[c] + '"></span>' + c + '</span>';
      }).join('');
    }
  }
  readColors();
  var toggle = document.getElementById('theme-toggle');
  if (toggle) toggle.addEventListener('click', function () { setTimeout(function () { readColors(); draw(); }, 0); });

  var W = 0, H = 0, dpr = Math.min(window.devicePixelRatio || 1, 2);
  function resize() {
    var rect = canvas.getBoundingClientRect();
    W = rect.width; H = rect.height;
    canvas.width = W * dpr; canvas.height = H * dpr;
    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', function () { resize(); draw(); });

  nodes.forEach(function (n, k) {
    var ang = (k / nodes.length) * Math.PI * 2;
    n.x = 0.5 + 0.32 * Math.cos(ang);
    n.y = 0.5 + 0.32 * Math.sin(ang);
  });

  var hover = null, drag = null, dragMoved = false;

  function step() {
    var i, j;
    for (i = 0; i < nodes.length; i++) {
      for (j = i + 1; j < nodes.length; j++) {
        var a = nodes[i], b = nodes[j];
        var dx = a.x - b.x, dy = a.y - b.y;
        var d2 = dx * dx + dy * dy + 0.0001;
        var f = 0.0016 / d2;
        if (f > 0.05) f = 0.05;
        var d = Math.sqrt(d2);
        var fx = dx / d * f, fy = dy / d * f;
        a.vx += fx; a.vy += fy; b.vx -= fx; b.vy -= fy;
      }
    }
    edges.forEach(function (e) {
      var a = nodes[e.a], b = nodes[e.b];
      var dx = b.x - a.x, dy = b.y - a.y;
      var d = Math.sqrt(dx * dx + dy * dy) + 0.0001;
      var rest = 0.26;
      var f = (d - rest) * 0.012 * (1 + e.w * 0.25);
      a.vx += dx / d * f * d; a.vy += dy / d * f * d;
      b.vx -= dx / d * f * d; b.vy -= dy / d * f * d;
    });
    nodes.forEach(function (n) {
      n.vx += (0.5 - n.x) * 0.0016;
      n.vy += (0.5 - n.y) * 0.0016;
      if (drag === n) return;
      n.vx *= 0.86; n.vy *= 0.86;
      n.x += n.vx; n.y += n.vy;
      n.x = Math.max(0.03, Math.min(0.97, n.x));
      n.y = Math.max(0.04, Math.min(0.96, n.y));
    });
  }

  function draw() {
    var ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, W, H);
    edges.forEach(function (e) {
      var a = nodes[e.a], b = nodes[e.b];
      var hot = hover && (hover === a || hover === b);
      ctx.strokeStyle = catColor[a.cat];
      ctx.globalAlpha = hot ? 0.85 : 0.22 + Math.min(e.w, 3) * 0.08;
      ctx.lineWidth = hot ? 1.8 : 1 + Math.min(e.w, 3) * 0.4;
      ctx.beginPath();
      ctx.moveTo(a.x * W, a.y * H);
      ctx.lineTo(b.x * W, b.y * H);
      ctx.stroke();
    });
    ctx.globalAlpha = 1;
    nodes.forEach(function (n) {
      var x = n.x * W, y = n.y * H;
      ctx.beginPath();
      ctx.arc(x, y, n.r, 0, Math.PI * 2);
      ctx.fillStyle = catColor[n.cat];
      ctx.fill();
      ctx.lineWidth = hover === n ? 2.5 : 1.2;
      ctx.strokeStyle = borderColor;
      ctx.stroke();
      ctx.font = (hover === n ? '600 ' : '') + '11px Inter, sans-serif';
      ctx.fillStyle = fgColor;
      ctx.textAlign = 'center';
      var label = n.title.length > 34 ? n.title.slice(0, 33) + '…' : n.title;
      ctx.fillText(label, x, y + n.r + 14);
    });
  }

  var frame = 0, remaining = 0;
  function layout() {
    remaining = 90;
    if (!frame) frame = requestAnimationFrame(tick);
  }
  function tick() {
    frame = 0;
    if (!canvas.getClientRects().length) return;
    step();
    draw();
    if (--remaining > 0) frame = requestAnimationFrame(tick);
  }
  function show() { resize(); layout(); }

  function pick(ev) {
    var rect = canvas.getBoundingClientRect();
    var mx = (ev.clientX - rect.left) / rect.width;
    var my = (ev.clientY - rect.top) / rect.height;
    var best = null, bd = 1e9;
    nodes.forEach(function (n) {
      var dx = n.x - mx, dy = n.y - my;
      var d = Math.sqrt(dx * dx + dy * dy);
      var thresh = (n.r + 6) / rect.width;
      if (d < thresh && d < bd) { bd = d; best = n; }
    });
    return { node: best, mx: mx, my: my };
  }
  canvas.addEventListener('pointerdown', function (ev) {
    var p = pick(ev);
    if (p.node) { drag = p.node; dragMoved = false; canvas.setPointerCapture(ev.pointerId); }
  });
  canvas.addEventListener('pointermove', function (ev) {
    var p = pick(ev);
    if (drag) {
      drag.x = p.mx; drag.y = p.my; drag.vx = 0; drag.vy = 0; dragMoved = true; layout();
    } else {
      if (hover === p.node) return;
      hover = p.node; draw();
      canvas.style.cursor = hover ? 'pointer' : 'grab';
    }
  });
  canvas.addEventListener('pointerup', function (ev) {
    if (drag && !dragMoved) { window.location.href = drag.url; }
    drag = null;
  });
  canvas.addEventListener('pointerleave', function () { hover = null; drag = null; draw(); });
  return show;
}

function initGraph(notes) {
  var panel = document.querySelector('.note-connections');
  var picker = document.getElementById('graph-focus');
  var overview = document.getElementById('graph-overview');
  var list = document.getElementById('graph-neighbors');
  var showOverview;
  var frequency = new Map();
  notes.forEach(function (note) {
    note.tags = Array.from(new Set(note.tags || []));
    note.tags.forEach(function (tag) { frequency.set(tag, (frequency.get(tag) || 0) + 1); });
  });

  function link(note) {
    var a = document.createElement('a');
    a.href = note.url;
    a.textContent = note.title;
    return a;
  }

  function render(url) {
    var focus = notes.find(function (note) { return note.url === url; });
    if (overview) overview.hidden = !!focus;
    list.replaceChildren();
    if (!focus) {
      if (!overview) return;
      if (!showOverview) showOverview = openOverview(notes);
      showOverview();
      return;
    }
    var matches = [];
    notes.forEach(function (note) {
      if (note === focus) return;
      var shared = note.tags.filter(function (tag) { return focus.tags.includes(tag); });
      if (!shared.length) return;
      var score = shared.reduce(function (sum, tag) { return sum + 1 / (frequency.get(tag) - 1); }, 0);
      matches.push({ note: note, shared: shared, score: score });
    });
    matches.sort(function (a, b) { return b.score - a.score || b.shared.length - a.shared.length; });
    if (!picker && !matches.length) return;
    panel.hidden = false;
    var root = document.createElement('p');
    root.className = 'graph-root';
    if (picker) root.appendChild(link(focus));
    else root.textContent = 'Around this note';
    list.appendChild(root);
    if (!matches.length) {
      list.append('No other notes share a tag with this one yet.');
      return;
    }
    var branches = document.createElement('ul');
    branches.className = 'graph-branches';
    matches.slice(0, 3).forEach(function (match) {
      var item = document.createElement('li');
      var reason = document.createElement('small');
      reason.textContent = match.shared.map(function (tag) { return '#' + tag; }).join(' · ');
      item.append(link(match.note), reason);
      branches.appendChild(item);
    });
    list.appendChild(branches);
  }

  if (picker) {
    notes.forEach(function (note) { picker.add(new Option(note.title, note.url)); });
    picker.add(new Option('All notes — overview', ''));
    panel.hidden = false;
    picker.addEventListener('change', function () { render(picker.value); });
  }
  render(picker ? picker.value : panel.dataset.note);
}

fetch(document.currentScript.dataset.index)
  .then(function (response) {
    if (!response.ok) throw new Error('Note index unavailable');
    return response.json();
  })
  .then(function (data) { initGraph(data.nodes); })
  .catch(function () {
    var fallback = document.getElementById('graph-fallback');
    if (fallback) fallback.hidden = false;
  });
