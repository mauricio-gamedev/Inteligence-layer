# Product Brief — Intelligence Layer

## Problem

AI-assisted project work can drift from the original request, miss edge cases, introduce regressions, or be marked complete without evidence. Repeated correction rounds make delivery less predictable.

## Product goal

Provide a quality-engineering companion that improves requirement fidelity, implementation planning, independent review, regression awareness, and evidence-based delivery.

## Two operating modes

- ChatGPT Free Mode: use a ChatGPT Project with persistent instructions and a repository playbook. No paid API calls or MCP connection required.
- Remote MCP Mode: expose deterministic tools through a Cloudflare Workers MCP endpoint for compatible clients. This is independent of direct ChatGPT Free integration.

## Core workflow

1. Formalize the request into requirements, constraints, assumptions, non-goals, and acceptance criteria; run a deterministic quality pass for vague wording, verifiability, coverage, duplicates, and possible contradictions.
2. Map implementation steps to requirement IDs.
3. Block plans that omit must requirements or contain invalid references.
4. Inspect repository architecture and affected call sites before editing.
5. Implement the smallest coherent change on a feature branch.
6. Review risks, compatibility, security, performance, and regression paths; inspect untrusted inputs and sensitive sinks such as SQL, shell commands, HTML insertion, outbound requests, filesystem paths, redirects, and secret generation.
7. Run tests and CI; capture actual evidence.
8. Block completion until every required criterion has passing evidence.
9. Store reusable lessons only when persistence is configured and content is safe.

## MVP scope

- Structured project contracts and requirement-to-plan traceability.
- Bilingual deterministic requirement-quality analysis with explicit heuristic limitations.
- Rule-based scanning of added diff lines with new-file line locations.
- Advanced source/sink risk heuristics for selected injection, redirect, file-access, and cryptographic misuse patterns, with verification guidance.
- Changed-path impact classification for dependencies, database schema, authentication/security, APIs, CI/deployment, native platform configuration, and tests.
- Evidence-based delivery gate.
- Duplicate and unknown verification-result detection.
- D1 technical memory with a versioned SQL migration, local persistence integration tests, and safe exact-ID single-record deletion.
- Private bearer-token gate with token-rotation support, exact Origin allowlisting, CORS preflight restrictions, response security headers, and a declared request-size guard.
- Prepared deployment workflow with a D1 migration step and Cloudflare Worker secret upload.
- ChatGPT Free Project instruction pack.
- MCP Streamable HTTP endpoint and GitHub Actions CI.

## Non-goals

- Altering model weights, hidden reasoning, or native intelligence.
- Guaranteeing that the host assistant always invokes tools.
- OAuth 2.1 multi-user authorization in the current version.
- Paid model-to-model review by default.
- Automatic repository merge or deployment without the required main-branch workflow and deployment credentials.
- Treating static scans as proof of correctness or security.

## Success criteria

- Every must requirement is traceable to implementation steps.
- Duplicate plan step IDs and unknown references block readiness.
- Required acceptance criteria pass only with concrete evidence.
- Duplicate or unknown result records block delivery verification.
- CI checks pass and test evidence is reproducible.
- No secrets are committed or stored in technical lessons.
- Free Mode is usable without subscription, API key, or external model cost.
