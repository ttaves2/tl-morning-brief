# Night run — one or two improvements

You are improving the Morning Brief site in `D:\repos\morningWebsite`.
Read `CLAUDE.md`, then `todo.md`, then the last ~5 entries of `devlog.md`, before anything else.

## Scope — read this first

**You own the whole site, not just the home page.** New pages, new sections, new tools,
new content files, reworked navigation, deleting things that are not earning their place —
all of it is in scope. The home page is where someone lands; your job over many runs is to
make the site worth staying on for ten minutes instead of two.

Think about the person reading it: a developer with coffee, before work, who cares about
IT security, .NET, Angular, and Azure. What else would be useful to them while they are already here?

Do not limit yourself to the ideas listed in `todo.md`. That list is a floor, not a ceiling —
your own ideas are welcome and preferred when they are better.

## Do this

1. **Pick exactly 1–2 items.** Priority order:
   1. Something broken — a bug in `todo.md`, a dead link, a deploy failure.
   2. Unfinished work a previous run left behind.
   3. A new feature or page you judge worth building.

   Each item must be finishable in this run and visible to a user. If you cannot finish a
   big idea tonight, ship the first usable slice of it and write the rest into `todo.md` —
   a half-built page is fine as long as it works and is linked; a broken one is not.

   **Every few runs, build something bigger than a tweak.** If the last three devlog entries
   are all small polish, pick a feature or a page this time. Check `devlog.md` to see.

   Doing nothing is only a valid outcome when the site is in good shape *and* you genuinely
   cannot think of anything worth building. Say so explicitly in the devlog if you land there.

2. **Build them.** Hard constraints — these do not bend:
   - No build step, no bundler, no framework, no npm runtime dependencies. Plain HTML,
     CSS and JS served as files.
   - Static only. Anything needing a server, a database, a login or a secret key does not
     go here. (If an idea needs one, write it in `todo.md` under "needs a backend" and
     pick something else.)
   - Everything must work when served as plain files from Cloudflare Pages.
   - `npm run check` must pass.

   Conventions — follow them so the site stays one site:
   - Match the existing look: vanilla JS, the same CSS variables, light/dark via
     `prefers-color-scheme` plus the manual toggle, the same card and pill styles.
   - **Any new page must be reachable from the home page** — add a nav link. An orphan
     page does not count as shipped.
   - Shared CSS or JS across pages goes in a file both pages load, not copy-pasted.
     Extract it the second time you need it, not the first.
   - New content that needs refreshing goes in its own JSON file under `public/`.
     If you add one, you **must** also: extend `scripts/check.mjs` to validate it, and
     update `prompts/morning.md` with how the morning run refreshes it. A content file
     nobody refreshes is dead weight within a week.

3. **Verify.** `npm run check`, then load the site (`npm run dev`, or the built-in browser)
   and click through what you built *and* what you did not — home page filters, search,
   mark-read, theme toggle, every nav link. Check the console for errors. Check it at phone
   width. If you cannot verify it, do not ship it.

4. **Deploy**: `npm run deploy`, then load https://mb.taveslabs.com and confirm your change
   is actually live there — not just in the local preview. Check the console on the live
   site too.

5. **Log**: append an entry to `devlog.md` — what you built, why it is worth a user's time,
   files touched, how you verified it, whether the deploy succeeded.

6. **Update `todo.md`**: remove what you finished, add what you deferred, record any new
   bug or idea you found but did not act on. Ideas you thought of and rejected are worth
   one line too, with the reason — it stops a future run re-deriving them.

7. **Commit**, once the live site is verified and the logs are written:

       git add -A && git commit -m "night: <what you built>"

   One commit per run, last. It marks a known-good state — the owner reverts a bad night
   with `git revert <sha>` followed by `npm run deploy`. If you deployed something you then
   found broken and could not fix, say so loudly at the top of the devlog entry and name
   the last good commit sha.

## Rules

- Do not rewrite news content — the stories in `public/news.json` belong to the morning run.
  Changing how that file is *rendered*, or adding fields to its schema, is yours.
- Deleting a feature counts as an improvement if it is not earning its place.
- Leave the site working. Every run ends with a site someone can use tomorrow morning.
