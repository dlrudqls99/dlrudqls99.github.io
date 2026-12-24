/* Completed lab sessions only; an article's publish date is not activity. */
(function () {
  'use strict';
  var grid = document.getElementById('lab-heatmap');
  if (!grid) return;
  var detail = document.getElementById('lab-day-detail');
  var summary = document.getElementById('lab-activity-summary');
  var labels = { design: 'Design', implementation: 'Implementation', review: 'Review' };
  var sessions = [];
  try { sessions = JSON.parse(document.getElementById('lab-sessions').textContent); } catch (e) {}
  var byDay = {};
  sessions.forEach(function (s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s.date) || !labels[s.kind]) return;
    (byDay[s.date] || (byDay[s.date] = [])).push(s);
  });

  // Use the author's Tokyo day, independent of the visitor's time zone.
  var parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  var fields = {};
  parts.forEach(function (p) { fields[p.type] = p.value; });
  var today = new Date(fields.year + '-' + fields.month + '-' + fields.day + 'T00:00:00Z');
  var start = new Date(today);
  start.setUTCDate(start.getUTCDate() - start.getUTCDay() - 51 * 7);
  var end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 52 * 7);
  var keyOf = function (d) { return d.toISOString().slice(0, 10); };
  var activeDays = 0, count = 0, latest = null, selected = null;
  function show(day, button) {
    if (selected) selected.classList.remove('selected');
    selected = button;
    if (selected) selected.classList.add('selected');
    detail.textContent = '';
    var heading = document.createElement('strong');
    heading.textContent = day;
    detail.appendChild(heading);
    var list = document.createElement('ul');
    byDay[day].forEach(function (s) {
      var li = document.createElement('li');
      var link = document.createElement('a');
      link.href = s.url;
      link.textContent = s.title;
      li.appendChild(document.createTextNode(labels[s.kind] + ' · '));
      li.appendChild(link); list.appendChild(li);
    });
    detail.appendChild(list);
  }
  var d = new Date(start), lastMonth = -1;
  while (d < end) {
    var col = document.createElement('div'); col.className = 'hm-col';
    var month = document.createElement('span'); month.className = 'hm-month';
    if (d.getUTCMonth() !== lastMonth) {
      month.textContent = d.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
      lastMonth = d.getUTCMonth();
    }
    col.appendChild(month);
    for (var i = 0; i < 7; i++) {
      var key = keyOf(d), rows = d <= today ? byDay[key] : null;
      var cell = document.createElement(rows ? 'button' : 'span');
      cell.className = 'hm-cell';
      cell.title = key + (rows ? ' · ' + rows.map(function(s) { return labels[s.kind]; }).join(', ') : ' · No session');
      if (d > today) cell.classList.add('hm-future');
      if (rows) {
        activeDays++; count += rows.length;
        var kinds = Array.from(new Set(rows.map(function(s) { return s.kind; })));
        cell.classList.add(kinds.length > 1 ? 'hm-mixed' : 'hm-' + kinds[0]);
        cell.type = 'button';
        cell.setAttribute('aria-label', cell.title + ' (' + rows.length + ' completed session' + (rows.length === 1 ? '' : 's') + ')');
        cell.addEventListener('click', (function(k, b) { return function() { show(k,b); }; })(key, cell));
        latest = {day:key, button:cell};
      } else cell.setAttribute('aria-hidden','true');
      col.appendChild(cell);
      d.setUTCDate(d.getUTCDate() + 1);
    }
    grid.appendChild(col);
  }
  summary.textContent = count + ' completed session' + (count === 1 ? '' : 's') + ' · ' + activeDays + ' active day' + (activeDays === 1 ? '' : 's') + ' in the last 52 weeks';
  if (latest) show(latest.day, latest.button);
  else detail.textContent = 'No completed sessions yet.';
  grid.scrollLeft = grid.scrollWidth;
})();
