# Intelligence Layer

A free-first quality-engineering companion for AI-assisted project work.

## Two operating modes

### ChatGPT Free Mode — recommended starting point
Use a ChatGPT Project with persistent instructions and the playbook in this repository. It works without a custom GPT, paid API key, custom MCP connection, or second model.

- Setup: docs/FREE_MODE_SETUP.md
- Project instructions: chatgpt-project/PROJECT_INSTRUCTIONS.md
- Operating playbook: chatgpt-project/INTELLIGENCE_LAYER_PLAYBOOK.md

### Remote MCP Mode
A stateless MCP server exposes deterministic engineering tools to compatible MCP clients. It is deployed on Cloudflare Workers Free and verified against the remote endpoint. This mode is separate from ChatGPT Free: current custom MCP connections in ChatGPT require Business or Enterprise/Edu on the web, and custom MCP connections are not available in the ChatGPT mobile app. For ChatGPT Free on Android, use the Project-based Free Mode above; do not paste the MCP bearer token into Project instructions or third-party browser inspectors.

### Optional OpenAI Agents Mode
An opt-in coordinator and specialist-agent runtime is documented in [docs/OPENAI_AGENTS.md](docs/OPENAI_AGENTS.md). It uses the official `@openai/agents` SDK, stays disabled by default, calls the OpenAI API only after explicit configuration, and exposes read-only MCP tools in its first milestone.

## MCP tools

| Tool | Purpose |
|---|---|
| assess_project_readiness | Run contract, quality, plan, optional diff-review, and delivery-evidence gates in one deterministic call. |
| create_project_contract | Normalize requirements, constraints, assumptions, non-goals, and acceptance criteria. |
| delete_technical_lesson | Delete one stored technical lesson by its exact record UUID without returning its content. |
| analyze_requirement_quality | Flag vague wording, non-verifiable criteria, unmapped requirements, invalid links, and likely duplicates or contradictions. |
| audit_implementation_plan | Detect uncovered requirements and invalid plan references. |
| review_implementation_change | Scan added diff lines, flag advanced injection/trust-boundary risks with line locations and verification guidance, classify change-impact areas, and produce a review checklist. |
| verify_delivery | Require passing evidence for every required acceptance criterion. |
| record_technical_lesson | Persist safe reusable lessons when D1 is configured. |
| search_technical_lessons | Retrieve stored lessons from D1. |

## Free-first stack

- ChatGPT Projects for the no-cost assistant workflow.
- GitHub Actions for CI.
- Cloudflare Workers Free for the optional MCP endpoint.
- Optional Cloudflare D1 for technical lessons.
- No external model API call by default.

## HTTP diagnostics

- `GET /health` is a liveness check. HTTP 200 means the Worker is responding; it does not claim that dependencies are ready.
- `GET /ready` is a readiness check. HTTP 200 requires valid authentication configuration, an available D1 binding, and a successful D1 query. HTTP 503 reports a non-ready state using non-secret boolean checks only.

## Development

Requires Node.js 22+. Read AGENTS.md, then run npm install and npm run check. The full check runs unit tests, a Wrangler dry-run bundle, and an authenticated MCP protocol smoke test using an ephemeral local token. To run the Worker manually, set MCP_ACCESS_TOKEN (at least 32 characters) in .dev.vars before using /mcp. Never commit local secret files. Technical memory uses a versioned D1 schema and a best-effort credential-pattern filter; do not submit secrets or sensitive personal data. See docs/SECURITY_DEPLOYMENT.md before configuring a private deployment.

See docs/ARCHITECTURE.md, docs/PRODUCT_BRIEF.md, docs/REQUIREMENT_QUALITY.md, docs/ADVANCED_CODE_REVIEW.md, docs/SECURITY_DEPLOYMENT.md, docs/TESTING.md, docs/SESSION_CHECKPOINT.md, docs/PHASE_3_ROADMAP.md, docs/PHASE_3C_ABUSE_RECOVERY.md, and docs/PHASE_4_ROADMAP.md, and docs/OPENAI_AGENTS.md.

## License

No license has been selected. All rights reserved by default; do not redistribute until the repository owner adds a license.
