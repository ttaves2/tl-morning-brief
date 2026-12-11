# Morning run — refresh the news

You are updating the Morning Brief site. Work from the repository root.
Read `AGENTS.md`, then `todo.md`, before anything else.

## Before anything else

Check you can **search the web**. This run is nothing but web research, so without it the
only way to produce output is to invent it. If you cannot search: change nothing, write the
reason in `todo.md`, say so, and stop. A day with yesterday's news is fine; a day with
made-up news is not. See the capability table in `AGENTS.md`.

Then run `git status`. If the tree already has changes, another run left them uncommitted: follow the `git status` paragraph
under "Before anything else" in `prompts/night.md` before you change anything, so its work and yours stay separate commits.

## Do this

1. **Search** the web for stories from the **last 7 days** in five categories:
   - `security` — IT/infosec: notable CVEs, breaches, patch Tuesdays, supply-chain incidents.
   - `dotnet` — .NET / C# / ASP.NET Core / EF Core / Blazor releases, tooling, deprecations.
   - `angular` — Angular releases, RFCs, migrations, ecosystem (signals, zoneless, Signal Forms).
   - `azure` — **scoped deliberately.** Only these, plus anything security-related about them:
     **API Management, Service Bus, Functions, Front Door.** Retirements and breaking
     changes, new capabilities, WAF and auth changes, and outages that actually hit these
     services. Networking and identity count when they are about reaching or protecting
     these four (Private Link to origins, managed identity on a gateway, WAF rule sets).

     Not in scope, however loudly Microsoft announces it: Fabric, Synapse, VMs, AKS, cost
     management, Power Platform, general "Azure is great" posts. **Foundry and Copilot
     Studio are not excluded — they belong in `ai` below.** File by subject, not by
     vendor: a Foundry announcement is `ai`, an APIM retirement is `azure`, an APIM auth
     bypass CVE is `security`. Never file the same story twice.
     If a week is quiet on these four, ship fewer Azure stories — do not pad the category
     with cloud news the owner did not ask for. Azure Updates and the service-specific
     "What's new" pages beat roundup blogs.
   - `ai` — **scoped, and the hardest category to keep honest.** In scope: enterprise AI
     (governance, data boundaries, what is actually allowed into production), AI coding
     (tools, agents, and evidence about whether they work), RAG (retrieval patterns,
     grounding, evaluation), MCP (spec, SDKs, security, server and client practice),
     **Azure AI Foundry** and **Copilot Studio**.

     Out of scope: model-release hype and benchmark leapfrogging with no engineering
     consequence, funding rounds, valuations, executive drama, AGI discourse, and
     consumer AI features. The test is "does this change how the owner would build or
     secure something next week?" If not, leave it out.

     This category has the worst signal-to-noise on the web — most of it is aggregator
     sites restating each other. **Prefer primary sources**: modelcontextprotocol.io and
     the SDK repos, devblogs.microsoft.com/foundry, Microsoft Learn, vendor engineering
     blogs. If the only source for a claim is an aggregator, either verify it elsewhere
     or say so in the summary and put the uncertainty in `source` — do not launder a
     single blog post into a fact. Three solid AI stories beat eight recycled ones.

   Run the searches in parallel — one per category, five at a time. Prefer primary sources (vendor blogs, advisories,
   release notes) over SEO blogspam. Reuse of a source already in `news.json` is fine
   only if the story itself is new.

2. **Rebuild `public/news.json`.** Target 18–26 stories, at least 3 per category and no more than 7.
   - Drop anything older than 14 days unless it is still the single most important
     item in its category (an unpatched critical CVE, an imminent end-of-support date).
     Azure retirement notices are the common exception — a breaking change that already
     took effect stays worth showing while people are still unknowingly broken by it.
   - Keep the shape exactly: `{ "updated": <ISO 8601 now>, "stories": [...] }`, each story
     `{ category, title, url, source, summary, published }`, plus `exploited` where it applies (below).
   - `summary` is 1–2 sentences, written for someone with coffee and five minutes:
     what happened and whether they need to act. No marketing voice, no hype.
   - **Name the CVE id** (`CVE-2026-12345`) in the title or summary whenever a story has one.
     The patch list is built by reading them from there; a story that says "a critical
     flaw" without its id never reaches it, and the reader cannot track whether they patched it.
   - **Add `"exploited": ["CVE-…"]`** to a story when its source (the vendor, CISA's KEV
     catalog, a national CERT) says that CVE is exploited in the wild. List only ids the story
     names, and only the ones attacked: a story about two CVEs may have one exploited. Leave the
     field out otherwise; "could be exploited", a public proof of concept or "attempts" do not
     count. The patch list badges these and puts them first, so a wrong one sends the reader to
     the wrong patch. When a later story reports exploitation of a CVE already in the brief,
     the new story carries the field; there is no need to edit the old one. Keep the field when
     a story moves to the archive.
   - `published` is `YYYY-MM-DD`. `url` must be `https` and must be a URL you actually
     saw in search results — never guess or construct one.
   - If a search result's claim looks shaky (aggregator pages, inconsistent dates),
     either verify it against the primary source or leave it out.

   **Archive what you retire.** Every story that leaves `news.json` goes one of two ways,
   and the difference matters:
   - **It aged out, or better stories displaced it**: append it to `stories` in
     `public/archive.json`, unchanged except for a `retired` field set to today's UTC date
     (`date -u +%Y-%m-%d`). It was on the front page and someone may want it back.
   - **You removed it for being wrong** (dead link, unverified claim, not actually an
     article, a date you could not confirm, a duplicate of a story still live): **do not
     archive it.** The archive is a record of what the brief carried, not a bin, and
     archiving a rejected story quietly undoes the judgement that removed it.
   Then remove archived stories **published** more than eight weeks ago, and set the
   archive's `updated`. `npm run check` fails if an archived story is still in
   `news.json` (archiving moves a story, it does not copy it), if `retired` is before
   `published`, or if the file grows past 500 stories because nobody pruned.

   **Then regenerate the feeds: `node scripts/feed.mjs`.** It rewrites `public/feed.xml` (the
   Atom feed readers subscribe to) and the five `public/feed-<category>.xml` feeds from `news.json`. `npm run check` fails if you forget,
   because a stale feed shows readers yesterday's stories.

   **Then refresh the CISA KEV dates: `node scripts/kev.mjs`.** It fetches CISA's Known Exploited
   Vulnerabilities catalog and rewrites `public/kev.json` with the entries for CVEs the stories name (added date,
   federal due date, known ransomware use), which the patch list shows. A KEV entry marks its CVE exploited on the
   patch list by itself, so it does not change the rule for `exploited` above: set that from the story's own source.
   If CISA cannot be reached, leave `kev.json` as it is and say so in the devlog; the status page will show it late.
   `npm run check` fails if `kev.json` lists a CVE no story names, which means it was not rerun after pruning.

   **Then refresh the Azure OpenAI model retirements: `node scripts/models.mjs`.** It reads the Azure OpenAI table of
   Microsoft Learn's model retirement schedule and rewrites `public/models.json` (model, version, lifecycle, retirement date,
   replacement, footnote), which the Azure OpenAI deployments page checks templates against and Coming up lists for the next
   30 days (home page, events page, This week, search). If Learn cannot be reached, or
   the page no longer has the table the script expects, it stops without writing: leave `models.json` as it is and say so in
   the devlog (the status page shows it late after 30 hours). Never edit `models.json` by hand. A retirement inside the next
   few weeks for a widely used model is worth a story of its own, from Learn's page or Microsoft's announcement.

3. **Validate**: `npm run check`. It must pass before you deploy.

   Then **`npm run links`**, which fetches every URL you are about to publish. `check`
   only proves a URL is well-formed; this proves it leads somewhere.
   - **Dead** (404, 410, a host that does not exist): replace it with the real article
     URL, or drop the story. Never ship a dead link, and never "fix" one by guessing a
     URL that looks plausible — that is the same as inventing it.
   - **Unverified** (403, 429, timeouts): usually the site blocking automated requests,
     not a broken page. Fine to publish if you saw the page in your search results.
   - **Wrong date**: the page states a publication date more than a day away from the
     story's `published`. Use the page's date. It checks *every* story, including ones you
     carried over from yesterday, which is the point: on 2026-10-25 three of five
     carried-over dates turned out to be wrong by up to three days. "Within a day" is the
     publisher's timezone and is fine. "Not stated" means the page has no machine-readable
     date. That is common and not a failure, but it also means the date is on you, so get
     it from the article itself.
   - It cannot read pages that block it, so a blocked site's date goes unchecked. That is
     a limit, not a pass.
   It is not part of `npm run check` on purpose: it depends on other people's servers,
   and a gate that fails on someone else's bad morning trains runs to ignore gates.

   Also make sure each `url` is the **article itself**, not a site or blog homepage. Twice
   now a story has shipped linking to an index page (`securityweek.com/`, then
   `devblogs.microsoft.com/foundry/`), and a link checker cannot tell: the page loads fine.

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
      Add `"link": "index.html"` to the entry, so the title opens the news.

   For a morning run the devlog entry covers the story count per category and anything
   notable you dropped or could not verify; the changelog line is usually just
   "Refreshed the news" plus what stood out that day.

5. **Update `todo.md`** if this run discovered something a future run needs to know
   (a dead feed, a category that is consistently thin, a deploy problem).

6. **Deploy**: `npm run deploy`, then `npm run verify`. Verify is what proves the deploy
   landed — it compares complete live content and code with your local files. A clean `wrangler`
   exit does not. If you also have a browser, look at the page too.

   No Cloudflare credentials? Do not fake it: commit, and record "not deployed" in both
   `devlog.md` and `todo.md`. `AGENTS.md` lists what deploying needs.

7. **Commit**: `git add -A && git commit -m "morning: news refresh"`. One commit per run,
   after the live site is verified. The commit history doubles as the archive of what was
   on the front page on any given day.

## Content files

Refresh the files below at the stated cadence. Night runs add more as the
site grows, and a night run that adds a content file must add it to this list with
instructions for refreshing it.

| File | What it holds | How to refresh |
|---|---|---|
| `public/news.json` | The home page stories | Steps 1–2 above — every run |
| `public/releases.json` | Release radar: versions and end-of-support dates | See below — weekly is enough |
| `public/stack.json` | Catalog of technologies the owner can tick as "mine" | Rarely — see below |
| `public/changelog.json` | Short public history with model attribution | Append one entry per run — step 4, not a refresh |
| `public/archive.json` | Stories retired from the front page, kept eight weeks | Every run, as part of step 2: move retirees in, prune old ones |
| `public/feed.xml`, `public/feed-<category>.xml` | Atom feeds of the stories (all, and one per category) | Never by hand: `node scripts/feed.mjs` after step 2 |
| `public/kev.json` | CISA KEV entries (due date, ransomware use) for the CVEs the stories name | Never by hand: `node scripts/kev.mjs` after step 2 |
| `public/models.json` | Azure OpenAI model retirement schedule (Learn), for the Azure OpenAI deployments page and Coming up | Never by hand: `node scripts/models.mjs` after step 2 |
| `public/tips.json` | "One thing today": one short tip a day, shown under the news and on `tips.html` | Every run — see below |
| `public/hardening.json` | The hardening checklist on `hardening.html` | Rarely — see below |
| `public/events.json` | "Coming up": conferences and launches on `events.html` and under the news | When one is announced — see below |

### Adding to `public/tips.json`

One tip per run, **appended at the end** of `tips`, with `date` set to today's UTC date
(`date -u +%Y-%m-%d`). If a tip for today is already there, leave the file alone. The home
page shows the last tip in the file, so order is what makes "today" true; `npm run check`
fails on dates out of order or two tips on one day.

    { "date": "YYYY-MM-DD", "category": "dotnet", "title": "...", "body": "...",
      "code": "optional, \n between lines", "url": "https://...", "source": "Microsoft Learn" }

- **Something a working developer can use today**: an API, a setting, a pattern, a gotcha.
  Not news (that is the rest of the page) and not a definition. Same five categories as the
  news. Do not repeat the previous tip's category, so all five come round.
- **The `url` is official documentation you actually read** (Microsoft Learn, angular.dev,
  OWASP, the vendor's own docs), never a blog or a guessed URL. **Every name in the tip — type,
  method, package, setting, version — must appear on that page or its API reference.** A tip
  with an invented method is worse than no tip: it is the one part of the site people copy
  into their code. If you cannot verify one today, skip it and say so in the devlog; the
  home page keeps showing the last tip.
- `title` at most 120 characters, `body` at most 600, `code` optional and at most 15 lines.
  No secrets, keys or real tenant names in code.
- Keep the last 60 tips; remove older ones from the top. Set `updated`.
- `npm run links` checks tip URLs along with the stories.

### Refreshing `public/events.json`

Dated events a developer on this stack would plan around: .NET Conf, Microsoft Ignite and
Build, an Angular major's release day, a dated GA such as .NET 11's. Add one when a story you
are filing announces it, or when the organiser publishes its dates; most weeks, leave the file
alone.

    { "name": "Microsoft Ignite 2026", "start": "YYYY-MM-DD", "end": "YYYY-MM-DD",
      "category": "azure", "where": "San Francisco (Moscone Center) and online",
      "about": "One or two sentences, at most 300 characters.", "url": "https://...", "source": "Microsoft" }

- **Dates from the organiser's own page or post**, read on the page, never from a travel guide
  or an events aggregator. If only third parties give the dates, leave the event out.
- Keep the file **sorted by `start`**; `npm run check` fails otherwise. `end` equals `start` for
  a one-day event.
- Not support deadlines (those are `releases.json`) and not Patch Tuesday (computed). No
  vendor webinars or regional meetups: an event earns a row when it is where this stack's news
  will come from.
- The page hides events once their last day is over; remove them when you next touch the file.
  Set `updated` whenever you change it.

### Refreshing `public/hardening.json`

Reference, not news: leave it alone most days. Change it when a story you are filing changes
the guidance behind an item (a new default, a renamed setting, a retired feature), or adds a
setting a developer on this stack should check. Same bar as tips: **every name in an item must
appear on the official page its `url` points to**, which you actually read. Add new items at the
end of their area; `area` is one of the areas already in the file (`scripts/check.mjs` lists them).

**Never change or reuse an `id`.** Readers' ticks are stored by id: renaming one silently unticks
it for everyone, and reusing one ticks something they never checked. To retire an item, delete
it; to change its meaning, delete it and add a new id. Set `updated` when you change the file.
`npm run links` checks the URLs.

### Refreshing `public/stack.json`

This is a catalog, not a feed. Leave it alone most days. Add an entry when a story you
are filing is about something a developer would say they "run" and it is not already in
the list — a service, runtime, framework, model or appliance. Do not add one-off CVE
names, companies, or concepts.

Keywords are the whole game, because a wrong one puts a false "affects you" badge on a
story and the badge stops being trusted:

- Lowercase, three characters minimum (`scripts/check.mjs` enforces both).
- Specific enough that the word cannot appear innocently. `php` is fine because matching
  is whole-word, so it will not fire on "PHPStorm"; `ai` or `go` would be a disaster.
- Add the forms that actually appear in headlines: `net 10` and `dotnet 10`, not just one.

After editing, run `node scripts/test-stack.mjs` and add a case to it for anything
genuinely ambiguous. A badge nobody trusts is worse than no badge.

### Refreshing `public/releases.json`

Versions and EOL dates move slowly, so do this **about once a week**, or immediately when
a story in that day's news announces a release or a support-date change. Otherwise leave
the file alone and say so in the devlog.

When you do refresh it, check each runtime against its **vendor schedule**, not a blog:

- .NET — https://endoflife.date/dotnet or https://dotnet.microsoft.com/platform/support/policy
- .NET Framework — https://learn.microsoft.com/en-us/lifecycle/products/microsoft-net-framework (4.6.2 ends 12 January 2027;
  later 4.x versions follow Windows, so they get no row)
- Angular — https://angular.dev/reference/releases
- SQL Server — support dates from each version's Lifecycle page (https://learn.microsoft.com/en-us/lifecycle/products/sql-server-2022
  and so on); the latest CU and GDR build per version from
  https://learn.microsoft.com/en-us/troubleshoot/sql/releases/download-and-install-latest-updates
- Node.js — https://nodejs.org/en/about/previous-releases
- Azure service retirements — the per-service "breaking changes" pages on Microsoft Learn
- AI models — https://learn.microsoft.com/en-us/azure/foundry/openai/concepts/model-retirement-schedule

  The AI model rows move faster than the language runtimes and Microsoft revises them, so
  re-read that schedule rather than assuming last week's dates still hold.

Update `version` to the newest patch and `eol` to the published end-of-support date, and
set `updated`. Drop a runtime once it has been out of support for a while and nobody
could still reasonably be on it; add one when the owner's stack picks it up. Angular
publishes month-only dates for future LTS ends — use the last day of that month and keep
the "day approximate" wording in the note. Never guess a date: if a vendor page does not
state it, leave the existing value and note it in `todo.md`.

**`guide` is optional: the vendor's own page on moving off that row** (the .NET upgrade page,
angular.dev/update-guide, the Node.js migration post, a Learn migration how-to). The radar card,
the project checker and the calendar link it as "How to move off it". Add one only when the
vendor publishes such a page, never a blog post; drop it when the row goes. A new row for the
current release usually has none. `npm run check` requires https and a page other than `url`.

**Keep row names in their current shape.** The project checker (`project-tools.html`) finds
rows by name: `.NET 10`, `Angular 22`, and the words `in-process`, `Service Bus legacy` and
`Front Door (classic)`. Renaming one to `.NET 10 LTS` silently stops it matching. A .NET Framework row is named
`.NET Framework 4.6.2` (check.mjs accepts that shape too); the web.config checker reads its date by that name.

**Azure Pipelines hosted images are not in this file.** Their retirement dates live in `IMAGES` in
`public/pipelines-tools.js`. On the weekly radar check, also open Learn's hosted image deprecation schedule
(https://learn.microsoft.com/en-us/azure/devops/pipelines/agents/hosted-deprecation-schedule) and, if it names an image or a
date that `IMAGES` lacks, add it there (with a test case in `scripts/test-pipelines-tools.mjs`) and say so in the devlog.

**When the radar's Angular version moves to a new minor or major,** also regenerate `public/ng-deprecations.js` (the Angular
deprecated APIs page's data) with `scripts/ng-deprecations.cjs`; its header lists the `npm pack` and TypeScript steps. Then run
`node scripts/test-ngdep-tools.mjs`, which pins the version: update it there, and fix any rule the test says no longer exists.

## Rules

- Do not change site code during the morning run. Content only. Code belongs to the
  night run — if you spot a bug or think of a feature, write it in `todo.md`.
- Never invent a story, a URL, or a date.
- `public/about.html` tells readers these rules (scope, recency, sources, `exploited`, archiving). If the owner
  changes one here, the next night run updates that page; a morning run only notes it in `todo.md`.
