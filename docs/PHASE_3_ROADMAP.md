# Phase 3 Roadmap — Memory Lifecycle and Operational Resilience

Status: Phase 2, Phase 3A, and Phase 3B are deployed successfully. Phase 3A passed the authenticated remote smoke test in production run #13; Phase 3B passed remote readiness and the eight-tool MCP smoke test in production run #14.
Production baseline: Cloudflare Worker version `235f5fbd-5113-49cb-bf44-e3a12171026f` passed deployment run #14 and exposes eight MCP tools. Phase 3C's free-first recovery/runbook portion is merged in PR #14 and passed CI; production rate limiting remains deferred pending account-level plan/cost verification.

## Goal

Improve the reliability and controllability of the private, single-owner Intelligence Layer without adding paid model APIs, weakening authentication, or claiming that deterministic heuristics provide semantic proof.

Phase 3 is deliberately incremental. It prioritizes the existing D1 technical-memory and production-operability gaps rather than introducing multi-user access before the service has the controls needed to support it.

## Phase 3A — Technical-memory lifecycle

Status: merged in PR #11; PR CI #248 and main CI #249 passed; production run #13 deployed Worker version `67f23450-fbec-4753-a572-e5f8f48b4f32` and verified all eight tools plus exact-ID deletion remotely.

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

Status: merged in PR #13, CI passed, and deployed in production run #14; remote `/health`, `/ready`, and authenticated eight-tool smoke tests passed.

### Scope

- Keep `/health` as a lightweight liveness endpoint that returns HTTP 200 while the Worker is running, independent of optional runtime dependencies.
- Add `/ready` as a fail-closed readiness endpoint: require a valid authentication configuration, a D1 binding, and a successful `SELECT 1 AS ok` round-trip.
- Return HTTP 503 with non-secret boolean checks when the service is not ready; do not include exception text, token values, D1 identifiers, or request content.
- Extend unit tests plus authenticated local and remote deployment smoke tests to verify both endpoints.

### Acceptance criteria

- Public diagnostics disclose no credentials, identifiers, exception details, or personal data.
- `/health` remains a liveness check and does not imply dependency readiness.
- `/ready` cannot return HTTP 200 when authentication is missing or invalid.
- D1 binding availability is distinguished from a failed D1 query.
- Unit tests cover healthy, missing-secret, missing-binding, and query-failure cases; local and remote smoke tests require a successful readiness result.

## Phase 3C — Abuse controls and recovery design

Status: merged in PR #14 as `b60727b3f062a9ae2c041fd3ddc1e0b45d08efda`. PR CI #272, branch CI #271, and main CI #273 passed, including the 53-test suite, Wrangler dry-run, authenticated MCP/D1 integration, and isolated D1 export/import recovery drill. Recovery procedures and rollback checklist are in `docs/PHASE_3C_ABUSE_RECOVERY.md`. Production rate limiting is deliberately deferred until Workers binding entitlement/cost and endpoint coverage can be verified in the actual account. No new production binding or security rule is enabled.

### Scope

- Compare Cloudflare-supported rate-limiting options compatible with the free-first deployment; document per-location accuracy, plan/cost uncertainty, and current endpoint applicability.
- Do not rely on process-local counters in a Workers isolate as a global rate limiter.
- Define native D1 Time Travel, independent SQL export, retention, and recovery procedures.
- Add a Worker rollback and post-deploy verification checklist.
- Keep OAuth 2.1, multi-tenant access, paid model-based review, and any new billable resource out of scope until separately designed and explicitly approved.

### Acceptance criteria

- Rate-limiting options and limits/cost uncertainty are documented; no unverified or paid binding is enabled.
- The recovery drill applies the real migration to an isolated local D1 database, exports it, imports it into a distinct local database, and verifies restored content.
- Recovery instructions identify the destructive operations, approval boundary, and undo point.
- Worker rollback instructions distinguish code rollback from D1 data/schema restoration.
- No production database restore or additional Cloudflare resource is created by CI.

## Execution order

1. Phase 2 production release completed and remote smoke test passed in run #12.
2. Phase 3A implementation was merged and CI passed; production run #13 was approved and its remote eight-tool smoke test passed.
3. Phase 3B runtime diagnostics are deployed and remotely verified in production run #14.
4. Phase 3C recovery/export and rollback procedures are merged and its local restore drill passed in CI. Before any rate-limit implementation, verify Cloudflare Free entitlement/cost and confirm that the proposed edge control covers the current endpoint.

## Non-goals

- No automatic environment-approval bypass.
- No direct pushes to `main`.
- No production D1 migration or Worker deployment without a successful CI run and the GitHub environment gate.
- No OAuth/multi-user rollout in this phase.
- No paid model API calls.
