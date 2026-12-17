---
layout: default
title: Home
description: Engineering study notes and worked cases on RAG, AI agents, and production software.
---

<div class="page study-guide study-home">
  <header class="study-intro">
    <h1>Engineering Study Notes</h1>
    <p>Practical notes on RAG, AI agents, and the software that keeps them running.</p>
    <nav class="study-paths" aria-label="Start studying">
      <a class="study-start" href="{% post_url 2026-12-17-rag-pipeline-over-legacy-json %}">Start with the RAG pipeline →</a>
      <a class="study-start" href="{{ '/study/cases/' | relative_url }}">Practice a worked case →</a>
    </nav>
  </header>

  <section class="study-track" aria-labelledby="home-topics">
    <div class="study-home-heading">
      <h2 id="home-topics">Study by topic</h2>
      <a href="{{ '/study/' | relative_url }}">Study guide →</a>
    </div>
    <nav class="chips" aria-label="Study topics">
      {% for track in site.data.study_tracks %}
      <a class="chip" href="{{ '/study/' | relative_url }}#{{ track.id }}">{{ track.title | escape }}</a>
      {% endfor %}
    </nav>
  </section>

  {% if site.posts.size > 0 %}
  <section class="study-track" aria-labelledby="home-recent">
    <div class="study-home-heading">
      <h2 id="home-recent">Recent notes</h2>
      <a href="{{ '/posts/' | relative_url }}">All notes →</a>
    </div>
    <ul class="note-list">
      {% for post in site.posts limit: 3 %}
      <li>
        <a href="{{ post.url | relative_url }}">{{ post.title | escape }}</a>
        <time datetime="{{ post.date | date_to_xmlschema }}">{{ post.date | date: "%b %-d, %Y" }}</time>
      </li>
      {% endfor %}
    </ul>
  </section>
  {% endif %}
</div>
