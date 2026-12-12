---
layout: default
title: Home
---

<div class="home edition">
  {% assign lead = site.posts.first %}
  {% if lead %}
  {% assign lead_cat = lead.categories | first %}
  <div class="front-page">
    <article class="lead-story">
      <div class="story-meta">{% if lead_cat %}<a href="{{ '/categories/' | relative_url }}#{{ lead_cat | slugify }}">{% include cat-label.html cat=lead_cat %}</a> · {% endif %}<time datetime="{{ lead.date | date_to_xmlschema }}">{{ lead.date | date: "%b %-d, %Y" }}</time></div>
      <h1><a href="{{ lead.url | relative_url }}">{{ lead.title | escape }}</a></h1>
      <p>{{ lead.description | default: lead.excerpt | strip_html | normalize_whitespace | truncatewords: 40 | escape }}</p>
    </article>
    <div class="side-stories">
      {% for p in site.posts offset: 1 limit: 2 %}
      <article>
        <time class="story-meta" datetime="{{ p.date | date_to_xmlschema }}">{{ p.date | date: "%b %-d, %Y" }}</time>
        <h2><a href="{{ p.url | relative_url }}">{{ p.title | escape }}</a></h2>
      </article>
      {% endfor %}
    </div>
  </div>
  {% else %}
  <h1>{{ site.title | escape }}</h1>
  {% endif %}

  <section>
    <div class="row-head"><h2>More notes</h2><a href="{{ '/posts/' | relative_url }}">All notes →</a></div>
    <ul class="note-list">
      {% for p in site.posts offset: 3 limit: 3 %}
      <li>
        <a href="{{ p.url | relative_url }}">{{ p.title | escape }}</a>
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
  <p class="editor-pick">Pinned · <a href="{% post_url 2026-11-22-how-do-you-know-your-ai-system-is-working %}">How Do You Know Your AI System Is Working?</a></p>
</div>
