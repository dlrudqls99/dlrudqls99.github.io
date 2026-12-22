---
layout: default
title: "All notes"
permalink: /posts/
redirect_from:
  - /study/
---

<div class="page">
  <h1>All notes</h1>
  <p class="lede">{{ site.posts.size }} notes, newest first. Press <kbd>Ctrl K</kbd> to search.</p>

  {% assign years = site.posts | group_by_exp: "p", "p.date | date: '%Y'" %}
  {% for y in years %}
  <h2 class="year">{{ y.name }}<span class="year-count">{{ y.items.size }}</span></h2>
  <ul class="note-list">
    {% for p in y.items %}
    <li>
      <span class="note-main">
        <a href="{{ p.url | relative_url }}">{{ p.title }}</a>
        <span class="note-desc">{{ p.description | default: p.excerpt | strip_html | strip_newlines | truncate: 140 }}</span>
      </span>
      <span class="note-side">
        <span class="muted">{% assign pcat = p.categories | first %}{% include cat-label.html cat=pcat %}</span>
        <time datetime="{{ p.date | date_to_xmlschema }}">{{ p.date | date: "%b %-d" }}</time>
      </span>
    </li>
    {% endfor %}
  </ul>
  {% endfor %}
</div>
