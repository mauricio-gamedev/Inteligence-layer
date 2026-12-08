# Phase 4 Roadmap — Unified Project Readiness

## Goal

Reduce repeated tool orchestration while preserving the existing deterministic checks, free-first operating model, and evidence-based release boundary.

## Phase 4A — Unified project readiness assessment

Status: merged into `main` by PR #16 as `3f7d6a0c329a210e8277cfe9694e931833c23a10`. Branch CI #295 and main CI #297 passed. Production workflow run #15 / `48147860506` completed successfully after environment approval. Cloudflare deployed Worker version `cef9ed55-58fe-4162-b3c3-d90c5d14d280`; the authenticated remote smoke test passed with all nine tools discovered and 12 tool calls. Wrangler reported no pending D1 migrations.

### Scope

- Add `assess_project_readiness` as an additive ninth MCP tool.
- Compose the existing project-contract integrity, requirement-quality, plan-coverage, optional implementation-diff review, and optional evidence-delivery checks.
- Return explicit staged statuses and actionable next steps.
- Preserve every existing granular MCP tool and its current input/output contract.
- Keep the assessment deterministic, stateless, and free of external model calls.
- Never treat heuristic findings as semantic proof or supplied test evidence as independently verified.
- Never execute repository code, create commits, merge pull requests, or deploy production resources through this assessment tool.

### Acceptance criteria

- A valid contract with all must requirements mapped to a plan returns `READY_FOR_IMPLEMENTATION`.
- An invalid contract or uncovered must requirement returns `BLOCKED`.
- Heuristic requirement findings or high-priority source/sink findings require `NEEDS_HUMAN_REVIEW`.
- A supplied delivery gate cannot reach `READY_FOR_USER_REVIEW` without implementation review.
- Implementation review without evidence returns `AWAITING_DELIVERY_EVIDENCE`.
- Delivery evidence without implementation review returns `AWAITING_IMPLEMENTATION_REVIEW`.
- `READY_FOR_USER_REVIEW` requires a clean contract/quality/plan assessment, an implementation review without high-priority findings, and a passing evidence gate.
- The tool always states that user approval is required; it never approves a merge or deployment.
- Unit tests, local MCP integration, remote smoke-test expectations, Wrangler dry-run, and PR CI validate the new tool.
- Production deployment and remote nine-tool smoke verification are complete.

## Deferred operational controls

- Production rate limiting remains deferred until account-level entitlement/cost and endpoint coverage are verified.
- Continue the manual encrypted SQL export cadence outside the repository.
- Do not run a production D1 restore or remote SQL import without a separate explicit approval and a verified recovery target.
