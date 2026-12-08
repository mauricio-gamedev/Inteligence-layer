# Session Checkpoint

Date: 2026-12-07
Project: Intelligence Layer
Repository: mauricio-gamedev/Inteligence-layer
Current main: `f7dccc34002b40bfcacdcd53a15fd3860945802c`
Version: `0.1.0`

## Current production state

- Cloudflare Worker: `intelligence-layer-mcp`
- MCP endpoint: `https://intelligence-layer-mcp.miojoplays.workers.dev/mcp`
- Health endpoint: `https://intelligence-layer-mcp.miojoplays.workers.dev/health`
- Cloudflare D1 binding: `DB`, database `intelligence-layer-db`
- Private bearer-token authentication is configured through Worker secrets.
- The Worker is a private, single-owner MCP service. OAuth 2.1, per-user identities/scopes, multi-tenant access, and built-in rate limiting are not implemented.

## Verified deployment evidence

- PR #1: foundation/security/D1/deployment workflow — merged.
- PR #2: deployment workflow correction for npm installation — merged.
- PR #3: remote MCP verification — merged.
- PR #4: sanitized remote tool-error diagnostics — merged.
- PR #5: deployment workflow triggers on `scripts/**` — merged.
- PR #6: D1 substring search uses parameterized `instr()` rather than `LIKE` — merged.
- Main CI run #185 / `47938936947`: success.
- Production deploy #6 / `47938937172`: success.
- Deployed Worker version: `c4ab37a7-14b3-414f-afb8-82e7355b383a`.
- Remote smoke test passed: HTTPS health, D1 availability, unauthenticated HTTP 401, authenticated MCP initialize, discovery of all seven tools, six remote tool calls, and persistent D1 search.
- The D1 search failure caused by long `LIKE` patterns was reproduced remotely and corrected with `instr(lower(column), lower(?))`. The updated remote test passed.

## Product capabilities

Seven deterministic MCP tools:

1. `create_project_contract`
2. `analyze_requirement_quality`
3. `audit_implementation_plan`
4. `review_implementation_change`
5. `verify_delivery`
6. `record_technical_lesson`
7. `search_technical_lessons`

The project has two separate operating modes:

- **ChatGPT Free Mode:** Project instructions plus the operating playbook. This is the recommended path for a personal Free account using the Android app. It is a context/process layer and does not itself invoke the remote MCP server.
- **Remote MCP Mode:** the Cloudflare endpoint for trusted clients that support Streamable HTTP and bearer-token authentication.

## ChatGPT integration boundary (verified 2026-12-07)

- ChatGPT Projects are available on Free and in the Android app. Free Projects support up to five uploaded files.
- Custom MCP connections in ChatGPT are currently documented for Business and Enterprise/Edu workspaces on web; the Help Center says custom MCP connections are not available in the mobile app.
- Pro has limited read/fetch-only MCP support. A personal Free account cannot directly connect this custom MCP server.
- Never paste the MCP bearer token into Project instructions, chat messages, repository files, screenshots, or third-party browser inspectors.
- Setup instructions: `docs/FREE_MODE_SETUP.md`.

## Engineering and security limits

- Requirement analysis and code review are deterministic heuristics, not semantic proof, full taint analysis, or a replacement for source review and tests.
- Technical-memory credential filtering is best effort. Do not store credentials, sensitive personal information, customer data, or private project content.
- The remote endpoint currently has one shared owner token, not OAuth or individual client identities.
- Configure and test Cloudflare WAF/rate limits, monitoring, retention/deletion, backups, and rollback before any broader exposure.
- No paid external model API calls are used by the current tool set.

## Production Release Governance — Phase 2

- PR #8: https://github.com/mauricio-gamedev/Inteligence-layer/pull/8 (open; not merged).
- Implementation branch: `feat/production-release-governance`.
- Adds a fail-closed deployment preflight for classic `main` branch protection and the exact `production` environment reviewer rule.
- Uses `GOVERNANCE_READ_TOKEN` with repository Administration read-only permission for branch-protection lookup.
- Requires pull requests, the exact `quality` CI check, empty user/team/app pull-request bypass lists, administrator enforcement, disabled force pushes, and disabled branch deletion.
- The deploy job depends on successful preflight and the GitHub `production` environment approval gate.
- Added `docs/PRODUCTION_RELEASE_GOVERNANCE.md` and `tests/release-governance.test.js`.
- PR CI run #219 — success after the CodeRabbit findings were addressed. The validation includes parsed YAML contract tests, exact CI `quality` check enforcement, and rejection of user/team/app pull-request bypass allowances.
- Owner-reported setup: the `main` branch protection was configured, the `production` environment was created with a required reviewer, and `GOVERNANCE_READ_TOKEN` was saved as a repository Actions secret. These settings are not independently verified by the connected GitHub API; the runtime preflight will check them when the updated workflow runs on `main`.
- No merge or production deployment has been performed.

## Next step

1. Set up the ChatGPT Project **Intelligence Layer** on Android using `chatgpt-project/PROJECT_INSTRUCTIONS.md` in Project Instructions and `chatgpt-project/INTELLIGENCE_LAYER_PLAYBOOK.md` as its single uploaded Project file.
2. Start a substantial development conversation inside that Project with: `Apply the Intelligence Layer workflow.`
3. Keep the remote MCP endpoint available for a future trusted compatible client; do not treat it as connected to the personal ChatGPT Free account.

## Git workflow guardrails

- Keep substantive code and documentation changes on feature branches.
- Run CI and review the full diff before proposing a merge.
- Do not merge or deploy without explicit user approval.
