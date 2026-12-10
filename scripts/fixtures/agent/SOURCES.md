# Agent settings fixtures

`real-settings.json` holds three settings files committed to public GitHub repositories, all under the MIT licence, fetched
5 November 2026. Contributors' local user names in paths are replaced with `user`; nothing else is changed. The file's
`_source` field says the same, and each entry names its repository, path and commit.

| Entry | Repository | Path | Commit |
|---|---|---|---|
| `claude-multi-controller-app.json` | wtyler2505/multi-controller-app | `.claude/settings.json` | b022268 |
| `claude-fit-framework.json` | ModelEngine-Group/fit-framework | `.claude/settings.json` | e2f285d |
| `vscode-jdnss.json` | drsjb80/JDNSS | `.vscode/settings.json` | 90264a7 |

Used by `scripts/test-agent-tools.mjs`.
