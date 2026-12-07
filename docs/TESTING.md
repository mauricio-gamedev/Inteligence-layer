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

The smoke test starts `wrangler dev` on an ephemeral local port and writes a temporary `.dev.vars.mcp-smoke-*` file containing a freshly generated random token. It then:

1. Confirms the unauthenticated and wrong-token requests receive HTTP 401.
2. Connects using the official `@modelcontextprotocol/client` Streamable HTTP transport.
3. Runs the MCP initialize handshake and discovers all seven registered tools, including requirement-quality analysis, added-line location reporting, changed-path impact classification, and advanced security risk findings from the review tool.
4. Calls project-contract creation, requirement-quality analysis, plan audit, implementation review (including advanced SQL injection, SSRF, and DOM XSS signals), and delivery verification.
5. Checks that credential-like text is blocked from technical memory.
6. Confirms memory operations report non-persistence when D1 is absent.
7. Closes the client and Worker and deletes the temporary token file.

The test does not deploy to Cloudflare or create billable resources.

## Manual local Worker

Create `.dev.vars` in the project root with a random token of at least 32 characters:

```dotenv
MCP_ACCESS_TOKEN=replace-with-a-random-secret-of-at-least-32-characters
```

Run `npm run dev`, then open `http://localhost:8787/health`. The MCP endpoint is `http://localhost:8787/mcp` and requires `Authorization: Bearer <token>`.

Never commit `.dev.vars`, paste the token into chat, or reuse the same token across environments.

## Compatibility date

`wrangler.jsonc` pins `compatibility_date` to `2026-06-24`, the newest date supported by the `workerd` runtime bundled with the currently pinned Wrangler release in CI. When Wrangler is upgraded, test the newest date supported by that exact runtime before raising this value.

## What these tests do not prove

- Correctness of every possible implementation diff.
- Semantic understanding of arbitrary repositories or complete interprocedural taint analysis.\n- Exhaustive vulnerability detection or proof that a flagged source/sink pattern is exploitable.
- Production OAuth 2.1 authorization.
- Deployment success or D1 persistence.
- Compatibility with a particular ChatGPT account or a host invoking tools automatically.
