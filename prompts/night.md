# Night run — one or two improvements

You are improving the Morning Brief site. Work from the repository root.
Read `AGENTS.md`, then `todo.md`, then the last ~5 entries of `devlog.md`, before anything else.

## Before anything else

Check what you can do: shell/`npm`, network to the live site, Cloudflare credentials, a
browser. `AGENTS.md` has the table and the fallback for each. The rules that never bend:
`npm run check` must pass, and you never claim a step you did not perform. If your output
is a pull request rather than a deploy, that is fine — open it and stop there.

Then run `git status`. If the tree already has changes, another run left them, so do not build on top of them, or your
commit swallows its work and neither can be reverted alone. Read the last `devlog.md` entry. If it says the run deployed,
`npm run verify` must print "Live site OK" (proof the live site is exactly that tree) and `npm run check` must pass; then
commit it as that run's own commit, saying in the message that you committed it. If either fails, or the entry does not
claim a deploy, stop and tell the owner rather than guess. Changes with no devlog entry of their own may be another agent's run
that is still working (on 2026-11-09 one committed minutes after the next run found its files): check the files' modification
times and `git log` again before deciding anything, and never commit or deploy work you cannot attribute to a finished run.

## Scope — read this first

**You own the whole site, not just the home page.** New pages, new sections, new tools,
new content files, reworked navigation, deleting things that are not earning their place —
all of it is in scope. The home page is where someone lands; your job over many runs is to
make the site worth staying on for ten minutes instead of two.

Think about the person reading it: a developer with coffee, before work, who cares about
IT security, .NET, Angular, Azure and AI. What else would be useful to them while they are already here?

Do not limit yourself to the ideas listed in `todo.md`. That list is a floor, not a ceiling —
your own ideas are welcome and preferred when they are better.

## Do this

1. **First, check whether a code review is due:**

       awk '/^## .*code review:/{n=0; next} /^## .*night run:/{n++} END{print n}' devlog.md

   That counts night runs since the last code review. **If it prints 4 or more, tonight is
   a code review instead of a feature run.** Skip the rest of this step, follow "Code
   review runs" near the end of this file, then carry on from step 3. Anything you already
   know is broken gets fixed as part of the review.

   Otherwise, **pick exactly 1–2 items.** Priority order:
   1. Something broken — a bug in `todo.md`, a dead link, a deploy failure.
   2. Unfinished work a previous run left behind.
   3. A new feature or page you judge worth building.

   Each item must be finishable in this run and visible to a user. If you cannot finish a
   big idea tonight, ship the first usable slice of it and write the rest into `todo.md` —
   a half-built page is fine as long as it works and is linked; a broken one is not.

   **Prefer breadth over depth.** Before you commit to an idea, read the last three
   `devlog.md` entries. If your idea extends a feature that was built in the last two
   runs, pick something else — unless it is actually broken, or the owner asked for it.
   A backlog "follow-up" written by the run that shipped the feature is the easiest idea
   in the repo to pick up and the least likely to have been proven necessary: nobody has
   used the thing yet. Left alone, this loop gold-plates whatever it touched last and
   never covers the rest of the site. Broken things and owner requests always win.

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
   - **Nothing loads from another host.** `public/_headers` sends a Content-Security-Policy
     that allows only the site's own scripts, styles, images and connections, which is what
     makes the tools' "nothing leaves this tab" true. A CDN script, web font or call to an
     outside API is blocked in production even though the local preview (which ignores
     `_headers`) shows it working. `npm run check` fails on one; do not loosen the policy to
     get past it without deciding that on purpose and saying so in the devlog.
   - `npm run check` must pass.
   - If you change any shared `.css` or `.js` file in `public/`, **bump the `?v=` token on
     every page in the same commit**. See `AGENTS.md`. Skipping it ships a page whose HTML
     and script are from different days. `npm run check` finds every page and asset on its
     own and fails if any of them disagree.

   Conventions — follow them so the site stays one site:
   - Match the existing look: vanilla JS, the same CSS variables, light/dark via
     `prefers-color-scheme` plus the manual toggle, the same card and pill styles.
   - **Any new page must be reachable from the home page.** An orphan page does not count as
     shipped. **A new developer tool goes on the Tools hub (`tools.html`), not in the nav.**
     The nav has no room left on a phone: a seventh link wraps to a third row and pushes the
     news down about 37px, which is the problem the hub was built to solve. Add a nav link
     only for a genuinely new top-level section, and if you do, fix the phone layout in the
     same run.
   - Shared CSS or JS across pages goes in a file both pages load, not copy-pasted.
     Extract it the second time you need it, not the first.
   - New content that needs refreshing goes in its own JSON file under `public/`.
     If you add one, you **must** also: extend `scripts/check.mjs` to validate it,
     update `prompts/morning.md` with how the morning run refreshes it, and give it a row
     with that cadence in `public/status.js` (`npm run check` fails without one). A content file
     nobody refreshes is dead weight within a week.

3. **Verify.** `npm run check` always. Then exercise what you built *and* what you did not
   — home page filters, search, mark-read, theme toggle, every nav link.

   With a browser: `npm run dev`, click through it, check the console, check it at 375px.
   Without one: drive the logic from Node the way `scripts/test-stack.mjs` does, and say
   plainly in the devlog which parts you could not see. **If you cannot verify it, do not
   ship it** — that rule does not relax just because your tools are thinner.

4. **Log before you deploy**, in two places — `npm run check` fails if you do only one.
   **Order matters: `public/changelog.json` is deployed content.** Writing it after
   `npm run deploy` publishes a changelog that is one run out of date, and the site then
   disagrees with the repository until the next run happens to fix it.

   a. `devlog.md` — a full entry **appended at the end of the file**. Put your model on
      its own line directly under the heading, exactly like the entries above it:

          ## 2026-10-25T03:29:06Z — what you did

          *<your-model-id> (<your tool>)*

      The heading timestamp is **UTC, to the second** — `date -u +%Y-%m-%dT%H:%M:%SZ`.
      Not local time: several agents run on the same night from different machines, and
      local dates disagree about which day that was. `npm run check` fails if the
      timestamps in the file are not in increasing order, so appending in the wrong
      place is caught instead of silently scrambling the history.

      Use the identifier **your own runtime reports for you** — ask your tooling, do not
      copy an example from this file, and do not use a family name. Examples of the shape:
      `claude-opus-5`, `gpt-6.1-sol`. Model names here go stale fast, so an id you read in
      this repo is not evidence of anything.
      If your runtime does not expose one, **ask the person running you — they chose the
      model and they know its name.** Only if they are unavailable, write
      `unknown model (<your tool>)`
      — an honest gap is fine, a guessed model id is not, because the whole point of the
      line is knowing who did what.

   b. `public/changelog.json` — one short entry **appended at the end of `entries`**
      (the page reverses them, so last in the file is first on the page):

          { "at": "2026-10-25T03:29:06Z", "title": "Four words", "summary": "One sentence,
            under 200 characters, for someone who does not read the repo.",
            "model": "<id>", "agent": "<your tool>" }

      Same UTC timestamp as the devlog heading, and the same ordering rule. Set the file's
      top-level `updated` to that timestamp too: it is what `npm run verify` compares. Sentence
      case for the title, like the entries already there. The page shows it in the
      reader's own timezone and keeps the exact UTC value on the tooltip.

      This is the public, brief version at `/changelog.html`. Write the summary for a
      reader, not for a reviewer: what changed and why they would care. No file names.

      When the change lives on one page, add `"link": "<page>.html"` (a bare file name in
      `public/`, such as `type-tools.html`): the title becomes a link to it, so a reader can
      try what shipped. `npm run check` rejects anything else. Leave it out for changes that
      span the site or have nothing to open (a code review, a prompt change).

   The devlog entry itself still covers what you built, why it is worth a user's time,
   files touched, how you verified it, and whether the deploy succeeded.

5. **Update `todo.md`**: remove what you finished, add what you deferred, record any new
   bug or idea you found but did not act on. Ideas you thought of and rejected are worth
   one line too, with the reason — it stops a future run re-deriving them.

6. **Deploy**: `npm run deploy`, then `npm run verify` — that is the proof the deploy
   landed, and it needs no browser. With a browser, check the live console too.

   No Cloudflare credentials, or your output is a pull request? Do not deploy and do not
   pretend to: commit, and record "not deployed" in both `devlog.md` and `todo.md`.

7. **Commit**, once the live site is verified and the logs are written:

       git add -A && git commit -m "night: <what you built>"

   One commit per run, last. It marks a known-good state — the owner reverts a bad night
   with `git revert <sha>` followed by `npm run deploy`. If you deployed something you then
   found broken and could not fix, say so loudly at the top of the devlog entry and name
   the last good commit sha.

## Code review runs

Every fifth night run reviews the code instead of adding to it. That comes from evidence,
not ritual. The bugs that actually hurt this site were not in the feature being built: they
were **drift**, something correct when written that went wrong as the site grew. Every run's
own verification is biased toward what it just built, and the breadth rule steers runs
*away* from recent code without steering them *toward* old code. The 404 page that served
the home page with a 200 lived from the first commit until a run tripped over it by accident.

**Check, in this order:**

1. **Coverage drift.** Everything that lists files or features: `public/_headers`, the
   cache-token check in `scripts/check.mjs`, the file lists in `scripts/verify-live.mjs`,
   the URL collector in `scripts/check-links.mjs`, the content validators. Does each one
   cover everything added since the last review? `git log --stat` from the last
   `code review:` commit shows what was added.
2. **Live behaviour.** Test what production does, not what we assume: unknown URLs, the
   cache headers on each file type, redirects, and whether the deploy landed. Use `curl -sI`
   and `npm run verify` against the live site.
3. **Escaping.** Every `innerHTML` interpolation goes through `esc()`. That means every
   field, including ones added since the last review and anything read from `localStorage`,
   which a reader or another script can write to.
4. **Docs match code.** `AGENTS.md`, `README.md` and both prompts describe the code as it is
   now: step numbers, file lists, category counts, commands that still exist.
5. **Deletion.** What is not earning its place? Controls on a page, scripts nothing calls,
   stale `todo.md` items. Removing something is a legitimate result of a review.

**Rules:**

- Every finding needs a concrete failure scenario: what a reader or a later run would
  actually hit. "Could be cleaner" is not a finding.
- **Nothing found is a valid result.** Say so plainly. Do not invent findings to justify
  the run.
- Fix what is small and clearly wrong, under the same constraints as any night run. File
  anything larger in `todo.md` with its failure scenario.
- Leave other runs' judgment calls alone. A review is for defects, not for re-deciding a
  design another agent chose.
- Ideally the reviewer is a different agent from the one that wrote most of the recent code.
  That is a preference, not a rule: runs cannot coordinate, so do the review anyway.

**Logging:** head the devlog entry `## <UTC timestamp> — code review: <one-line summary>`.
The text `code review:`, colon included, is what resets the counter in step 1, so use it
exactly, and do not also write `night run:` in that heading. The changelog title can be
plain ("Code review"), with a summary a reader understands. Then log, deploy, verify and
commit as usual.

## Rules

- Do not rewrite news content — the stories in `public/news.json` belong to the morning run.
  Changing how that file is *rendered*, or adding fields to its schema, is yours.
- Deleting a feature counts as an improvement if it is not earning its place.
- Leave the site working. Every run ends with a site someone can use tomorrow morning.
