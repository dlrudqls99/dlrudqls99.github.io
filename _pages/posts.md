---
layout: default
title: "Experiments"
permalink: /posts/
redirect_from:
  - /study/
  - /saved/
---

<div class="page">
  <h1>Experiments</h1>
  <p class="lede">{{ site.posts.size }} experiments, newest first. Press <kbd>Ctrl K</kbd> to search.</p>

  {% assign years = site.posts | group_by_exp: "p", "p.date | date: '%Y'" | sort: "name" | reverse %}
  {% for y in years %}
  <h2 class="year">{{ y.name }}<span class="year-count">{{ y.items.size }}</span></h2>
  {% assign months = y.items | group_by_exp: "p", "p.date | date: '%Y-%m'" | sort: "name" | reverse %}
  {% for month in months %}
  <h3 id="{{ month.name }}">{{ month.items.first.date | date: "%B" }} <span class="muted">({{ month.items.size }})</span></h3>
  <ul class="note-list">
    {% for p in month.items %}
    <li>
      <span class="note-main">
        <a href="{{ p.url | relative_url }}">{{ p.title }}</a>
        <span class="note-desc">{{ p.description | default: p.excerpt | strip_html | strip_newlines | truncate: 140 }}</span>
      </span>
      <span class="note-side">
        {% include lab-stage.html post=p %}
        <time datetime="{{ p.date | date_to_xmlschema }}">{{ p.date | date: "%b %-d" }}</time>
      </span>
    </li>
    {% endfor %}
  </ul>
  {% endfor %}
  {% endfor %}
</div>
