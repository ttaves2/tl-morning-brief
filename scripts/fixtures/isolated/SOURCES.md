# Sources

Real in-process Azure Functions code, each with a comment line naming its source added at the top:

- `pxdraw.api.csproj`, `pxdraw.Functions.cs`: christopheranderson/pxdraw (MIT), `api/` at 46e46534c7b5f76dc8be4f91aea46113f2831e8c.
  A Functions 1.x app (net461, Microsoft.NET.Sdk.Functions 1.0.6) with HttpRequestMessage triggers, ILogger parameters and
  ExecutionContext.
- `openai-FilePrompt.cs`: Azure/azure-functions-openai-extension (MIT), `samples/rag-aisearch/csharp-legacy/FilePrompt.cs` at
  b8d49521668d1fd8327eb03706826f5c8884586d. In-process bindings with IAsyncCollector output.
- `guide.csproj`, `guide.HttpTrigger.cs`, `guide.local.settings.json`: the in-process examples in Microsoft Learn's "Migrate C# apps
  from the in-process model to the isolated worker model" (MicrosoftDocs/azure-docs fbf910259c208461da0dbccd385f4ba45c26920a), with
  FUNCTIONS_WORKER_RUNTIME set to "dotnet" as an in-process app has it.
