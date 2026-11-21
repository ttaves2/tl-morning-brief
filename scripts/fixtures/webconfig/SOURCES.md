# web.config fixtures

Real files from public repositories under the MIT licence, fetched 20 November 2026 through GitHub code search. They are two of
the examples on `webconfig-tools.html` and are used by `scripts/test-webconfig-tools.mjs`.

| File | Repository | Path | Blob |
|---|---|---|---|
| `easyhttpclient.web.config` | Winson-Ng/EasyHttpClient (master, 5778fc9) | `SimpleApiServerTest/Web.config` | 5886260 |
| `ifs.web.config` | Sebazzz/IFS (master, fc2cc05) | `src/IFS.Web/web.config` | 595ae2c |

`easyhttpclient.web.config` is the original except for its `machineKey` values: the real `validationKey` and `decryptionKey`
were replaced with a repeating 0123456789ABCDEF pattern of the same length. Microsoft has seen ViewState code injection with
keys copied from public repositories, so the site does not republish them.

`webforms.web.config` is written for the page; its password and API key are invented.

`examples.json` maps the page's example buttons to these files.
