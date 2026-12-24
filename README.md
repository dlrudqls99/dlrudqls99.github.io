# Kyungbin's Lab

Personal engineering lab at [dlrudqls99.github.io](https://dlrudqls99.github.io). Jekyll on GitHub Pages, no theme gem.

## Publishing

- Publish only hands-on experiments, genuine project lessons, or implemented personal work in English.
- For each FDE week, use one post in category `fde` with dated Tuesday (problem + first approach), Thursday (implementation + tests), and Sunday (interview review + limitations) sections.
- Set `lab_stage: hypothesis` for an initial problem/approach, `lab_stage: experiment` once work is in progress, or `lab_stage: validated` after documenting tested results, conclusions, and limitations. Age and views never change the stage. Validation is scoped to the observed experiment, not a production guarantee.
- Report real results and link real commits only. Keep untested hypotheses separate from completed work; never publish employer or customer confidential material.
- Older conceptual notes are retained in `_posts/` with `published: false` as a backlog for future experiments. Do not republish until actual hands-on work supports the note. Their source is still in this repository and Git history; this does not make it private.

## Layout

- `_posts/` — published experiments and archived reference notes; first category = sidebar folder.
- `_layouts/default.html` — three-pane shell and Ctrl K search.
- `_includes/lab-stage.html` — evidence-based experiment status.
- `assets/js/kb.js` — theme picker, mobile navigation, outline, copy buttons, and search.
- `search.json` — published experiments only.
- `_sass/custom/custom.scss` — San Marcos Sunset Night (default), Day, Golden Gate Dusk, and Palo Alto Blush palettes.

## Run locally

```bash
bundle install
bundle exec jekyll serve --livereload
```
