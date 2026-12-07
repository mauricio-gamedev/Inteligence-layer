# Testing and local validation

## Requirements

- Node.js 22 or newer.
- npm.
- No paid API key, Cloudflare account, D1 database, or external AI model is required for CI tests.

## Run checks

```bash
npm install
npm test
npm run check:worker
npm run test:integration
npm run check
```

`npm run check` executes syntax checks, the unit suite, a Wrangler Worker bundle dry-run, and the end-to-end local MCP smoke test.

## What the MCP smoke test verifies

The smoke test first applies the versioned D1 migration to Wrangler's local database, then starts `wrangler dev` on an ephemeral local port and writes a temporary `.dev.vars.mcp-smoke-*` file containing freshly generated primary and previous tokens plus a test-only exact Origin allowlist. It then:

1. Confirms missing/wrong tokens receive HTTP 401, unlisted origins receive HTTP 403, allowed CORS preflight succeeds, and unapproved preflight headers are rejected.
2. Connects using the official `@modelcontextprotocol/client` Streamable HTTP transport.
3. Runs the MCP initialize handshake and discovers all seven registered tools, including requirement-quality analysis, added-line location reporting, changed-path impact classification, and advanced security risk findings from the review tool.
4. Calls project-contract creation, requirement-quality analysis, plan audit, implementation review (including advanced SQL injection, SSRF, and DOM XSS signals), and delivery verification.
5. Checks that credential-like text is blocked from technical memory.
6. Confirms memory operations report non-persistence when D1 is absent.
8. Closes the clients and Worker and deletes the temporary token file.

The test does not deploy to Cloudflare or create billable resources.

## Manual local Worker

Copy `.dev.vars.example` to `.dev.vars`. Generate a primary token with the command in `docs/SECURITY_DEPLOYMENT.md`; set an exact `MCP_ALLOWED_ORIGINS` value only if browser clients are expected:

```dotenv
MCP_ACCESS_TOKEN=replace-with-a-generated-url-safe-random-token\nMCP_PREVIOUS_ACCESS_TOKEN=\nMCP_ALLOWED_ORIGINS=https://your-exact-client.example\nMCP_MAX_REQUEST_BYTES=200000
```

Run `npm run dev`, then open `http://localhost:8787/health`. The MCP endpoint is `http://localhost:8787/mcp` and requires `Authorization: Bearer <token>`.

Never commit `.dev.vars`, paste the token into chat, or reuse the same token across environments. Remove `MCP_ALLOWED_ORIGINS` if no browser client will send Origin; if a browser sends Origin, it must exactly match the configured allowlist.

## D1 migrations\n\nApply the first local migration with `npm run db:migrate:local`. The MCP integration test applies it automatically before starting the local Worker. The `db:migrate:remote` script requires a real D1 database ID in `wrangler.jsonc` and valid Cloudflare credentials; do not run it with the all-zero placeholder. The production workflow generates a temporary config with the ID from the `CLOUDFLARE_D1_DATABASE_ID` repository variable and applies remote migrations before deployment.\n\n## Compatibility date

`wrangler.jsonc` pins `compatibility_date` to `2026-06-24`, the newest date supported by the `workerd` runtime bundled with the currently pinned Wrangler release in CI. When Wrangler is upgraded, test the newest date supported by that exact runtime before raising this value.

## What these tests do not prove

- Correctness of every possible implementation diff.
- Semantic understanding of arbitrary repositories or complete interprocedural taint analysis.
- Exhaustive vulnerability detection or proof that a flagged source/sink pattern is exploitable.
- Production OAuth 2.1 authorization.
- Remote deployment success, remote D1 persistence, or production authorization. The integration test only proves local D1 migration/write/read behavior.
- Compatibility with a particular ChatGPT account or a host invoking tools automatically.
