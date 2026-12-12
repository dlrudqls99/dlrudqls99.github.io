(function () {
  var savedKey = 'kb-saved-notes';
  var button = document.querySelector('[data-bookmark]');
  var savedList = document.getElementById('saved-notes');
  var note = document.querySelector('.note-body');
  var path = location.pathname;
  var storage;

  try {
    storage = window.localStorage;
    storage.setItem('kb-storage-check', '1');
    storage.removeItem('kb-storage-check');
  } catch (e) {
    var empty = document.getElementById('saved-empty');
    if (empty) empty.textContent = 'Browser storage is unavailable.';
    storage = null;
  }

  function saved() {
    if (!storage) return [];
    try {
      var items = JSON.parse(storage.getItem(savedKey) || '[]');
      return Array.isArray(items) ? items : [];
    } catch (e) { return []; }
  }
  function updateSaved() {
    var items = saved();
    if (button) {
      var active = items.indexOf(path) !== -1;
      button.setAttribute('aria-pressed', String(active));
      var label = button.querySelector('[data-bookmark-label]');
      if (label) label.textContent = active ? 'Saved' : 'Save';
    }
    if (savedList) {
      var count = 0;
      savedList.querySelectorAll('[data-saved-url]').forEach(function (item) {
        item.hidden = items.indexOf(item.dataset.savedUrl) === -1;
        if (!item.hidden) count++;
      });
      savedList.hidden = !count;
      document.getElementById('saved-empty').hidden = !!count;
    }
  }
  if (button && storage) {
    button.style.visibility = 'visible';
    button.addEventListener('click', function () {
      var items = saved();
      var index = items.indexOf(path);
      if (index < 0) items.push(path); else items.splice(index, 1);
      try { storage.setItem(savedKey, JSON.stringify(items)); updateSaved(); }
      catch (e) { var l = button.querySelector('[data-bookmark-label]'); if (l) l.textContent = 'Could not save'; }
    });
  }
  updateSaved();
  window.addEventListener('storage', function (event) { if (event.key === savedKey) updateSaved(); });
  if (!note) return;

  var resume = document.querySelector('[data-resume]');
  var positionKey = 'kb-position:' + path;
  var position = storage ? Number(storage.getItem(positionKey)) : 0;
  if (Number.isFinite(position) && position > 100) {
    resume.style.visibility = 'visible';
    resume.addEventListener('click', function () {
      window.scrollTo({ top: position, behavior: 'auto' });
      resume.style.visibility = 'hidden';
    });
  }
  var timer, userScrolled = false;
  ['wheel', 'touchstart', 'pointerdown', 'keydown'].forEach(function (type) {
    window.addEventListener(type, function () { userScrolled = true; }, { passive: true });
  });
  window.addEventListener('scroll', function () {
    if (!storage || !userScrolled) return;
    clearTimeout(timer);
    timer = setTimeout(function () {
      try { storage.setItem(positionKey, String(Math.round(window.scrollY))); } catch (e) {}
    }, 300);
  }, { passive: true });
  window.addEventListener('pagehide', function () {
    if (timer) {
      clearTimeout(timer);
      try { storage.setItem(positionKey, String(Math.round(window.scrollY))); } catch (e) {}
    }
  });

  var query = new URLSearchParams(location.search).get('find');
  if (!query || !query.trim()) return;
  query = query.trim();
  var walker = document.createTreeWalker(note, NodeFilter.SHOW_TEXT);
  var nodes = [], current;
  while ((current = walker.nextNode())) {
    if (!current.parentElement.closest('script, style, button, textarea')) nodes.push(current);
  }
  var first = null, count = 0;
  nodes.forEach(function (node) {
    var text = node.nodeValue;
    var lower = text.toLowerCase();
    var term = query.toLowerCase();
    var at = lower.indexOf(term);
    if (at < 0) return;
    var fragment = document.createDocumentFragment(), start = 0;
    while (at >= 0) {
      fragment.appendChild(document.createTextNode(text.slice(start, at)));
      var mark = document.createElement('mark');
      mark.className = 'search-match';
      mark.textContent = text.slice(at, at + query.length);
      fragment.appendChild(mark);
      if (!first) first = mark;
      count++;
      start = at + query.length;
      at = lower.indexOf(term, start);
    }
    fragment.appendChild(document.createTextNode(text.slice(start)));
    node.replaceWith(fragment);
  });
  var status = document.querySelector('[data-search-status]');
  status.hidden = false;
  status.textContent = count ? count + ' matches for “' + query + '” in this note' : 'No matches for “' + query + '” in the note body.';
  if (first) first.scrollIntoView({ block: 'center' });
})();
