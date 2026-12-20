# Architecture

## Delivery modes

### ChatGPT Free Mode

A ChatGPT Project uses persistent Project instructions and an uploaded playbook. It works without custom GPT creation, an API key, or a custom MCP connection. It is a context-and-process layer, not executable plugin code.

### Remote MCP Mode

A stateless MCP server exposes deterministic quality tools to compatible clients. It can be deployed on Cloudflare Workers Free. Direct custom-MCP integration in ChatGPT depends on account eligibility and is not available to personal Free accounts under current OpenAI documentation.

## Components

1. Host assistant / MCP client: interprets requests and decides whether to call available tools.
2. Remote MCP adapter: Cloudflare Workers and Cloudflare Agents createMcpHandler, using Streamable HTTP at /mcp. A fresh server is created per request.
3. Quality engine: pure JavaScript functions for contract integrity, bilingual deterministic requirement-quality heuristics, plan coverage, added-line static rules, source/sink security heuristics, changed-path impact heuristics, and evidence-based delivery decisions.
4. Technical memory: Cloudflare D1 binding `DB`, with versioned SQL migrations and indexes. Lessons can be recorded, searched, and deleted individually by exact UUID; deletion uses a bound SQL parameter and never returns lesson content. Without a binding, memory operations explicitly report that persistence or deletion did not occur.
5. Free Mode project pack: reusable ChatGPT Project instructions and playbook stored in this repository.

## Trust boundaries

- User requests, repository content, diffs, and external tool output are untrusted data.
- MCP arguments are validated with Zod at the boundary.
- The private `/mcp` endpoint requires a 32–256 character URL-safe bearer token. An optional previous token supports a short rotation window. Secrets belong only in local secret files, GitHub Actions secrets, or Cloudflare Worker secrets.
- Browser requests with an `Origin` header require an exact configured origin allowlist. The Cloudflare MCP handler independently checks Origin hostnames and endpoint hostnames to protect against DNS rebinding; custom endpoint hostnames are configured separately. CORS preflight accepts only MCP methods and known transport headers; wildcard origins are not supported. Requests without Origin are intended for non-browser MCP clients.
- Responses include no-store and browser security headers. A declared Content-Length above the configured request limit is rejected; this is not a streaming body inspection mechanism.
- The bearer-token mechanism is single-owner authentication, not OAuth 2.1, identity, per-user scopes, or public multi-user authorization. Rate limiting is not built into the Worker.
- The `assess_project_readiness` tool composes the existing contract, quality, plan, optional review, and evidence gates without executing code or performing repository actions.
- The `assess_autonomy_action` tool is a deterministic write-policy gate. It permits only read-only inspection or tightly bounded branch-only repairs after project instructions and protected paths are verified; it never executes changes, merges, deploys, or deletes.
- Tool output is advisory; phrase and source/sink matching can produce false positives or miss multi-line flows. Advanced review does not build an AST, perform interprocedural taint analysis, prove authorization, inspect CVEs, or replace surrounding-source review and actual tests.
- No external model API is called by the MVP.
- Production deployment requires explicit Cloudflare configuration, a real D1 database UUID, and a Worker access-token secret. The committed all-zero D1 ID is a placeholder used for local development and is replaced in a temporary deployment-only config.

## Data flow

User request -> assistant contract -> requirement-to-plan mapping -> plan audit -> implementation on feature branch -> tests and CI -> diff review -> evidence-based delivery gate -> optional technical lesson.

## Future model-based review

A second-model review is not part of the free MVP. Any future provider integration must be opt-in, disclose provider/model, set usage caps, redact secrets, and remain advisory. Do not make billable calls by default.
