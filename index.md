---
layout: default
title: Home
description: A personal engineering lab for hands-on experiments, implementation, and lessons learned.
---

<div class="page study-home">
  <header class="study-intro">
    <h1>Kyungbin's Lab</h1>
    <p>My experiments in software engineering and applied AI. I start with a problem, try an approach, write code, and record what worked, what didn't, and what I still need to learn.</p>
  </header>
  {% if site.posts.size > 0 %}
  <section class="study-track" aria-labelledby="home-recent">
    <div class="study-home-heading">
      <h2 id="home-recent">Latest experiments</h2>
      <a href="{{ '/lab/' | relative_url }}">Lab status →</a>
    </div>
    <ul class="note-list">
      {% for post in site.posts limit: 8 %}
      <li>
        <span class="note-main"><a href="{{ post.url | relative_url }}">{{ post.title | escape }}</a>
          <span class="note-desc">{{ post.description | escape }}</span></span>
        <span class="note-side">{% include lab-stage.html post=post %}<time datetime="{{ post.date | date_to_xmlschema }}">{{ post.date | date: "%b %-d, %Y" }}</time></span>
      </li>
      {% endfor %}
    </ul>
  </section>
  {% endif %}
  <section class="lab-home-method" aria-labelledby="home-method">
    <h2 id="home-method">How I work</h2>
    <p class="muted">Problem → initial approach → experiment → evidence → lessons.</p>
    <p class="muted">The lab is a record of things I have actually tried, not a collection of polished explanations.</p>
  </section>
</div>
