# Morning Brief

Static news page: IT security, .NET, Angular. No framework, no build step.
`public/index.html` fetches `public/news.json` and renders it.

    npm run dev      # local preview
    npm run check    # validate news.json
    npm run deploy   # Cloudflare Pages

## Live

- https://mb.taveslabs.com (primary)
- https://morning-brief-25w.pages.dev (Pages default — note the `-25w`; plain
  `morning-brief.pages.dev` is an unrelated site)

Cloudflare Pages project `morning-brief`, direct upload, no git integration.

## Daily prompts

- [prompts/morning.md](prompts/morning.md) — refresh the news, deploy.
- [prompts/night.md](prompts/night.md) — build 1–2 improvements, deploy.

Both prompts append to [devlog.md](devlog.md) and maintain [todo.md](todo.md).
