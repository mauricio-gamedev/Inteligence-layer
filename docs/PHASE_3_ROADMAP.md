# Phase 3 Roadmap — Memory Lifecycle and Operational Resilience

Status: Phase 2 deployed successfully; Phase 3A implementation is merged in PR #11 and passed CI. Its production deployment is waiting at the GitHub `production` environment approval gate in run #13.
Production baseline: Cloudflare Worker version `9f284bf1-25d8-4dad-a216-8fe368253a73` passed deployment run #12. Production currently exposes seven tools; `main` contains the eighth tool until run #13 is approved and passes its remote smoke test.

## Goal

Improve the reliability and controllability of the private, single-owner Intelligence Layer without adding paid model APIs, weakening authentication, or claiming that deterministic heuristics provide semantic proof.

Phase 3 is deliberately incremental. It prioritizes the existing D1 technical-memory and production-operability gaps rather than introducing multi-user access before the service has the controls needed to support it.

## Phase 3A — Technical-memory lifecycle

Status: merged in PR #11; PR CI #248 and main CI #249 passed. Production deployment remains pending run #13.

### Scope

- Add deletion of one technical lesson by its exact record ID.
- Return an explicit result for deleted versus not found; do not return the lesson body from the delete operation.
- Do not add unbounded or bulk-delete operations in the first iteration.
- Keep the existing credential-pattern filter and clearly describe its best-effort limitation.
- Add local D1 integration coverage for save → search → delete → search-not-found.
- Update the MCP tool catalog and documentation to reflect the tool count.

### Acceptance criteria

- A valid ID deletes only the matching record.
- An unknown ID returns `deleted: false` without treating it as an error.
- Invalid IDs are rejected by input validation before SQL executes.
- The delete query uses a bound parameter; no SQL string interpolation is allowed.
- When D1 is unavailable, the tool clearly reports that no deletion occurred.
- Tests prove the record is absent after deletion.
- Existing MCP authentication, Origin checks, local D1 integration, and the remote smoke test remain intact.

## Phase 3B — Runtime diagnostics

### Scope

- Separate liveness from readiness where useful.
- Report non-secret configuration/availability state only; never expose token values, D1 identifiers, or request content.
- Make health checks distinguish an unconfigured service from a service that is configured but failing.
- Extend deployment smoke tests to check the exact expected health and MCP behavior.

### Acceptance criteria

- Public diagnostics disclose no credentials or personal data.
- Missing authentication configuration cannot be reported as ready.
- D1 availability is distinguished from actual remote database query success.
- Tests cover healthy, missing-secret, and missing-binding cases.

## Phase 3C — Abuse controls and recovery design

### Scope

- Compare Cloudflare-supported rate limiting options compatible with the free-first deployment before implementing one.
- Do not rely on process-local counters in a Workers isolate as a global rate limiter.
- Define backup/export, retention, and recovery procedures for D1 technical lessons.
- Add a rollback and post-deploy verification checklist.
- Keep OAuth 2.1, multi-tenant access, and paid model-based review out of scope until separately designed and explicitly approved.

### Acceptance criteria

- The selected rate-limiting design has documented limits, cost implications, and failure behavior.
- Recovery steps are tested against a non-production database before being called complete.
- Deployment and rollback instructions identify exactly what is restored and what is not.
- No new external model API or billable service is introduced by default.

## Execution order

1. Phase 2 production release completed and remote smoke test passed in run #12.
2. Phase 3A implementation is merged and CI is green; approve run #13 through the protected production gate, then verify the remote eight-tool smoke test.
3. Complete Phase 3B health/diagnostic tests.
4. Research provider limits and choose a safe Phase 3C rate-limit/recovery design before changing production resources.

## Non-goals

- No automatic environment-approval bypass.
- No direct pushes to `main`.
- No production D1 migration or Worker deployment without a successful CI run and the GitHub environment gate.
- No OAuth/multi-user rollout in this phase.
- No paid model API calls.
