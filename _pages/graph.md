---
layout: default
title: "Graph"
permalink: /graph/
---

<div class="page graph-page">
  <h1>🕸️ Graph</h1>
  {% include note-graph.html %}
  <div id="graph-overview" hidden>
    <p class="lede">Lines connect notes with shared tags. Drag a node to move it, or click to open the note.</p>
    <div class="graph-wrap"><canvas id="graph-canvas"></canvas></div>
    <div class="graph-legend" id="graph-legend"></div>
  </div>
  <p id="graph-fallback" hidden>Could not load the graph. <a href="{{ '/posts/' | relative_url }}">Browse all notes</a></p>
  <noscript><a href="{{ '/posts/' | relative_url }}">Browse all notes</a></noscript>
</div>
