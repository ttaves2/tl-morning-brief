# SAML fixtures

The examples on `saml-tools.html`, used by `scripts/test-saml-tools.mjs`. Fetched 20 November 2026.

| File | Source | Licence |
|---|---|---|
| `saml2aws.entra-idp-initiated.xml` | A Microsoft Entra ID IdP-initiated response from Versent/saml2aws (commit 65195ee), as collected unchanged in ory/saml20 (main, 7e9599c) at `test/assets/saml-message-corpus/protocol--supplemental--entra-idp-initiated-parser-only.xml` (blob aaba12d); its MANIFEST.json records the origin | MIT |
| `python3-saml.signature-wrapping.base64` | SAML-Toolkits/python3-saml (master, 52d2ac8), `tests/data/responses/invalids/signature_wrapping_attack2.xml.base64` (blob 408b2f7), the base64 exactly as stored | MIT |
| `learn.entra-error-response.xml` | The sample error response on Microsoft Learn's "Single sign-on SAML protocol" page (updated 2026-08-20), copied from its code block | MIT (Microsoft Learn code samples) |

`examples.json` maps the page's example buttons to these files.
