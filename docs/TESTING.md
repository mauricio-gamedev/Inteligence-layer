# Testing and local validation

## Requirements

- Node.js 22 or newer.
- npm.
- No paid API key, Cloudflare account, remote D1 database, or external AI model is required for CI tests.

## Run checks

```bash
npm install
npm test
npm run check:worker
npm run test:integration
npm run check
```

`npm run check` executes source syntax checks, the unit suite, a Wrangler Worker bundle dry-run, and the authenticated local MCP smoke test.

## What the MCP smoke test verifies

The smoke test applies the versioned migration to Wrangler's local D1 database, writes a temporary `.dev.vars.mcp-smoke-*` file with freshly generated primary and previous tokens plus a test-only exact Origin allowlist, and starts `wrangler dev` on an ephemeral local port. It then:

1. Confirms missing and incorrect bearer tokens receive HTTP 401.
2. Confirms unlisted browser origins and unapproved preflight headers receive HTTP 403 before MCP handling.
3. Confirms an allowed CORS preflight succeeds and a real authenticated MCP request with that allowed Origin reaches the tools; response security headers are present.
4. Connects using the official `@modelcontextprotocol/client` Streamable HTTP transport and verifies both current and previous token access during a rotation window.
5. Runs MCP initialize, discovers all ten tools, exercises the combined readiness assessment, and calls project-contract creation, requirement-quality analysis, plan audit, implementation review, and delivery verification.
6. Verifies the advanced SQL injection, SSRF, and DOM XSS signals through the implementation-review tool.
7. Confirms credential-like lesson text is blocked, then writes a unique safe lesson to local D1, verifies search read-back, deletes it by exact UUID, checks repeated deletion returns not found, and confirms the record is no longer searchable.
8. Closes clients and the Worker and deletes the temporary token file.

The test does not deploy to Cloudflare, create a remote database, or create billable resources. The local D1 state is isolated to the CI checkout.

## Manual local Worker

Copy `.dev.vars.example` to `.dev.vars`. Generate a primary token with the command in `docs/SECURITY_DEPLOYMENT.md`. Set an exact `MCP_ALLOWED_ORIGINS` only when browser-based clients will send an Origin header:

```dotenv
MCP_ACCESS_TOKEN=replace-with-a-generated-url-safe-random-token
MCP_PREVIOUS_ACCESS_TOKEN=
MCP_ALLOWED_ORIGINS=https://your-exact-client.example
MCP_MAX_REQUEST_BYTES=200000
```

Run `npm run dev`, then open `http://localhost:8787/health`. The MCP endpoint is `http://localhost:8787/mcp` and requires `Authorization: Bearer <token>`.

Never commit `.dev.vars`, paste the token into chat, or reuse the same token across environments. A browser origin must match the allowlist exactly. Non-browser clients that omit Origin do not need an origin entry.

## D1 migrations

Apply the first local migration with `npm run db:migrate:local`. The MCP integration test applies it automatically before starting the local Worker.

The `db:migrate:remote` script requires a real D1 database ID in `wrangler.jsonc` and valid Cloudflare credentials. Do not run it with the all-zero placeholder. The production workflow generates an ignored temporary config with the ID from the `CLOUDFLARE_D1_DATABASE_ID` repository variable and applies remote migrations before deploying the Worker.

## Compatibility date

`wrangler.jsonc` pins `compatibility_date` to `2026-06-24`, the newest date supported by the `workerd` runtime bundled with the currently pinned Wrangler release in CI. When Wrangler is upgraded, test the newest date supported by that exact runtime before raising this value.

## What these tests do not prove

- Correctness of every possible implementation diff.
- Semantic understanding of arbitrary repositories or complete interprocedural taint analysis.
- Exhaustive vulnerability detection or proof that a flagged source/sink pattern is exploitable.
- OAuth 2.1 authorization, production rate limiting, or multi-user access controls.
- Remote deployment success or remote D1 persistence. The integration test proves only local D1 migration/write/read behavior.
- Compatibility with a particular ChatGPT account or a host invoking tools automatically.


## Authenticated remote deployment verification

The production deployment workflow runs `npm run test:remote` after publishing the Worker. It uses the repository's `MCP_ACCESS_TOKEN` secret and the configured remote MCP URL to check:

1. The public health endpoint reports the expected service, healthy status, authentication enabled, and an available D1 binding.
2. An unauthenticated MCP request is rejected with HTTP 401.
3. The official Streamable HTTP MCP client completes the authenticated initialize handshake and discovers exactly ten tools.
4. The contract, requirement-quality, plan-audit, implementation-review, delivery-verification, and autonomy-policy tools execute successfully.
5. The technical-memory search can read remote D1. A stable deployment-verification marker is read back, then a uniquely identified temporary lesson is written, searched, deleted by UUID, confirmed absent from search, and cleaned up.

The remote test never prints or exposes the bearer token. It is separate from the local test: the local test uses ephemeral credentials and local D1, while this remote test verifies the actual deployed Cloudflare resources.


## D1 search pattern limits

The technical-lesson search uses parameterized `instr(lower(column), lower(?))` substring checks rather than SQL `LIKE` patterns. This avoids Cloudflare D1's short LIKE/GLOB pattern-length limit and treats user-supplied `%` and `_` characters literally. The local integration test searches using the complete stored lesson text, including a literal percent sign.


## Project Autopilot policy gate

The deterministic `assess_autonomy_action` tool evaluates maintenance actions before repository writes. It permits read-only inspection/tests, allows only bounded low-risk repairs on isolated feature branches when rollback and validation requirements are satisfied, and requires approval for protected/security-sensitive/production actions. It never performs repository writes or authorizes merge, deployment, or deletion. Unit coverage is in `tests/autonomy-policy.test.js`; local and remote MCP smoke tests exercise both branch-only repair eligibility and the production approval gate.
