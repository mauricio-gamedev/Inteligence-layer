# Intelligence Layer — Operating Playbook

Use this playbook with the ChatGPT Project instructions. It applies even when no custom MCP connection is available.

## 1. Project contract
Before non-trivial implementation, create a contract containing the project name and goal; stable requirement IDs and priorities; constraints; explicit non-goals; assumptions and unknowns; and acceptance criteria mapped to requirement IDs. Do not convert assumptions into requirements or silently weaken the user's request. Before implementation, inspect the goal, requirements, and acceptance criteria for subjective terms (for example, fast, easy, secure, stable, rápido, fácil), missing observable outcomes, missing requirement links, duplicates, and explicit contradictions. Ask focused clarification questions or record the remaining uncertainty; do not treat a phrase scan as semantic proof.

## 2. Requirement coverage
Every implementation step references one or more requirement IDs. Every must requirement needs a planned step. Invalid IDs block the plan. Should and could items must be planned or explicitly deferred with a reason. An uncovered must requirement is BLOCKED; uncovered should/could items require scope confirmation.

## 3. Repository reconnaissance
Inspect the root, Git state, README, AGENTS.md, session checkpoint, relevant source, tests, build configuration, manifests, lockfiles, CI, and affected call sites. Never claim to have inspected a file that was not read. If access is incomplete, state the limitation and narrow the scope.

## 4. Change design
Before editing, identify files to change and why, affected data/control flow, compatibility and migration concerns, failure paths, regression risks, security/privacy concerns, performance/resource costs, and the tests that will prove the behavior. Prefer the smallest coherent patch and avoid unrelated refactoring.

## 5. Independent review checklist
- Fidelity: does each behavior satisfy the original requirement?
- Correctness: are state transitions, data transformations, and edge cases correct?
- Compatibility: do runtime, OS, API, and dependency versions match documented support?
- Regression: could adjacent flows, existing data, or update/install behavior break?
- Reliability: are errors, cancellation, retry, and cleanup safe?
- Security: are secrets absent, inputs validated, and permissions scoped? Trace untrusted inputs to SQL execution, shell APIs, DOM HTML sinks, outbound requests, filesystem paths, redirects, and secret generation; inspect surrounding code rather than relying on same-line scan results.
- Performance: is work bounded, with no avoidable blocking or leaks?
- Maintainability: are architecture, tests, and docs consistent?

Static checks are signals, not proof. A clean scan does not prove correctness or security. Review the entire relevant call path, validation and encoding boundaries, authorization, parameter binding, and tests; line-based source/sink heuristics may miss multi-line flows.

## 6. Evidence-based delivery gate
For every required criterion record its ID, status (passed/failed/not_run), exact command and environment, actual output or reproducible observation, and relevant file or commit. PASS means all required criteria have passing evidence. BLOCKED means evidence is missing or checks were not run. FAIL means a required criterion demonstrably failed. Tests merely written do not count as executed.

## 7. Git workflow
Inspect main and the working tree; create a feature or fix branch; implement and test there; inspect the full diff; update docs and checkpoint; wait for CI; fix failures; open a PR with evidence and risks. Never merge or deploy without explicit user approval. For a truly empty repository, a minimal bootstrap commit may be needed before creating the first feature branch; keep substantive changes on the branch.

## 8. Technical memory
Record only reusable lessons: category, factual lesson, trigger context, preventative action, and searchable tags. Never store API keys, passwords, access tokens, or sensitive personal information.

## 9. MCP tools
When the custom MCP server is actually connected, prefer assess_project_readiness to run the contract, quality, plan, optional diff-review, and optional evidence gates in one staged assessment. Use the individual create_project_contract, analyze_requirement_quality, audit_implementation_plan, review_implementation_change, verify_delivery, record_technical_lesson, search_technical_lessons, and delete_technical_lesson tools when focused checks or memory operations are more appropriate. Delete only an explicitly selected lesson by its exact record ID; never use deletion as a bulk cleanup shortcut. Tool output is advisory and does not replace source inspection, official documentation, test execution, or human approval. If unavailable, perform the process manually and never claim a tool was called.
