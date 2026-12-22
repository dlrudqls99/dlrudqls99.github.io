# Kyungbin's Notes

Personal knowledge base at [dlrudqls99.github.io](https://dlrudqls99.github.io). Jekyll on GitHub Pages, no theme gem.

## Layout

- `_posts/` — notes. First category = folder in the left tree. Tags group notes in the tag archive.
- Write all published notes, titles, examples, and headings in English. Use `fde` for FDE practice, with one post per week and dated Tuesday, Thursday, and Sunday sections. Record completed work and real commit links only; keep planned exercises distinct.
- `_layouts/default.html` — three-pane shell (tree / note / outline) + Ctrl K search palette.
- `_includes/sidebar.html` — note tree, built from `site.posts` grouped by first category.
- `assets/js/kb.js` — theme picker, mobile nav, outline, copy buttons, search.
- `search.json` — search index, fetched on first search.
- `_sass/custom/custom.scss` — San Marcos Sunset Night (default), Day, Golden Gate Dusk, and Palo Alto Blush palettes.

## Run locally

```bash
bundle install
bundle exec jekyll serve --livereload
```
