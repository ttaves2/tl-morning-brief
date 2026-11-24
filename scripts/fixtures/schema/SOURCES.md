# Structured outputs schema fixtures

Real files from public repositories under the MIT licence, fetched 23 November 2026 through GitHub code search. They are two of
the examples on `schema-tools.html` and are used by `scripts/test-schema-tools.mjs`.

| File | Repository | Path | Blob |
|---|---|---|---|
| `roaddanger.crash_analyzer.json` | digitaldutch/roaddanger.org (master, 55d230a) | `general/crash_analyzer.json` | dd23857 |
| `chronominer.price_list_entries.json` | Paullllllllllllllllll/ChronoMiner (main, d32c521) | `schemas/price_list_entries.json` | f34b5e1 |

`tool-request.json` is written for the page: a Chat Completions request whose two strict tools break most of the rules.

`learn-examples.json` holds every JSON Schema example on Learn's structured outputs page (MIT, as Learn code samples are);
the test requires all of them to pass with nothing to report.

`examples.json` maps the page's example buttons to these files.
