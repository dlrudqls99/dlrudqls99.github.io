---
layout: default
title: "Topics"
permalink: /categories/
---

<div class="page">
  <h1>Topics</h1>
  {% assign cats = site.categories | sort %}
  {% for c in cats %}
  <h2 class="tag-head" id="{{ c[0] | slugify }}">{% assign cname = c[0] %}{% include cat-label.html cat=cname %}<span class="tag-count">{{ c[1].size }}</span></h2>
  <ul class="note-list">
    {% for p in c[1] %}
    <li>
      <span class="note-main"><a href="{{ p.url | relative_url }}">{{ p.title }}</a></span>
      <span class="note-side"><time datetime="{{ p.date | date_to_xmlschema }}">{{ p.date | date: "%Y-%m-%d" }}</time></span>
    </li>
    {% endfor %}
  </ul>
  {% endfor %}
</div>
