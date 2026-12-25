(function () {
  var note = document.querySelector('.note-body');
  if (!note) return;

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
