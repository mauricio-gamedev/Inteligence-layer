# OpenAI Agents SDK — Intelligence Layer

## Purpose

This is an opt-in, model-powered analysis layer built with the official OpenAI Agents SDK for JavaScript/TypeScript (`@openai/agents`). It adds a coordinator agent and two specialist agents to the existing deterministic Intelligence Layer quality engine.

The existing Cloudflare package named `agents` remains installed. It is the Cloudflare Agents SDK used by `agents/mcp/server`; it is not replaced by or confused with `@openai/agents`.

## Runtime and activation

The `POST /agents/run` route is disabled unless all of the following are true:

- `OPENAI_AGENTS_ENABLED=true`
- `OPENAI_API_KEY` is configured as a Worker secret (or in the ignored local `.dev.vars` file)
- `OPENAI_AGENT_MODEL` names a model enabled for the API project

The API key is never accepted in a request body, returned by the endpoint, or stored in the repository. Do not paste it into chat, source files, GitHub variables that are not secret, or logs.

OpenAI API usage is billed separately from a ChatGPT subscription. Keep the route disabled until the owner deliberately configures the key, model, and enablement flag. This repository does not set a budget or make any API call during build, tests, health checks, or normal MCP use.

## HTTP contract

Authenticated endpoint:

```http
POST /agents/run
Authorization: Bearer <MCP_ACCESS_TOKEN>
Content-Type: application/json
```

Request:

```json
{
  "task": "Review the project's architecture and identify the highest-risk gaps.",
  "projectContext": "Optional user-supplied project notes, diff, or test evidence."
}
```

Limits:

- Task: 8,000 characters maximum.
- Project context: 16,000 characters maximum.
- Request body: 32,000 bytes maximum.
- Agent loop: at most 8 model turns.
- Credential-like input is rejected using the repository's existing best-effort credential pattern scanner.

## Agent topology

1. **Intelligence Layer Orchestrator** — owns the user-facing result and delegates bounded subtasks.
2. **Requirements and Planning Specialist** — requirement quality, contract structure, plan coverage, and relevant stored technical lessons.
3. **Engineering Quality Specialist** — supplied diff review, security heuristics, regression concerns, and evidence-based delivery checks.

Specialists use `Agent.asTool()`. They share a Streamable HTTP MCP client that dispatches through the Worker’s internal `ctx.exports.InternalMcp` loopback binding. The request retains the existing `MCP_ACCESS_TOKEN` check, but does not make a public network request back to the Worker.

## Tool permissions

The SDK client filters MCP tools to a read-only allowlist:

- `create_project_contract`
- `analyze_requirement_quality`
- `audit_implementation_plan`
- `review_implementation_change`
- `verify_delivery`
- `assess_project_readiness`
- `search_technical_lessons`

The agents do not receive `record_technical_lesson` or `delete_technical_lesson`. They have no GitHub write tool, shell, filesystem, code-execution, branch, pull-request, merge, or deployment capability.

This first milestone analyzes and plans. It does not automatically edit project repositories. A later implementation phase must add a narrowly scoped GitHub write path that creates feature branches and pull requests, runs CI, and never merges or deploys without explicit owner approval.

## Data handling and tracing

- Agent runs are stateless. Conversation history is not persisted by this endpoint.
- The deployment entrypoint `src/worker.js` exports `InternalMcp`, a `WorkerEntrypoint` loopback class exposed through `ctx.exports`. The Agents SDK's Streamable HTTP client dispatches through that binding, not a global `fetch()` to the Worker's public `workers.dev` URL. The normal `src/index.js` handler performs the same bearer-token validation for the internal request.
- The existing D1 technical lessons can be searched through the read-only MCP tool; agent conversations are not written to D1.
- Tracing is disabled by default. Set `OPENAI_AGENTS_TRACING_ENABLED=true` only after deciding that trace export is acceptable for the project.
- When tracing is enabled in Cloudflare Workers, the Worker schedules a manual trace flush before the runtime is torn down.
- Project context and tool outputs are treated as untrusted data. Credential-like input is blocked, but the scanner is heuristic and is not a guarantee that all sensitive data is detected.

## Cloudflare Worker limitations

The OpenAI Agents SDK documents limited support for Cloudflare Workers. This project already enables `nodejs_compat`. Keep the agent route opt-in and validate Worker bundling in CI. Some trace details may be less accurate because of Cloudflare's limited `AsyncLocalStorage` support. This first milestone does not use Realtime or WebSocket transports.

## Local setup

Copy `.dev.vars.example` to the ignored `.dev.vars` file and leave `OPENAI_AGENTS_ENABLED=false` until the API key and model are intentionally configured.

Use a real API key only in `.dev.vars` or a Cloudflare Worker secret. Select a model enabled for the connected API project in `OPENAI_AGENT_MODEL`. Set `OPENAI_AGENTS_ENABLED=true` only when ready to incur OpenAI API usage.

The local test suite validates configuration gates, request limits, and credential screening without making model calls.
