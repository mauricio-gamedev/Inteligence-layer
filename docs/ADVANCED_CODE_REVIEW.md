# Advanced Code Review

The existing \`review_implementation_change\` tool now includes an advanced rule-based risk pass in addition to its original static scan, changed-path impact classification, and review checklist.

## Added risk signals

| Finding ID | Risk area | Signal | Recommended verification |
|---|---|---|---|
| \`possible-sql-injection\` | SQL injection | SQL text appears dynamically concatenated or interpolated into a query/execute call. | Use parameterized queries; test quotes and SQL metacharacters as data. |
| \`possible-shell-command-injection\` | Command injection | A shell command string is assembled dynamically for exec/system-style APIs. | Test separators and metacharacters; prefer argument-array process APIs. |
| \`possible-dom-xss\` | DOM-based XSS | \`innerHTML\`, \`outerHTML\`, or \`insertAdjacentHTML\` is used; a same-line untrusted source elevates severity. | Prefer \`textContent\` or safe DOM construction; test untrusted HTML payloads. |
| \`possible-ssrf\` | Server-side request forgery | An outbound request API receives a same-line request-controlled destination. | Test loopback, private/link-local IPs, redirects, schemes, and DNS behavior against the app's egress policy. |
| \`possible-path-traversal\` | File access | File access uses a joined/resolved path containing same-line request-controlled input. | Test traversal segments, encoded separators, absolute paths, alternate separators, and symlinks. |
| \`possible-open-redirect\` | Redirect abuse | A redirect target is sourced directly from same-line request input. | Test external origins, protocol-relative URLs, alternate schemes, and encoded values. |
| \`weak-randomness-for-secret\` | Cryptography | \`Math.random()\` appears in a same-line token, password, session, nonce, reset, OTP, or credential context. | Use a cryptographically secure random source and verify generated values are not predictable. |

## Output

Each advanced finding returns a stable ID, category, severity, heuristic confidence label, new-file line numbers, guidance, and a targeted verification scenario. The review summary also returns severity counts and a verification checklist. High/critical findings from either scan raise \`reviewStatus\` to \`REQUIRES_HIGH_PRIORITY_REVIEW\`.

## Important limitations

- These are source/sink phrase patterns, not a compiler or security proof.
- Rules inspect each added diff line individually. Multi-line flows, aliases, wrappers, framework abstractions, and interprocedural taint paths may be missed.
- A risky-looking call can be safe after validation elsewhere, and safe code can still be flagged.
- No rule proves authorization is present or absent; endpoint context and access-control policy must be reviewed separately.
- The scanner does not execute tests, inspect dependencies for known CVEs, build an AST, or run a full SAST/DAST engine.
- Review surrounding source, callers, validation, framework behavior, and tests before accepting or dismissing a finding.

## Recommended review order

1. Read the full diff and identify each changed trust boundary.
2. Run \`review_implementation_change\` with the complete unified diff and changed file list.
3. Resolve or explicitly disposition every high/critical signal.
4. Inspect surrounding code for validation, authorization, output encoding, parameter binding, and safe resource boundaries.
5. Add tests based on the returned verification scenarios and execute them.
6. Run the full CI and retain evidence before delivery.
