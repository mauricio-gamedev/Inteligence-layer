# Security and Deployment Readiness

This guide describes the private single-owner deployment path prepared by the repository. It is not a statement that a Cloudflare account, remote database, OAuth provider, or production deployment has already been configured.

## Current security boundary

### Bearer-token access

- `MCP_ACCESS_TOKEN` is the active shared bearer secret. The Worker accepts 32–256 characters from the URL-safe Base64 alphabet (`A-Z a-z 0-9 _ -`).
- `MCP_PREVIOUS_ACCESS_TOKEN` is an optional second secret for a controlled token rotation. The Worker checks both configured values. Remove the previous secret after all clients use the new token.
- The Worker hashes the candidate and configured tokens with SHA-256 and compares fixed-length digests. Do not describe this implementation as a formal constant-time guarantee.
- The endpoint is private/single-owner authentication. It has no user identities, per-user scopes, consent flow, OAuth authorization server, or dynamic client registration. Do not expose it as a public multi-user service.
- Authentication failures do not disclose which token was expected. Do not log or paste tokens.

Generate a new token locally with Node.js 22:

```bash
node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64url'))"
```

Store it in a local `.dev.vars` file for development or a GitHub Actions secret named `MCP_ACCESS_TOKEN` for the prepared deployment workflow. Cloudflare Worker secrets are used at runtime; do not put tokens in `vars`, `wrangler.jsonc`, source files, or committed examples.

### Origins, CORS, and HTTP boundary

- Requests without an `Origin` header can use the bearer-token path for non-browser MCP clients.
- When a request includes `Origin`, it must exactly match an entry in `MCP_ALLOWED_ORIGINS`. Use complete origins (scheme + host + optional port), not wildcard patterns, paths, or comma-free guesses.
- The Cloudflare MCP handler independently validates the endpoint Host and the Origin hostname to protect against DNS rebinding. `MCP_ALLOWED_HOSTNAMES` is an optional comma-separated list of exact custom MCP endpoint hostnames, without scheme or port (for example, `mcp.example.com`). The handler derives allowed Origin hostnames from `MCP_ALLOWED_ORIGINS`; the Worker still enforces the full exact Origin string.
- Browser preflight accepts only GET, POST, DELETE and the headers used by the MCP Streamable HTTP transport. Unknown requested headers or origins are rejected. The smoke test verifies both an allowed preflight and an authenticated MCP call carrying an allowed Origin.
- The Worker adds `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, and a restrictive `Permissions-Policy`.
- MCP requests are limited by the declared `Content-Length` header to `MCP_MAX_REQUEST_BYTES` (200,000 by default). This is a declared-length guard, not a streaming body inspection system.
- Built-in rate limiting is not enabled. Phase 3C documents why the Workers Rate Limiting binding is deferred pending Free-plan/cost confirmation and why the Free WAF rule is not a per-owner limiter for the current `workers.dev` endpoint. See `docs/PHASE_3C_ABUSE_RECOVERY.md` before any expansion.

Configure browser origins as a non-secret Worker variable. For example:

```json
"vars": {
  "MCP_MAX_REQUEST_BYTES": "200000",
  "MCP_ALLOWED_HOSTNAMES": "mcp.example.com",
  "MCP_ALLOWED_ORIGINS": "https://app.example.com"
}
```

For a non-browser client that sends no `Origin`, an origin allowlist is not needed. If a browser client sends an Origin and the list is empty, it is rejected by design.

## D1 technical memory

The repository now defines the `DB` binding and the first versioned migration at `migrations/0001_technical_lessons.sql`. The migration creates the `technical_lessons` table, category/length/JSON checks, and indexes for category and creation time.

Run the local migration with:

```bash
npm run db:migrate:local
```

The authenticated integration test applies the same migration to Wrangler's local D1 database, writes a unique technical lesson, searches for it, and verifies that the persisted record is returned. It does not create a remote database or incur Cloudflare charges.

Memory safety remains best effort. The credential-pattern filter is not a guarantee that content is free of secrets or personal information. Store only reusable technical lessons; do not store private data, credentials, customer content, or project secrets. See `docs/PHASE_3C_ABUSE_RECOVERY.md` for the current Time Travel, export, retention, and recovery runbook. Backups contain lesson content and must remain private.

## Configure the prepared production workflow

No Cloudflare resource is created by this repository change. Before using the deployment workflow:

1. In Cloudflare, create the database named `intelligence-layer-db` with Wrangler:

   ```bash
   npx wrangler d1 create intelligence-layer-db
   ```

2. Copy the returned database UUID into a GitHub Actions repository variable named `CLOUDFLARE_D1_DATABASE_ID`. Do not replace the all-zero local placeholder in `wrangler.jsonc`; the workflow generates and ignores a temporary `wrangler.deploy.jsonc` with the real ID.
3. Configure GitHub Actions repository secrets:
   - `CLOUDFLARE_API_TOKEN`
   - `CLOUDFLARE_ACCOUNT_ID`
   - `MCP_ACCESS_TOKEN`
4. Scope the Cloudflare API token narrowly. Deploying an already-created Worker needs Workers Editor permission. Applying remote D1 migrations needs D1 write/edit permission. Creating the first D1 database is a separate setup action and may require D1 Admin; do that once, then reduce the CI token to the minimum roles needed for the existing Worker and database. If this is the Worker's first creation, the token may also need Workers Admin until the Worker exists; afterward, narrow it to Workers Editor. Prefer resource-level scope where Cloudflare supports it.
5. Configure any exact `MCP_ALLOWED_ORIGINS` values in the Worker variables before enabling browser-based clients.
6. Push the reviewed changes to `main` or manually dispatch the workflow from `main`. The workflow checks the D1 UUID and token format, validates the Worker bundle, applies remote D1 migrations, uploads the Worker access token as a secret in the same Worker version, then deploys the Worker.

Pushes to `main` skip deployment when credentials/variables are absent. A manual dispatch without valid configuration fails rather than pretending deployment succeeded. This feature branch does not execute the production deployment workflow.

## Token rotation

1. Generate a new token.
2. Set `MCP_PREVIOUS_ACCESS_TOKEN` to the currently active token and set `MCP_ACCESS_TOKEN` to the new token in the Worker secret configuration.
3. Deploy the secret update.
4. Update every MCP client to use the new token.
5. Remove `MCP_PREVIOUS_ACCESS_TOKEN` and deploy again.

The previous-token slot exists only to allow a short transition. It is not intended as a permanent list of shared credentials.

## What is deliberately not implemented

- OAuth 2.1, PKCE, protected-resource metadata, authorization-server discovery, consent, identity, and per-user authorization.
- Public multi-tenant access or anonymous MCP access.
- Built-in rate limiting and abuse detection.
- A complete secret scanner or guaranteed privacy filter for technical memory.
- Automatic scheduled backup exports or remote destructive Time Travel restore. The local export/import drill does not claim production restore validation.

Do not mark the service production-ready for multiple users until an actual OAuth 2.1 authorization design is implemented and reviewed, and rate limiting, retention, monitoring, incident response, and deployment rollback have been tested.
