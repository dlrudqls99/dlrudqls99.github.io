// Keep the source intact when the library, an individual diagram, or JS fails.
const diagrams = [...document.querySelectorAll('.note-body code.language-mermaid')];
let engine;
let work = Promise.resolve();
let nextId = 0;
const darkThemes = ['night', 'golden-gate-dusk'];
const themeMode = () => darkThemes.includes(document.documentElement.dataset.theme) ? 'dark' : 'default';

function library() {
  if (!engine) {
    engine = import('https://cdn.jsdelivr.net/npm/mermaid@11.14.0/dist/mermaid.esm.min.mjs')
      .then(module => module.default);
  }
  return engine;
}

function draw(diagram) {
  // Mermaid configuration is global. Serialize renders, including theme swaps.
  work = work.then(async () => {
    const mode = themeMode();
    if (diagram.mode === mode) return;
    try {
      const mermaid = await library();
      // Set the theme through the application-controlled initialization only.
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: 'strict',
        suppressErrorRendering: true,
        htmlLabels: false,
        theme: mode,
        flowchart: { htmlLabels: false }
      });
      const { svg } = await mermaid.render(`study-diagram-${++nextId}`, diagram.source);
      diagram.output.innerHTML = svg;
      diagram.output.hidden = false;
      if (!diagram.mode) diagram.details.open = false;
      diagram.mode = mode;
      diagram.notice.hidden = true;
    } catch (_) {
      diagram.notice.textContent = 'Diagram unavailable. The source is below.';
      diagram.notice.hidden = false;
      diagram.details.open = true;
    }
  });
}

const active = new Set();
const pending = new Map();
function show(figure) {
  const diagram = pending.get(figure);
  if (!diagram) return;
  pending.delete(figure);
  active.add(diagram);
  draw(diagram);
}
const observer = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
  for (const { target, isIntersecting } of entries) {
    if (!isIntersecting) continue;
    observer.unobserve(target);
    show(target);
  }
}, { rootMargin: '200px' }) : null;

for (const code of diagrams) {
  const pre = code.closest('pre');
  const source = code.textContent.trim();
  // This site authors plain diagrams only: disallow per-diagram configuration.
  if (!pre || !source || /^---(?:\r?\n|$)/.test(source) || source.includes('%%{')) continue;
  const block = pre.closest('.highlighter-rouge') || pre;
  const figure = document.createElement('figure');
  figure.className = 'diagram-figure';
  const output = document.createElement('div');
  output.className = 'diagram-viewport';
  output.hidden = true;
  output.tabIndex = 0;
  output.setAttribute('role', 'region');
  output.setAttribute('aria-label', 'Rendered diagram');
  const notice = document.createElement('p');
  notice.className = 'diagram-status';
  notice.setAttribute('role', 'status');
  notice.hidden = true;
  const details = document.createElement('details');
  details.className = 'diagram-source';
  details.open = true;
  const summary = document.createElement('summary');
  summary.textContent = 'Diagram source';
  details.append(summary);
  figure.append(output, notice, details);
  block.replaceWith(figure);
  details.append(block);
  pending.set(figure, { source, output, details, notice, mode: null });
  if (observer) observer.observe(figure);
  else show(figure);
}

if (diagrams.length > 0) {
  new MutationObserver(() => active.forEach(draw))
    .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
}
