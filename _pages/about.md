---
layout: default
permalink: /about/
title: "About"
---

<div class="page about">
  <div class="who">
    <img src="{{ site.author_image | relative_url }}" alt="{{ site.author }}" width="56" height="56">
    <div>
      <h1>{{ site.author }}</h1>
      <p class="muted">{{ site.author_role }} · <a href="https://github.com/{{ site.github_username }}">github.com/{{ site.github_username }}</a> · <a href="{{ site.author_linkedin }}">LinkedIn</a></p>
    </div>
  </div>

  <p>This is my knowledge base. I write down what I learn so I don't have to learn it twice, and I keep it public in case it saves someone else a few hours.</p>

  <h2>What's in here</h2>
  <ul>
    <li><strong>AI engineering</strong>: agents, production RAG, evaluation, harness and loop engineering, token costs.</li>
    <li><strong>CS fundamentals</strong>: hash tables, Big-O, trees and graphs, concurrency.</li>
    <li><strong>Software</strong>: Python patterns, setup notes, design decisions, deployment gotchas.</li>
  </ul>

  <h2>How it's organized</h2>
  <p>The left tree groups notes by topic. Tags cross-link them, each note links to its neighbours in time, and <kbd>Ctrl K</kbd> searches everything.</p>

  <h2>Handy features</h2>
  <ul>
    <li><strong>Garden</strong>: notes mature over time — 🌱 Seedling, 🌿 Growing, 🌳 Evergreen — judged automatically by age, tending and reads — never by length. The <a href="{{ '/garden/' | relative_url }}">Garden page</a> shows the whole picture.</li>
    <li><strong>Themes</strong>: Night, Day, Golden Gate Dusk, and Palo Alto Blush — the same four palettes as the San Marcos Sunset VS Code themes.</li>
    <li><strong>Hover previews</strong>: hover any note link to peek at it, Obsidian-style.</li>
    <li><strong>Keyboard</strong>: <kbd>g</kbd> then <kbd>h</kbd> home, <kbd>a</kbd> all notes, <kbd>d</kbd> garden.</li>
    <li><strong>Callouts</strong>: in Markdown, start a blockquote with <code>[!NOTE]</code>, <code>[!TIP]</code>, <code>[!WARNING]</code>, <code>[!IMPORTANT]</code>, <code>[!EXAMPLE]</code>, <code>[!QUESTION]</code>, <code>[!SUCCESS]</code>, <code>[!DANGER]</code>, <code>[!INFO]</code> or <code>[!QUOTE]</code> — optionally followed by a title — and it renders as a styled callout box.</li>
  </ul>
</div>
