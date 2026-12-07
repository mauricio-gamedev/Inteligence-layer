# Engineering Rules

## Mission
Build a free-first quality-engineering companion with a ChatGPT Project instruction pack and an optional remote MCP server. Improve requirement fidelity, independent checks, evidence-based validation, and reusable technical lessons.

## Non-negotiable rules
- Do not claim this project changes a host model's weights, hidden reasoning, or native intelligence.
- Preserve the user's explicit requirements. Do not silently replace them with assumptions.
- Label verified facts, assumptions, unknowns, and risks separately.
- Never mark a delivery as passed without evidence for every required acceptance criterion.
- Never store API keys, passwords, access tokens, private user data, or sensitive personal data in lessons or logs.
- Fail closed when the MCP access token is missing or invalid.
- Do not expose an unauthenticated production MCP endpoint.
- Keep tools stateless per request; persist durable memory only through configured bindings.
- Prefer deterministic checks before optional model-based review.
- Do not add external model calls or billable API usage without explicit approval.
- Keep ChatGPT Free Mode functional without custom GPT creation, MCP connection, or an OpenAI API key.
- Never claim a custom MCP server is connected to a personal ChatGPT Free account.

## Development workflow
1. Read docs/SESSION_CHECKPOINT.md and relevant architecture documents.
2. Inspect the repository state before editing.
3. Work on a feature branch; do not push directly to main.
4. Make the smallest coherent change.
5. Add or update tests for behavior changes.
6. Run npm run check and inspect the full diff.
7. Update the session checkpoint with implementation status and evidence.
8. Open a pull request. Do not merge or deploy without explicit user approval.

## Quality bar
- No placeholder implementation presented as complete.
- No swallowed exceptions.
- Validate tool inputs at the boundary.
- Return machine-readable, explainable results.
- Distinguish PASS, BLOCKED, and FAIL accurately.
- Report limitations and incomplete validation honestly.
