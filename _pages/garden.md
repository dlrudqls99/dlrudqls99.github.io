---
layout: default
title: "Lab status"
permalink: /lab/
redirect_from:
  - /garden/
---

<div class="page lab-status">
  <h1>Lab status</h1>
  <p class="lede">An experiment moves forward when there is evidence, not when it gets old or popular.</p>
  {% assign total = site.posts.size %}
  {% assign hypotheses = 0 %}{% assign experiments = 0 %}{% assign validated = 0 %}
  {% for p in site.posts %}
    {% capture stage %}{% include lab-stage.html post=p raw=true %}{% endcapture %}
    {% if stage == 'validated' %}{% assign validated = validated | plus: 1 %}
    {% elsif stage == 'experiment' %}{% assign experiments = experiments | plus: 1 %}
    {% else %}{% assign hypotheses = hypotheses | plus: 1 %}{% endif %}
  {% endfor %}
  <div class="lab-stats">
    <div class="gstat"><span class="gstat-num">{{ hypotheses }}</span><span class="gstat-label">◇ Hypothesis</span></div>
    <div class="gstat"><span class="gstat-num">{{ experiments }}</span><span class="gstat-label">🧪 Experiment</span></div>
    <div class="gstat"><span class="gstat-num">{{ validated }}</span><span class="gstat-label">✓ Validated</span></div>
  </div>

  {% if total > 0 %}
  <div class="stage-bar" role="img" aria-label="{{ hypotheses }} hypotheses, {{ experiments }} experiments, {{ validated }} validated">
    <span class="seg seg-hypothesis" style="width: {{ hypotheses | times: 100.0 | divided_by: total }}%"></span>
    <span class="seg seg-experiment" style="width: {{ experiments | times: 100.0 | divided_by: total }}%"></span>
    <span class="seg seg-validated" style="width: {{ validated | times: 100.0 | divided_by: total }}%"></span>
  </div>
  {% endif %}

  <section class="lab-activity" aria-labelledby="activity-title">
    <h2 id="activity-title">Lab Activity</h2>
    <p class="muted">A calendar of completed study sessions. Click a colored day to see the experiment.</p>
    <div class="lab-activity-summary" id="lab-activity-summary" aria-live="polite"></div>
    <div class="heatmap" id="lab-heatmap" aria-label="52-week study activity calendar" tabindex="0"></div>
    <div class="heatmap-legend">
      <span class="hm-cell" aria-hidden="true"></span> No session
      <span class="hm-cell hm-design" aria-hidden="true"></span> Design
      <span class="hm-cell hm-implementation" aria-hidden="true"></span> Implementation
      <span class="hm-cell hm-review" aria-hidden="true"></span> Review
      <span class="hm-cell hm-mixed" aria-hidden="true"></span> Multiple
    </div>
    <div class="lab-day-detail" id="lab-day-detail" aria-live="polite"></div>
    <noscript>Enable JavaScript to view the activity calendar.</noscript>
  </section>

  {% capture sessions %}{% assign first_session = true %}[
  {% for p in site.posts %}{% for session in p.lab_sessions %}
    {% unless first_session %},{% endunless %}
    {"date":{{ session.date | jsonify }},"kind":{{ session.kind | jsonify }},"title":{{ p.title | jsonify }},"url":{{ p.url | relative_url | jsonify }}}
    {% assign first_session = false %}
  {% endfor %}{% endfor %}
  ]{% endcapture %}
  <script id="lab-sessions" type="application/json">{{ sessions | strip_newlines }}</script>
  <script src="{{ '/assets/js/lab-activity.js' | relative_url }}?v=20261224" defer></script>

  {% assign stages = "hypothesis,experiment,validated" | split: "," %}
  {% for stage in stages %}
    {% case stage %}
      {% when 'hypothesis' %}<h2>◇ Hypothesis</h2><p class="muted">A problem, an initial approach, and what I intend to test.</p>
      {% when 'experiment' %}<h2>🧪 Experiment</h2><p class="muted">Implementation, observations, mistakes, or tests in progress.</p>
      {% when 'validated' %}<h2>✓ Validated</h2><p class="muted">Tested results, conclusions, and limitations. A disproved hypothesis is still useful evidence.</p>
    {% endcase %}
    {% assign n = 0 %}
    <ul class="note-list">
      {% for p in site.posts %}
        {% capture current %}{% include lab-stage.html post=p raw=true %}{% endcapture %}
        {% if current == stage %}
          {% assign n = n | plus: 1 %}
          <li><a href="{{ p.url | relative_url }}">{{ p.title | escape }}</a><time datetime="{{ p.date | date_to_xmlschema }}">{{ p.date | date: "%b %-d, %Y" }}</time></li>
        {% endif %}
      {% endfor %}
    </ul>
    {% if n == 0 %}<p class="muted">Nothing here yet.</p>{% endif %}
  {% endfor %}
</div>
