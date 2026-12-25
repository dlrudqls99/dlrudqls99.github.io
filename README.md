# Kyungbin's Lab

Personal engineering lab at [dlrudqls99.github.io](https://dlrudqls99.github.io). Jekyll on GitHub Pages, no theme gem.

## Publishing

- Publish only hands-on experiments, genuine project lessons, or implemented personal work in English.
- For each FDE week, use one post in category `fde`: problem and goal, initial approach, design, implementation (actual code), tests and results, learning, and limitations/next steps. Keep the prose concise, show only meaningful mistakes, and link the runnable source when available. Distinguish pending review from completed work; actual session dates belong in `lab_sessions`.
- Set `lab_stage: hypothesis` for an initial problem/approach, `lab_stage: experiment` once work is in progress, or `lab_stage: validated` after documenting tested results, conclusions, and limitations. Age and views never change the stage. Validation is scoped to the observed experiment, not a production guarantee.
- Use 3–5 useful topical tags. The sidebar groups published experiments by year and month; category and stable permalink stay unchanged.
- Add a `lab_sessions` entry only when a session actually happened, e.g. `{ date: '2026-12-24', kind: implementation }`. Supported kinds: `design`, `implementation`, `review`. Planned sessions and automated commits never count toward activity.
- Report real results and link real commits only. Keep untested hypotheses separate from completed work; never publish employer or customer confidential material.
- Older conceptual notes are retained in `_posts/` with `published: false` as a backlog for future experiments. Do not republish until actual hands-on work supports the note. Their source is still in this repository and Git history; this does not make it private.

## Layout

- `_posts/` — published experiments and archived reference notes; sidebar organized by year and month.
- `fde-study/` — runnable examples corresponding to published FDE experiments.
- `_layouts/default.html` — three-pane shell and Ctrl K search.
- `_includes/lab-stage.html` — evidence-based experiment status.
- `assets/js/lab-activity.js` — calendar of actual completed sessions.
- `assets/js/kb.js` — theme picker, mobile navigation, outline, copy buttons, and search.
- `search.json` — published experiments only.
- `_sass/custom/custom.scss` — San Marcos Sunset Night (default), Day, Golden Gate Dusk, and Palo Alto Blush palettes.

## Run locally

```bash
bundle install
bundle exec jekyll serve --livereload
```
