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
