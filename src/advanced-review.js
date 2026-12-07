import { extractScannableLines } from "./diff-utils.js";

const UNTRUSTED_INPUT = /(?:\breq\s*\.\s*(?:body|query|params|headers)\b|\brequest\s*\.\s*(?:body|query|params|headers)\b|\bparams\s*\.\s*[A-Za-z_$][\w$]*|\bsearchParams\s*\.\s*get\s*\(|\bURLSearchParams\b|\blocation\s*\.\s*(?:search|hash)\b|\b(?:event|message)\s*\.\s*data\b|\binput\s*\.\s*value\b|\bformData\s*\.\s*get\s*\()/i;

const ADVANCED_RULES = [
  {
    id: "possible-sql-injection",
    category: "injection",
    severity: "high",
    pattern: /\b(?:query|execute|execSQL|raw)\s*\(\s*(?:"[^"\n]*\b(?:SELECT|INSERT|UPDATE|DELETE|WHERE)\b[^"\n]*"\s*\+|\x27[^\x27\n]*\b(?:SELECT|INSERT|UPDATE|DELETE|WHERE)\b[^\x27\n]*\x27\s*\+|`[^`\n]*\b(?:SELECT|INSERT|UPDATE|DELETE|WHERE)\b[^`\n]*\$\{)/i,
    guidance: "Use parameterized queries or prepared statements. Keep SQL structure fixed and pass user values through bound parameters.",
    verification: "Add a test with quote characters and SQL metacharacters in the supplied value; verify it is treated only as data.",
  },
  {
    id: "possible-shell-command-injection",
    category: "command-execution",
    severity: "high",
    pattern: /\b(?:exec|execSync|system|popen)\s*\(\s*(?:"[^"\n]*"\s*\+|\x27[^\x27\n]*\x27\s*\+|`[^`\n]*\$\{)/i,
    guidance: "Avoid building shell command strings from variables. Prefer an API that accepts an executable and a separate argument array; validate each argument.",
    verification: "Test metacharacters, whitespace, quotes, and command separators in every externally influenced argument.",
  },
  {
    id: "possible-dom-xss",
    category: "cross-site-scripting",
    severity: "medium",
    pattern: /(?:\.innerHTML\s*=|\.outerHTML\s*=|\.insertAdjacentHTML\s*\()/i,
    guidance: "Prefer textContent or safe DOM construction. If HTML is required, sanitize with a maintained allowlist-based sanitizer and validate the trust boundary.",
    verification: "Test HTML/script-like payloads from untrusted sources and verify they render as text or sanitized markup, never executable content.",
    elevateWhenUntrusted: true,
  },
  {
    id: "possible-ssrf",
    category: "server-side-request-forgery",
    severity: "high",
    pattern: /\b(?:fetch|axios\.(?:get|post|put|delete|request)|https?\.request|got\.(?:get|post)|request)\s*\(/i,
    guidance: "Do not fetch arbitrary user-supplied destinations. Parse and validate URLs, restrict schemes and destinations, and enforce an egress allowlist where applicable.",
    verification: "Test loopback, private-network, link-local, alternate schemes, redirects, and DNS-rebinding-sensitive destinations under the application's actual network policy.",
    requireUntrusted: true,
  },
  {
    id: "possible-path-traversal",
    category: "file-access",
    severity: "high",
    pattern: /\b(?:readFile|readFileSync|createReadStream|writeFile|writeFileSync|unlink|unlinkSync)\s*\([^\n]*(?:path\.(?:join|resolve)|resolve\s*\()/i,
    guidance: "Resolve paths against a fixed trusted root, normalize them, and verify the final path remains inside that root before file access.",
    verification: "Test ../ segments, encoded separators, absolute paths, alternate separators, and symlink behavior.",
    requireUntrusted: true,
  },
  {
    id: "possible-open-redirect",
    category: "redirect",
    severity: "high",
    pattern: /(?:\.redirect\s*\(|\bLocation\s*[:=])/i,
    guidance: "Allow only relative destinations or exact allowlisted origins. Do not trust a redirect target supplied directly by a request.",
    verification: "Test external origins, protocol-relative URLs, javascript: URLs, and encoded redirect parameters.",
    requireUntrusted: true,
  },
  {
    id: "weak-randomness-for-secret",
    category: "cryptography",
    severity: "high",
    pattern: /\bMath\s*\.\s*random\s*\(\)/i,
    guidance: "Use a cryptographically secure random source for tokens, session identifiers, reset links, nonces, and secrets.",
    verification: "Confirm secrets use a cryptographic API such as crypto.getRandomValues, randomBytes, or a vetted token generator.",
    requireSecretContext: true,
  },
];

function findingForRule(rule, lines) {
  const matching = lines.filter((line) => {
    if (!rule.pattern.test(line.content)) return false;
    if (rule.requireUntrusted && !UNTRUSTED_INPUT.test(line.content)) return false;
    if (rule.requireSecretContext && /\b[\w$]*(?:token|secret|password|session|nonce|reset|otp|credential)[\w$]*\b/i.test(line.content) ) return false;
    return true;
  });
  if (matching.length === 0) return null;

  const severity = rule.elevateWhenUntrusted && matching.some((line) => UNTRUSTED_INPUT.test(line.content))
    ? "high"
    : rule.severity;
  const lineNumbers = [...new Set(matching.map((line) => line.lineNumber))];

  return {
    id: rule.id,
    category: rule.category,
    severity,
    confidence: "heuristic",
    lineNumbers: lineNumbers.slice(0, 10),
    additionalMatches: Math.max(0, lineNumbers.length - 10),
    guidance: rule.guidance,
    verification: rule.verification,
  };
}

export function analyzeAdvancedChangeRisks(diffText) {
  const extracted = extractScannableLines(diffText);
  const findings = ADVANCED_RULES
    .map((rule) => findingForRule(rule, extracted.lines))
    .filter(Boolean);

  const severityCounts = { critical: 0, high: 0, medium: 0, low: 0 };
  for (const finding of findings) severityCounts[finding.severity] += 1;

  const verificationChecklist = findings.map((finding) => ({
    findingId: finding.id,
    lineNumbers: finding.lineNumbers,
    check: finding.verification,
  }));

  return {
    scanMode: extracted.mode,
    rulesApplied: ADVANCED_RULES.length,
    severityCounts,
    findings,
    verificationChecklist,
    note: "Heuristic source/sink pattern checks only. They inspect added diff lines individually and do not perform AST parsing, interprocedural data-flow analysis, framework-aware authorization checks, or runtime validation. Multi-line flows may be missed; safe code may be flagged. Review surrounding code and tests before deciding.",
  };
}
