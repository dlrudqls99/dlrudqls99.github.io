---
layout: default
title: Home
---

<div class="home">
  <p class="eyebrow">~/notes</p>
  <h1>Notes on building and learning.</h1>
  <p class="lede">I'm Kyungbin Lee (dlrudqls99), a Forward Deployed Engineer in Tokyo. I write practical notes on AI agents, production RAG, CS fundamentals, and software engineering.</p>
  <p class="stats"><span>{{ site.posts.size }} notes</span><span>{{ site.categories.size }} topics</span><span>{{ site.tags.size }} tags</span><span>updated {{ site.posts.first.date | date: "%b %-d, %Y" }}</span></p>

  <section>
    <div class="row-head"><h2>Recently updated</h2><a href="{{ '/posts/' | relative_url }}">all notes →</a></div>
    <ul class="note-list">
      {% for p in site.posts limit: 6 %}
      <li>
        <a href="{{ p.url | relative_url }}">{{ p.title }}</a>
        <span class="muted">{% assign pcat = p.categories | first %}{% include cat-label.html cat=pcat %}</span>
        <time datetime="{{ p.date | date_to_xmlschema }}">{{ p.date | date: "%Y-%m-%d" }}</time>
      </li>
      {% endfor %}
    </ul>
  </section>

  <section>
    <div class="row-head"><h2>Browse by topic</h2></div>
    <div class="chips">
      {% assign cats = site.categories | sort %}
      {% for c in cats %}<a class="chip" href="{{ '/categories/' | relative_url }}#{{ c[0] | slugify }}">{% assign cname = c[0] %}{% include cat-label.html cat=cname %} <span class="count">{{ c[1].size }}</span></a>{% endfor %}
    </div>
  </section>
</div>
