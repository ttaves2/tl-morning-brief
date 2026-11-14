# Sources

Real Program.cs files (MIT), each with a comment line naming its source and commit added at the top; otherwise unchanged.

- `organisation-ai.Program.cs`: jamesgurung/organisation-ai. Clears KnownIPNetworks and KnownProxies, forwards X-Forwarded-Host
  without AllowedHosts, and calls UseForwardedHeaders after UseHsts.
- `dicomscp.Program.cs`: fightroad/DicomSCP. AllowAnyOrigin, UseCors after UseAuthorization, Swagger outside a Development check,
  cleared forwarded-header lists.
- `anonkey.Program.cs`: LightJack05/AnonKey-Backend. RequireHttpsMetadata = false, ValidateIssuer and ValidateAudience = false.
