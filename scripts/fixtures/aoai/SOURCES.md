# Azure OpenAI deployment fixtures

Real files from public repositories under the MIT licence, fetched 15 November 2026 through GitHub code search. They are the
page's four examples on `aoai-tools.html` and are used by `scripts/test-aoai-tools.mjs`.

| File | Repository | Path | Blob |
|---|---|---|---|
| `openaiworkshop.openai.bicep` | microsoft/OpenAIWorkshop (main, 7b714c7) | `infra/modules/openai.bicep` | 137e9b7 |
| `finagentsk.macae-dev.bicep` | akshata29/finagentsk (main, f0afc1b) | `infra/macae-dev.bicep` | 5157fa9 |
| `copilot-studio-lab.main.tf` | Azure/Copilot-Studio-and-Azure (main, ba8fe60) | `scripts/lab-1.4/terraform/modules/ai-foundry/main.tf` | 517963f |
| `sql-vector-search.openai.json` | Azure-Samples/azure-sql-db-vector-search (main, 2a99785) | `5-Min-RAG-SQL-Accelerator/Step1-OneClick-Deployment/OpenAI_deployment.json` | 090af22 |

`learn-schedule.html` is the Azure OpenAI section of Microsoft Learn's model retirement schedule, trimmed from the page fetched
15 November 2026 (CC BY 4.0, Microsoft). `scripts/test-aoai-tools.mjs` runs `scripts/models.mjs`'s parser on it.

`examples.json` maps the page's example buttons to these files.
