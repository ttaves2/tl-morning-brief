# Sources

Public discovery data fetched on 2026-11-11 with plain GET requests (and one unauthenticated POST to the MCP endpoint for its 401
challenge), saved unchanged:

- `linear.json`: https://mcp.linear.app/mcp, its WWW-Authenticate header, https://mcp.linear.app/.well-known/oauth-protected-resource/mcp
  and https://mcp.linear.app/.well-known/oauth-authorization-server. Clean against the 2026-07-28 specification.
- `asana.json`: https://mcp.asana.com/sse, its header, the root protected resource metadata its resource_metadata points to, and
  https://mcp.asana.com/.well-known/oauth-authorization-server. The resource names the host while the endpoint is /sse.
- `github.json`: https://api.githubcopilot.com/mcp, its header, its path protected resource metadata, and
  https://github.com/.well-known/oauth-authorization-server/login/oauth. No dynamic or metadata-document client registration.

These are live documents: the services can change them at any time, so the tests pin this copy, not the services.
