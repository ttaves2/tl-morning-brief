# Morning Brief — project context

A static site of news for one developer's stack, read before work. Owner browses it each
morning on desktop and phone.

Interests, in the site's own category order: **IT security**, **.NET**, **Angular**,
**Azure**, **AI**.

Two of those are deliberately scoped, because unscoped they would swamp the rest:

- **Azure** — API Management, Service Bus, Functions, Front Door, and security for those.
  Not Azure at large.
- **AI** — enterprise AI, AI coding, RAG, MCP, Azure AI Foundry, Copilot Studio. Not
  model-release hype.

Stories are filed by subject, not vendor: a Foundry release is `ai`, an APIM retirement is
`azure`, an APIM auth bypass is `security`. `prompts/morning.md` holds the full scope rules
— keep the two in step if the owner's interests change.

Live at **https://mb.taveslabs.com** (also https://morning-brief-25w.pages.dev).
Cloudflare Pages project `morning-brief`, direct upload via wrangler, no git integration —
`npm run deploy` is the only way changes reach production.

It started as one page and is **expected to grow** — nightly runs add features and pages.
The home page is the news; anything else useful to a developer who is already here is
fair game, as long as it stays static.

## Shape

    public/index.html     home page — news
    public/releases.html  release radar — end-of-support dates, and the "my stack" picker
    public/style.css      shared styles for both pages
    public/stack.js       shared "my stack" matcher (localStorage, no network)
    public/news.json      home page content, rewritten by the morning run
    public/releases.json  radar content
    public/stack.json     catalog of technologies that can be ticked as "mine"
    public/_headers       Cloudflare Pages cache rules
    scripts/check.mjs     validates every content file; gates deploy
    scripts/test-stack.mjs  checks the matcher's keyword boundaries; gates deploy
    prompts/            the morning and night run prompts
    devlog.md           append-only log of every change
    todo.md             notes from one run to the next

## Non-negotiables

- No framework, no bundler, no build step, no runtime npm dependencies.
- Static files only. If a feature needs a server, it does not go here.
- `npm run check` must pass before any deploy. `npm run deploy` enforces it. It runs both
  the content validator and the matcher test.
- The "affects you" badge must always be explainable: its tooltip names the stack item
  that matched. Never widen matching in a way that cannot be explained to the reader.
- Every run ends in one commit on `main`, after the live site is verified. Reverting a bad
  run is `git revert <sha> && npm run deploy` — git is local only, so the deploy is what
  makes a revert real.
- Light and dark both work: CSS variables, `prefers-color-scheme`, manual toggle.
- Never invent a news story, URL or date. A deadline belongs in `releases.json` as `eol`,
  not smuggled into a story's `published` field.

## Conventions as the site grows

- Every page is reachable from the home page nav. No orphans.
- Shared CSS/JS lives in a file both pages load — extracted the second time it is needed,
  not the first.
- A new content JSON file comes with validation in `scripts/check.mjs` and refresh
  instructions in `prompts/morning.md`, in the same run that adds it.
- Same visual language everywhere: the existing CSS variables, cards, pills, and the
  light/dark handling.

## Division of labour

- **Morning run** owns content: the JSON files listed in `prompts/morning.md`. No code.
- **Night run** owns code and structure: pages, features, styles, scripts, schemas.
  It may create a content file but does not write the day's content into it.

Both runs append to `devlog.md` and keep `todo.md` current.
