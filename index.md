---
layout: default
title: Home
---

<div class="home">
  <p class="home-intro"><a href="{{ '/about/' | relative_url }}">Kyungbin Lee</a> · Forward Deployed Engineer in Tokyo</p>
  <header class="home-lead">
    <p class="eyebrow">Start here</p>
    <h1><a href="{% post_url 2026-11-22-how-do-you-know-your-ai-system-is-working %}">How Do You Know Your AI System Is Working?</a></h1>
    <p class="lede">I used to test my RAG system by gut feel, so I built a ten-question check I could run after every change.</p>
  </header>

  <section>
    <div class="row-head"><h2>Latest notes</h2><a href="{{ '/posts/' | relative_url }}">All notes →</a></div>
    <ul class="note-list">
      {% for p in site.posts limit: 6 %}
      <li>
        <a href="{{ p.url | relative_url }}">{{ p.title | escape }}</a>
        <span class="muted">{% assign pcat = p.categories | first %}{% include cat-label.html cat=pcat %}</span>
        <time datetime="{{ p.date | date_to_xmlschema }}">{{ p.date | date: "%b %-d, %Y" }}</time>
      </li>
      {% endfor %}
    </ul>
  </section>

  <section>
    <div class="row-head"><h2>Topics</h2></div>
    <div class="chips">
      {% assign cats = site.categories | sort %}
      {% for c in cats %}<a class="chip" href="{{ '/categories/' | relative_url }}#{{ c[0] | slugify }}">{% assign cname = c[0] %}{% include cat-label.html cat=cname %} <span class="count">{{ c[1].size }}</span></a>{% endfor %}
    </div>
  </section>
</div>
