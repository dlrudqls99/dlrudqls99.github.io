---
published: false
layout: post
title: "Building a GitHub Blog from Scratch: A Step-by-Step Guide"
date: 2025-11-23
tags: [github-pages, jekyll, blogging]
categories: [meta]
description: "How I built this Jekyll blog on GitHub Pages from scratch: setup, structure, and the choices behind a personal knowledge base."
redirect_from:
  - "/tutorial/building-my-blog/"
---

I wanted one place to keep my study notes. Writing a Markdown file and pushing it was all the publishing I wanted.

Jekyll is the tool that turns my Markdown into HTML before anyone visits. GitHub Pages serves those finished files. A successful upload just means GitHub received the source; I still check what a reader can open.

That is why I picked Jekyll and GitHub Pages. But a post on this site is really several things: a page, a search result, an entry in a feed, and sometimes a redirect from an old bookmark. I want to know if they disagree before I send someone the link.

## 1. Decide which URL you own

For a personal site at `https://username.github.io/`, create a repository named `username.github.io` and clone it. A [project site](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages) is different. A repo named `notes` normally lives under `/notes/`. A link to `/about/` goes to the wrong place there even though it works on my site.

```bash
git clone https://github.com/username/username.github.io.git
cd username.github.io
```

I use Ruby with Bundler. For a new repo, the minimum I would put in `Gemfile` is:

```ruby
source "https://rubygems.org"
gem "github-pages", group: :jekyll_plugins
```

Run `bundle install` and commit the lockfile. If native gems fail on a Mac, check `ruby -v`, `uname -m` and `bundle platform` before mixing Intel and Arm binaries. For an existing checkout, start with its Gemfile, not a new one.

## 2. Turn a filename into a stable link

Here is a small `_config.yml` for a user site. Set `baseurl: "/notes"` instead if that's where Pages mounts the project.

```yaml
title: "My Notes"
url: "https://username.github.io"
baseurl: ""
permalink: /:categories/:title/
include: [_pages]
plugins:
  - jekyll-feed
  - jekyll-sitemap
  - jekyll-redirect-from
```

I started with a theme. Today this site uses its own layouts. To get one post working from scratch, put this in `_layouts/default.html`:

{% raw %}
```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{{ page.title | escape }}</title>
  <link rel="canonical" href="{{ page.url | absolute_url }}">
</head>
<body>
  <main><h1>{{ page.title | escape }}</h1>{{ content }}</main>
</body>
</html>
```
{% endraw %}

Now create `_posts/2025-11-23-hello-world.md`:

{% raw %}
```markdown
---
layout: default
title: "Hello World"
categories: [meta]
---

My first note. [About me]({{ '/about/' | relative_url }})
```
{% endraw %}

Add `_pages/about.md` with `layout: default`, `title: About` and `permalink: /about/` between the front matter delimiters. Add `index.md` with the same layout, a title and a link to the note. For links between posts I like [Jekyll's post URL tag](https://jekyllrb.com/docs/liquid/tags/#linking-to-posts): it resolves the current URL from the filename and catches a missing post at build time.

Run `bundle exec jekyll serve` and open the address it prints. Try both the home link and a direct visit to `/meta/hello-world/`. The second request has no memory of how I got there.

## 3. Test a migration, not just a new post

This article used to live at `/tutorial/building-my-blog/`. Its category is now `meta`. Changing that single field changes the URL, even if the title and body stay put. I kept the old path in `redirect_from`.

I could avoid category changes breaking links by putting only a stable slug in the URL. For a new site I would consider it. Here, changing every existing link to fix one moved article would create more work than the redirect.

Here is the release check I would run **in this blog's checkout**, not the starter above. It uses the standard library and reads the generated files, so it can catch a post that renders correctly but is missing from search.

```bash
JEKYLL_ENV=production bundle exec jekyll build
```

```python
import json
from pathlib import Path
from html.parser import HTMLParser

class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.canonical = []
        self.hrefs = []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "link" and a.get("rel") == "canonical":
            self.canonical.append(a.get("href"))
        if tag == "a":
            self.hrefs.append(a.get("href"))

root = Path("_site")
path = "/meta/building-my-blog/"
old = "/tutorial/building-my-blog/"
url = "https://dlrudqls99.github.io" + path
page = Links()
page.feed((root / path.strip("/") / "index.html").read_text())
assert page.canonical == [url]
assert "/about/" in page.hrefs
assert (root / "assets/images/profile-notion.png").is_file()
assert url in (root / old.strip("/") / "index.html").read_text()
rows = json.loads((root / "search.json").read_text())
assert sum(row["url"] == path for row in rows) == 1
assert not any(row["url"] == old for row in rows)
```

**Break it on purpose.** In a scratch branch, remove the redirect and build into an empty directory. The current page should still open, but the old-path check should fail. Put the redirect back. Then temporarily change the category. Which assertion fails first? If an old copy still passes, check whether you're testing yesterday's output.

## 4. Publish and check from the outside

In Settings → Pages, select the publishing source that matches the repository: a branch and folder, or a GitHub Actions workflow. Commit the intended files and push to that source through the normal review process. A push to a feature branch alone doesn't publish the site.

Check the Pages deployment for the intended commit. Open the old link in a fresh tab, follow it to the new page and search for the title. A static redirect may serve an HTML page with a refresh, so checking for an HTTP 301 alone would give the wrong verdict.

One boundary matters more than the layout: `search.json` contains post bodies. Removing a note from the sidebar doesn't hide it. For a public notebook, examples have to be safe to publish **before they enter the repository**. A static search index is a good deal for my own public writing; it is the wrong place for material with per-reader permissions.
