# Project Autopilot — Operating Playbook

Use this playbook automatically when performing non-trivial work in a user project. It supplements, and never overrides, the project's own `AGENTS.md`, explicit user constraints, or repository governance.

## Before every project task

1. Resolve the exact repository/project from the current request and known context.
2. Read `AGENTS.md`, README, session checkpoint, architecture and relevant project docs before changing anything.
3. Inspect the actual default branch, current commit, open PRs, relevant CI runs, and target files.
4. Record constraints, protected files/parameters, acceptance criteria, tests, rollback method, and external side effects.
5. Distinguish project facts from assumptions and stale checkpoint information.

## Proactive maintenance

For a registered project, perform relevant read-only checks at the beginning and end of substantive work. When a user requests general project maintenance, inspect health signals such as failing CI, dependency advisories where available, test gaps, stale docs, unhandled errors, build configuration, resource cleanup, and duplicated work.

Do not scan or modify all repositories merely because the GitHub account can access them. Use registered projects or repositories explicitly named for the task. An unregistered project is read-only until its instructions, checks, and protected areas are known.

## Autocorrection gate

Before repository mutation, call `assess_autonomy_action` when that MCP tool is connected. If unavailable, apply the same rules manually.

- `AUTO_ALLOW_READ_ONLY`: inspection/tests only; no repository writes.
- `AUTO_REPAIR_BRANCH`: perform only the specific bounded repair on an isolated feature branch. Run required validation and open a PR when all checks pass.
- `REQUIRE_APPROVAL`: present the exact project, target files, proposed diff, risk, rollback and validation plan; do not write until explicit approval.
- `BLOCKED`: do not proceed with the repair. Explain and resolve the missing precondition first.

The policy gate is advisory and does not execute or validate a repair by itself.

## Always protected

Never merge, deploy, delete, migrate production data, rotate secrets, change permissions, or modify production infrastructure without explicit authorization for that exact target/action.

Treat architecture, public API, dependencies, configuration, authentication, authorization, cryptography, database schemas, native runtime/engine, compiler flags, and performance/generation parameters as approval-required.

For Prox IA Local, preserve the user's standing restriction: do not change token-generation parameters, streaming behavior, benchmark settings, engine/runtime, CMake/build flags, or the saved performance profile unless the user explicitly requests that exact change.

## Verification

- Use the project's documented commands, not invented substitutes.
- Run relevant tests and the full required CI before proposing a PR.
- Inspect the complete diff for scope drift, secrets, generated artifacts, and unexpected file changes.
- A passed test command is evidence only for what it actually executed.
- Never merge or deploy automatically.
- Report exactly what changed, what passed, what failed, and what remains unverified.

## Continuity

Update the project's checkpoint after a completed implementation with exact branch, commit/PR, files changed, commands and results, outstanding blockers, and the next safe step. Do not persist secrets or unnecessary personal data.
