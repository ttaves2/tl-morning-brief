# Devlog

Append-only. Newest entry first. Every run adds one entry.

---

## 2026-10-24 — setup

Initial build.

- `public/index.html` — the whole site: category filters (All / Security / .NET /
  Angular), text filter with `/` shortcut, mark-read persisted in `localStorage`,
  hide-read toggle, light/dark via `prefers-color-scheme` + manual toggle,
  responsive card grid.
- `public/news.json` — 15 seed stories (6 security, 5 .NET, 4 Angular), gathered
  from live web search on 2026-10-24.
- `public/_headers` — `news.json` served `no-cache` so a morning refresh is visible
  immediately; the page itself cached 5 minutes.
- `scripts/check.mjs` — validates news.json: required fields, known category, https
  URL, `YYYY-MM-DD` date, no duplicate URLs, every category populated. Gates deploy.
- `package.json` — `check` / `dev` / `deploy`.
- `prompts/morning.md`, `prompts/night.md`, `CLAUDE.md`, `todo.md`, `README.md`.

Skipped deliberately: archive page, RSS ingestion, search backend, analytics,
service worker. Added only when a real need shows up.

Verified: `npm run check` passes. Not yet deployed — Cloudflare project not created.

---

## 2026-10-24 — widen the night run's remit

Follow-up to setup. No code changed; the automation's instructions did.

The night prompt was written as "polish the home page" and would have kept the site at
one page forever. Fixed:

- `prompts/night.md` — new **Scope** section: the night run owns the whole site, new
  pages and features included, and is told its own ideas are preferred over the backlog.
  Added "every few runs, build something bigger than a tweak" with `devlog.md` as the
  check. Doing nothing is now an explicitly justified outcome, not an easy exit.
  Kept the hard constraints (static, no build, no deps) and added conventions: new pages
  must be in the nav, shared code gets extracted on second use, a new content file ships
  with validation and morning-refresh instructions in the same run.
- `prompts/morning.md` — content is now a **table of content files** rather than one
  hardcoded filename, so pages added later get refreshed instead of going stale.
- `CLAUDE.md` — states the site is expected to grow; division of labour restated as
  content (morning) vs code and structure (night), not news.json vs everything else.
- `todo.md` — idea backlog split into home-page polish, six candidate pages with the
  reason each is worth a reader's time, and a "needs a backend, do not build" list.
  Recorded the `innerHTML`/`esc()` XSS surface as a known issue for future runs.

Verified: `npm run check` passes. Site untouched, still deployable.

---

## 2026-10-24 — first deploy (by hand)

Owner ran the wrangler setup and deployed. Verified live: 15 cards render at
https://mb.taveslabs.com, no console errors, `news.json` served `no-cache` which
confirms Cloudflare Pages is honouring `public/_headers`.

Two things the setup notes got wrong, now corrected everywhere:

- The Pages subdomain is `morning-brief-25w.pages.dev`, not `morning-brief.pages.dev` —
  the plain name was already taken by an unrelated site. Primary URL is the custom
  domain `mb.taveslabs.com`.
- Direct upload, no git integration. Committing or pushing deploys nothing; only
  `npm run deploy` does.

Also added a post-deploy verification step to both prompts: load the live URL and
confirm the change is actually there. A clean `wrangler` exit is not proof the site
updated, and an unattended run has nobody watching.

`todo.md` — Cloudflare blocker removed. Git init is still outstanding.

---

## 2026-10-24 — git, and making the runs use it

Owner ran `git init` and committed: 13 files on `main`, clean tree, `0aa68e6`.

A repo nobody commits to is not a safety net, so both prompts now end in one commit per
run, taken *after* the live site is verified — so every commit marks a state that was
actually working in production. Revert path is `git revert <sha> && npm run deploy`;
git is local-only here, so the deploy is what makes a revert real.

Night prompt also now starts with `git status`. A dirty tree means a previous run died
part-way through, and the run is told to finish or discard that work before starting
anything new, rather than building on top of a half-finished change.

Side effect worth having: the morning commit history is a free archive of what was on the
front page on any given day, which makes the "archive page" idea in `todo.md` cheaper than
it looked — the data is already there.

`todo.md` — blocking section is now empty. Both runs are clear to go.
