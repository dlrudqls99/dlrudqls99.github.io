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
      <p class="muted">{{ site.author_role }} · <a href="https://github.com/{{ site.github_username }}">GitHub</a> · <a href="{{ site.author_linkedin }}">LinkedIn</a></p>
    </div>
  </div>
  <p>This is my personal engineering lab. I use it to explore problems, build small experiments, test my assumptions, and keep an honest record of what I learned.</p>
  <h2>Lab method</h2>
  <p>Each experiment starts with a problem and my initial approach. I document the implementation, results, limitations, and next steps. The <a href="{{ '/lab/' | relative_url }}">lab status</a> reflects evidence, not popularity or time.</p>
  <p class="muted">All experiments use personal or synthetic material. No customer or confidential work data is published here.</p>
  <h2>Tools</h2>
  <p>Press <kbd>Ctrl K</kbd> to search experiments. Choose from the four San Marcos Sunset palettes in the sidebar.</p>
</div>
