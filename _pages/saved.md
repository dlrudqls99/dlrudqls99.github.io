---
layout: default
title: Saved experiments
permalink: /saved/
---

<div class="page">
  <h1>Saved experiments</h1>
  <p>Saved in this browser.</p>
  <p id="saved-empty">No saved experiments yet.</p>
  <ul id="saved-notes" class="note-list" hidden>
    {% for post in site.posts %}
    <li data-saved-url="{{ post.url | relative_url | escape }}" hidden><a href="{{ post.url | relative_url }}">{{ post.title | escape }}</a></li>
    {% endfor %}
  </ul>
  <noscript>Enable JavaScript to use saved notes.</noscript>
</div>
