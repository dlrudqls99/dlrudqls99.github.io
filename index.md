---
layout: default
title: Home
description: Personal engineering notes on software, AI agents, and FDE practice.
---

<div class="page study-home">
  <header class="study-intro">
    <h1>Engineering Notes</h1>
    <p>Practical notes on software engineering, AI agents, and building reliable systems.</p>
  </header>

  {% if site.posts.size > 0 %}
  <section class="study-track" aria-labelledby="home-recent">
    <div class="study-home-heading">
      <h2 id="home-recent">Recent notes</h2>
      <a href="{{ '/posts/' | relative_url }}">All notes →</a>
    </div>
    <ul class="note-list">
      {% for post in site.posts limit: 8 %}
      <li>
        <a href="{{ post.url | relative_url }}">{{ post.title | escape }}</a>
        <time datetime="{{ post.date | date_to_xmlschema }}">{{ post.date | date: "%b %-d, %Y" }}</time>
      </li>
      {% endfor %}
    </ul>
  </section>
  {% endif %}
</div>
