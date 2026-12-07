# Intelligence Layer

A free-first quality-engineering companion for AI-assisted project work.

## Two operating modes

### ChatGPT Free Mode — recommended starting point
Use a ChatGPT Project with persistent instructions and the playbook in this repository. It works without a custom GPT, paid API key, custom MCP connection, or second model.

- Setup: docs/FREE_MODE_SETUP.md
- Project instructions: chatgpt-project/PROJECT_INSTRUCTIONS.md
- Operating playbook: chatgpt-project/INTELLIGENCE_LAYER_PLAYBOOK.md

### Remote MCP Mode
A stateless MCP server exposes deterministic engineering tools to compatible clients. It can be deployed on Cloudflare Workers Free. Direct installation of a custom MCP server in a personal ChatGPT Free account is not currently supported by OpenAI; this mode remains reusable with compatible MCP clients.

## MCP tools

| Tool | Purpose |
|---|---|
| create_project_contract | Normalize requirements, constraints, assumptions, non-goals, and acceptance criteria. |
| audit_implementation_plan | Detect uncovered requirements and invalid plan references. |
| review_implementation_change | Scan a diff for selected risk patterns and produce a review checklist. |
| verify_delivery | Require passing evidence for every required acceptance criterion. |
| record_technical_lesson | Persist safe reusable lessons when D1 is configured. |
| search_technical_lessons | Retrieve stored lessons from D1. |

## Free-first stack

- ChatGPT Projects for the no-cost assistant workflow.
- GitHub Actions for CI.
- Cloudflare Workers Free for the optional MCP endpoint.
- Optional Cloudflare D1 for technical lessons.
- No external model API call by default.

## Development

Requires Node.js 22+. Read AGENTS.md, then run npm install and npm run check. To run locally, set MCP_ACCESS_TOKEN in .dev.vars before using /mcp. Never commit local secret files.

See docs/ARCHITECTURE.md, docs/PRODUCT_BRIEF.md, and docs/SESSION_CHECKPOINT.md.

## License

No license has been selected. All rights reserved by default; do not redistribute until the repository owner adds a license.
