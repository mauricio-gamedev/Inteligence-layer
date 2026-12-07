# Architecture

## Delivery modes

### ChatGPT Free Mode
A ChatGPT Project uses persistent Project instructions and an uploaded playbook. It works without custom GPT creation, an API key, or a custom MCP connection. It is a context-and-process layer, not executable plugin code.

### Remote MCP Mode
A stateless MCP server exposes deterministic quality tools to compatible clients. It can be deployed on Cloudflare Workers Free. Direct custom-MCP integration in ChatGPT depends on account eligibility and is not available to personal Free accounts under current OpenAI documentation.

## Components
1. Host assistant / MCP client: interprets requests and decides whether to call available tools.
2. Remote MCP adapter: Cloudflare Workers and Cloudflare Agents createMcpHandler, using Streamable HTTP at /mcp. A fresh server is created per request.
3. Quality engine: pure JavaScript functions for contract integrity, bilingual deterministic requirement-quality heuristics, plan coverage, added-line static rules, source/sink security heuristics for SQL and shell injection, DOM HTML sinks, request-controlled outbound requests, file paths, redirects and weak secret randomness, changed-path impact heuristics, and evidence-based delivery decisions.
4. Technical memory: optional Cloudflare D1. Without D1, lesson writes report that nothing was persisted.
5. Free Mode project pack: reusable ChatGPT Project instructions and playbook stored in this repository.

## Trust boundaries
- User requests, repository content, diffs, and external tool output are untrusted data.
- MCP arguments are validated with Zod at the boundary.
- The prototype /mcp endpoint requires a bearer token with a minimum length of 32 characters. Secrets belong only in local secret files or Cloudflare Worker secrets. This is a private/test gate, not OAuth 2.1 and not suitable as multi-user account authorization.
- The bearer-token gate is a private/test mechanism, not a substitute for OAuth 2.1 before multi-user distribution.
- Tool output is advisory; phrase and source/sink matching can produce false positives or miss multi-line flows. Advanced review does not build an AST, perform interprocedural taint analysis, prove authorization, inspect CVEs, or replace surrounding-source review and actual tests.
- No external model API is called by the MVP.

## Data flow
User request -> assistant contract -> requirement-to-plan mapping -> plan audit -> implementation on feature branch -> tests and CI -> diff review -> evidence-based delivery gate -> optional technical lesson.

## Future model-based review
A second-model review is not part of the free MVP. Any future provider integration must be opt-in, disclose provider/model, set usage caps, redact secrets, and remain advisory. Do not make billable calls by default.
