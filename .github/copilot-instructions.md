# Morning Brief

See [AGENTS.md](../AGENTS.md) — it is the single source of project context for every agent.
Do not duplicate content here.

**Whether you deploy depends on how you are running, not on being Copilot:**

- **Your work ends as a pull request** (Copilot's cloud coding agent): do not deploy.
  `npm run deploy` publishes straight to production and would bypass the review the PR
  exists for. Open the PR and stop.
- **You are working directly in the owner's checkout**, with a shell and their Wrangler login
  (Copilot agent mode in an editor, for example): deploy and verify like any other night run.
  If you leave it undeployed, the live site stays behind the repository until someone notices.

See "Deploying" in `AGENTS.md`.
