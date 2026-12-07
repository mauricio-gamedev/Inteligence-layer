const PRIORITY_RANK = { must: 3, should: 2, could: 1 };

function uniqueById(items, label) {
  const seen = new Set();
  const duplicates = [];
  for (const item of items) {
    if (seen.has(item.id)) duplicates.push(item.id);
    seen.add(item.id);
  }
  if (duplicates.length) {
    throw new Error(label + " contains duplicate IDs: " + [...new Set(duplicates)].join(", "));
  }
}

export function createProjectContract(input) {
  if (!input?.projectName?.trim()) throw new Error("projectName must not be empty.");
  if (!input?.goal?.trim()) throw new Error("goal must not be empty.");
  if (!Array.isArray(input.requirements) || input.requirements.length === 0) {
    throw new Error("At least one requirement is required.");
  }
  if (!Array.isArray(input.acceptanceCriteria) || input.acceptanceCriteria.length === 0) {
    throw new Error("At least one acceptance criterion is required.");
  }

  const requirements = [...input.requirements]
    .map((item) => ({
      id: item.id.trim(),
      statement: item.statement.trim(),
      priority: item.priority ?? "must",
    }))
    .sort((a, b) => PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority]);

  const criteria = [...input.acceptanceCriteria].map((item) => ({
    id: item.id.trim(),
    description: item.description.trim(),
    required: item.required !== false,
    coversRequirementIds: [...new Set(item.coversRequirementIds ?? [])],
  }));

  if (requirements.some((item) => !item.id || !item.statement)) {
    throw new Error("Every requirement must have a non-empty ID and statement.");
  }
  if (requirements.some((item) => !Object.hasOwn(PRIORITY_RANK, item.priority))) {
    throw new Error("Requirement priority must be must, should, or could.");
  }
  if (criteria.some((item) => !item.id || !item.description)) {
    throw new Error("Every acceptance criterion must have a non-empty ID and description.");
  }
  uniqueById(requirements, "requirements");
  uniqueById(criteria, "acceptance criteria");

  const requirementIds = new Set(requirements.map((item) => item.id));
  const invalidReferences = [];
  for (const criterion of criteria) {
    for (const requirementId of criterion.coversRequirementIds) {
      if (!requirementIds.has(requirementId)) {
        invalidReferences.push({ criterionId: criterion.id, requirementId });
      }
    }
  }

  const coveredRequirementIds = new Set(
    criteria.flatMap((criterion) => criterion.coversRequirementIds),
  );
  const unmappedRequirements = requirements
    .filter((requirement) => !coveredRequirementIds.has(requirement.id))
    .map((requirement) => ({ id: requirement.id, priority: requirement.priority }));

  const contract = {
    projectName: input.projectName.trim(),
    goal: input.goal.trim(),
    requirements,
    constraints: (input.constraints ?? []).map((value) => value.trim()).filter(Boolean),
    outOfScope: (input.outOfScope ?? []).map((value) => value.trim()).filter(Boolean),
    assumptions: (input.assumptions ?? []).map((value) => value.trim()).filter(Boolean),
    acceptanceCriteria: criteria,
  };

  const integrity = {
    valid: invalidReferences.length === 0,
    invalidReferences,
    unmappedRequirements,
    hasRequiredAcceptanceCriteria: criteria.some((criterion) => criterion.required),
  };

  return {
    contract,
    integrity,
    readiness: integrity.valid && unmappedRequirements.length === 0 && integrity.hasRequiredAcceptanceCriteria
      ? "READY_FOR_PLAN"
      : "NEEDS_REQUIREMENT_REFINEMENT",
  };
}

export function auditImplementationPlan(contract, planSteps) {
  const requirements = contract.requirements ?? [];
  const requirementIds = new Set(requirements.map((item) => item.id));
  const covered = new Set();
  const invalidReferences = [];
  const seenStepIds = new Set();
  const duplicateStepIds = [];

  for (const step of planSteps ?? []) {
    if (seenStepIds.has(step.id)) duplicateStepIds.push(step.id);
    seenStepIds.add(step.id);
    for (const requirementId of step.coversRequirementIds ?? []) {
      if (!requirementIds.has(requirementId)) {
        invalidReferences.push({ stepId: step.id, requirementId });
      } else {
        covered.add(requirementId);
      }
    }
  }

  const uncoveredRequirements = requirements
    .filter((requirement) => !covered.has(requirement.id))
    .map((requirement) => ({ id: requirement.id, priority: requirement.priority }));
  const uncoveredMustHave = uncoveredRequirements.filter((item) => item.priority === "must");
  const planIsStructurallyBlocked = uncoveredMustHave.length > 0
    || invalidReferences.length > 0
    || duplicateStepIds.length > 0
    || (planSteps?.length ?? 0) === 0;

  const status = planIsStructurallyBlocked
    ? "BLOCKED"
    : uncoveredRequirements.length > 0
      ? "NEEDS_SCOPE_CONFIRMATION"
      : "READY_FOR_IMPLEMENTATION";

  const warnings = [];
  if ((planSteps?.length ?? 0) === 0) warnings.push("No implementation plan steps were supplied.");
  if (uncoveredRequirements.length > 0 && uncoveredMustHave.length === 0) {
    warnings.push("Some should/could requirements are not covered. Confirm whether they are intentionally deferred before implementation.");
  }

  return {
    status,
    totalRequirements: requirements.length,
    coveredRequirements: covered.size,
    uncoveredRequirements,
    uncoveredMustHave,
    invalidReferences,
    duplicateStepIds: [...new Set(duplicateStepIds)],
    planStepCount: planSteps?.length ?? 0,
    warnings,
  };
}

const DIFF_RULES = [
  {
    id: "possible-secret",
    category: "security",
    severity: "critical",
    title: "Possible hard-coded credential",
    pattern: /(?:api[_-]?key|access[_-]?token|client[_-]?secret|password)\\s*[:=]\\s*["'][^"']{8,}["']/i,
    guidance: "Check whether the added line contains a real credential. Redact and rotate it if exposed; move secrets to a secret manager.",
  },
  {
    id: "tls-verification-disabled",
    category: "security",
    severity: "high",
    title: "TLS certificate verification may be disabled",
    pattern: /(?:rejectUnauthorized\\s*:\\s*false|verify\\s*=\\s*False|trustAll(?:Certs|Certificates)?\\s*[:=]\\s*true)/i,
    guidance: "Confirm this does not disable certificate validation in a production path.",
  },
  {
    id: "wildcard-cors",
    category: "security",
    severity: "high",
    title: "Wildcard CORS policy may be too permissive",
    pattern: /(?:origin|allow-origin)\\s*[:=]\\s*["']\\*["']/i,
    guidance: "Restrict browser origins to exact trusted hosts and validate Host/Origin headers.",
  },
  {
    id: "dynamic-code-execution",
    category: "security",
    severity: "high",
    title: "Dynamic code execution detected",
    pattern: /\\beval\\s*\\(|\\bnew\\s+Function\\s*\\(/i,
    guidance: "Avoid evaluating dynamically constructed code. Replace it with explicit dispatch or safe parsing.",
  },
  {
    id: "destructive-database-operation",
    category: "data-integrity",
    severity: "high",
    title: "Potentially destructive database operation",
    pattern: /\\b(?:DROP\\s+(?:TABLE|COLUMN|DATABASE)|TRUNCATE\\s+TABLE)\\b/i,
    guidance: "Verify migration ordering, backups, data-retention requirements, and rollback strategy before applying.",
  },
  {
    id: "sensitive-debug-log",
    category: "security",
    severity: "high",
    title: "Potentially sensitive value written to a log",
    pattern: /\\b(?:console|logger)\\.(?:log|debug|info|warn)\\s*\\([^\\n]*(?:password|token|secret|authorization|cookie)\\b/i,
    guidance: "Do not log credentials, session tokens, cookies, or authorization headers. Redact values at the source.",
  },
  {
    id: "empty-catch",
    category: "reliability",
    severity: "medium",
    title: "Empty exception handler detected",
    pattern: /catch\\s*\\([^)]*\\)\\s*\\{\\s*\\}/i,
    guidance: "Avoid silently swallowing failures. Handle, report, or rethrow the error deliberately.",
  },
  {
    id: "skipped-tests",
    category: "testing",
    severity: "medium",
    title: "Tests may have been skipped or disabled",
    pattern: /(?:describe|it|test)\\.skip\\s*\\(|@Disabled\\b|\\bpytest\\.mark\\.skip\\b/i,
    guidance: "Confirm skipped tests are intentional and equivalent coverage exists.",
  },
  {
    id: "unfinished-marker",
    category: "maintainability",
    severity: "low",
    title: "Unfinished implementation marker detected",
    pattern: /\\b(?:TODO|FIXME|NOT_IMPLEMENTED|PLACEHOLDER)\\b/i,
    guidance: "Confirm the marker is not in a required production path before declaring the change complete.",
  },
];

function extractScannableLines(diffText) {
  const lines = String(diffText ?? "").split(/\\r?\\n/);
  const hasUnifiedHunks = lines.some((line) => line.startsWith("@@ "));
  if (!hasUnifiedHunks) {
    return {
      mode: "plain-text",
      lines: lines.map((content, index) => ({ lineNumber: index + 1, content })),
    };
  }

  const scannable = [];
  let newLineNumber = 1;
  for (const line of lines) {
    const hunk = line.match(/^@@ .* \\+(\\d+)(?:,\\d+)? @@/);
    if (hunk) {
      newLineNumber = Number(hunk[1]);
      continue;
    }
    if (line.startsWith("+++") || line.startsWith("---") || line.startsWith("\\\\")) continue;
    if (line.startsWith("+")) {
      scannable.push({ lineNumber: newLineNumber, content: line.slice(1) });
      newLineNumber += 1;
    } else if (line.startsWith(" ")) {
      newLineNumber += 1;
    }
  }

  return { mode: "unified-diff-added-lines", lines: scannable };
}

export function scanDiff(diffText) {
  const text = String(diffText ?? "");
  const extracted = extractScannableLines(text);
  const findings = DIFF_RULES.flatMap((rule) => {
    const lineNumbers = extracted.lines
      .filter((line) => rule.pattern.test(line.content))
      .map((line) => line.lineNumber);
    if (lineNumbers.length === 0) return [];
    return [{
      id: rule.id,
      category: rule.category,
      severity: rule.severity,
      title: rule.title,
      lineNumbers: [...new Set(lineNumbers)].slice(0, 10),
      additionalMatches: Math.max(0, new Set(lineNumbers).size - 10),
      guidance: rule.guidance,
    }];
  });

  const severityCounts = { critical: 0, high: 0, medium: 0, low: 0 };
  for (const finding of findings) severityCounts[finding.severity] += 1;

  return {
    scannedCharacters: text.length,
    scannedLines: extracted.lines.length,
    scanMode: extracted.mode,
    rulesApplied: DIFF_RULES.length,
    severityCounts,
    findings,
    note: "Rule-based signals only. Unified diffs scan added lines, not removed lines. Line numbers refer to the new file. A finding is not proof of a defect, and no finding does not prove the diff is safe.",
  };
}

function analyzeChangedFileImpact(changedFiles) {
  const normalized = (changedFiles ?? []).map((file) => String(file).replaceAll("\\\\", "/"));
  const groups = [
    {
      id: "dependencies",
      label: "Dependencies and build graph",
      pattern: /(?:^|\\/)(?:package\\.json|package-lock\\.json|pnpm-lock\\.yaml|yarn\\.lock|build\\.gradle(?:\\.kts)?|settings\\.gradle(?:\\.kts)?|pom\\.xml|Cargo\\.toml|Cargo\\.lock|pubspec\\.yaml)$/i,
      review: "Check version compatibility, transitive changes, lockfile consistency, and reproducible installation.",
    },
    {
      id: "database-schema",
      label: "Database schema and persisted data",
      pattern: /(?:^|\\/)(?:migrations?|schema|database|db)(?:\\/|$)|\\.(?:sql|prisma)$/i,
      review: "Check migration order, existing-user data, destructive operations, indexes, and rollback compatibility.",
    },
    {
      id: "authentication-security",
      label: "Authentication and security boundary",
      pattern: /(?:^|\\/)(?:auth|security|crypto|permissions?)(?:\\/|$)|(?:auth|oauth|token|session|security|permission)|AndroidManifest\\.xml/i,
      review: "Check identity validation, least privilege, token/session lifecycle, secret handling, and authorization on every entry point.",
    },
    {
      id: "api-contracts",
      label: "API and integration contracts",
      pattern: /(?:^|\\/)(?:routes?|controllers?|api|openapi|proto|graphql)(?:\\/|$)|(?:openapi|swagger)\\.(?:json|ya?ml)$/i,
      review: "Check backward compatibility, validation, error shapes, pagination, and client/server version skew.",
    },
    {
      id: "ci-deployment",
      label: "Build, CI, and deployment pipeline",
      pattern: /(?:^|\\/)\\.github\\/workflows\\/|(?:^|\\/)(?:Dockerfile|docker-compose\\.ya?ml|wrangler\\.jsonc?|terraform\\.tf|fly\\.toml)$/i,
      review: "Check secret exposure, permissions, environment differences, release ordering, and rollback behavior.",
    },
    {
      id: "platform-native",
      label: "Native platform configuration",
      pattern: /(?:^|\\/)(?:AndroidManifest\\.xml|Info\\.plist|Podfile|Package\\.swift|proguard-rules\\.pro|gradle\\.properties)$/i,
      review: "Check OS/API compatibility, permissions, signing, install-over update behavior, and platform-specific regressions.",
    },
    {
      id: "tests",
      label: "Automated test coverage",
      pattern: /(?:^|\\/)(?:tests?|__tests__|spec)(?:\\/|\\.)|(?:\\.|_)(?:test|spec)\\.[^.]+$/i,
      review: "Confirm tests cover the changed behavior, failure paths, and nearby regressions; verify they actually execute in CI.",
    },
  ];

  const impacts = groups.flatMap((group) => {
    const matches = normalized.filter((file) => group.pattern.test(file));
    return matches.length ? [{
      id: group.id,
      area: group.label,
      files: matches,
      review: group.review,
    }] : [];
  });

  return {
    areas: impacts,
    unclassifiedFiles: normalized.filter((file) => !groups.some((group) => group.pattern.test(file))),
    note: "File-path heuristics identify areas that deserve review; they do not prove runtime impact or replace call-site inspection.",
  };
}

export function reviewImplementationChange({ contract, changedFiles, implementationSummary, diffText, testsRun }) {
  const scan = scanDiff(diffText);
  const impactAnalysis = analyzeChangedFileImpact(changedFiles);
  const criteria = contract?.acceptanceCriteria ?? [];
  const checklist = [
    {
      id: "requirement-traceability",
      item: "Every changed behavior maps to an explicit requirement and acceptance criterion.",
      evidenceNeeded: "Requirement IDs and the relevant changed files.",
    },
    {
      id: "regression-impact",
      item: "Existing behavior and adjacent flows were checked for regressions.",
      evidenceNeeded: "Impact analysis plus regression test results.",
    },
    {
      id: "failure-paths",
      item: "Loading, empty, error, cancellation, and retry states are handled where applicable.",
      evidenceNeeded: "Relevant code paths and test cases.",
    },
    {
      id: "security-and-secrets",
      item: "No credentials, unsafe trust settings, or overly broad access policies were introduced.",
      evidenceNeeded: "Diff inspection and secret scan.",
    },
    {
      id: "performance-and-resources",
      item: "The change does not introduce avoidable blocking work, leaks, or unbounded resource use.",
      evidenceNeeded: "Relevant profiling, resource analysis, or bounded-loop reasoning.",
    },
    {
      id: "test-evidence",
      item: "Tests were executed against the changed behavior, not merely added.",
      evidenceNeeded: "Exact command, environment, and pass/fail output.",
    },
  ];

  const mandatoryCriteria = criteria.filter((criterion) => criterion.required !== false);
  return {
    changedFiles: changedFiles ?? [],
    implementationSummary: implementationSummary ?? "Not supplied.",
    acceptanceCriteriaToVerify: mandatoryCriteria.map((criterion) => ({ id: criterion.id, description: criterion.description })),
    testsRun: testsRun ?? [],
    staticScan: scan,
    impactAnalysis,
    reviewChecklist: checklist,
    reviewStatus: scan.findings.some((finding) => finding.severity === "critical" || finding.severity === "high")
      ? "REQUIRES_HIGH_PRIORITY_REVIEW"
      : "REVIEW_REQUIRED",
    limitation: "This tool does not compile or execute the project and does not independently understand an entire repository. Supply the relevant diff and actual test evidence; use a separate code review for semantic correctness.",
  };
}

export function verifyDelivery(contract, results) {
  const allCriteria = contract.acceptanceCriteria ?? [];
  const requiredCriteria = allCriteria.filter((criterion) => criterion.required !== false);
  const resultById = new Map();
  const resultCounts = new Map();

  for (const item of results ?? []) {
    resultCounts.set(item.criterionId, (resultCounts.get(item.criterionId) ?? 0) + 1);
    if (!resultById.has(item.criterionId)) resultById.set(item.criterionId, item);
  }

  const duplicateResults = [...resultCounts.entries()]
    .filter(([, count]) => count > 1)
    .map(([criterionId, count]) => ({ criterionId, count }));
  const duplicateIds = new Set(duplicateResults.map((item) => item.criterionId));

  const unknownResults = (results ?? [])
    .filter((item) => !allCriteria.some((criterion) => criterion.id === item.criterionId))
    .map((item) => item.criterionId);

  const evaluated = requiredCriteria.map((criterion) => {
    const item = resultById.get(criterion.id);
    const hasEvidence = typeof item?.evidence === "string" && item.evidence.trim().length > 0;
    let status = "NOT_VERIFIED";

    if (duplicateIds.has(criterion.id)) status = "AMBIGUOUS_DUPLICATE_RESULTS";
    else if (!item) status = "MISSING";
    else if (item.status === "failed") status = "FAILED";
    else if (item.status === "passed" && hasEvidence) status = "PASSED_WITH_EVIDENCE";
    else if (item.status === "passed") status = "UNSUBSTANTIATED";

    return {
      criterionId: criterion.id,
      description: criterion.description,
      status,
      evidence: hasEvidence ? item.evidence.trim() : null,
      notes: item?.notes ?? null,
    };
  });

  const failed = evaluated.filter((item) => item.status === "FAILED");
  const incomplete = evaluated.filter((item) => item.status !== "PASSED_WITH_EVIDENCE" && item.status !== "FAILED");
  let decision = "PASS";
  if (requiredCriteria.length === 0) decision = "BLOCKED";
  else if (failed.length > 0) decision = "FAIL";
  else if (incomplete.length > 0 || unknownResults.length > 0 || duplicateResults.length > 0) decision = "BLOCKED";

  return {
    decision,
    requiredCriteria: requiredCriteria.length,
    passedWithEvidence: evaluated.filter((item) => item.status === "PASSED_WITH_EVIDENCE").length,
    failed: failed.length,
    incomplete: incomplete.length,
    unknownResults: [...new Set(unknownResults)],
    duplicateResults,
    criteria: evaluated,
    statement: decision === "PASS"
      ? "All required acceptance criteria have a passing result with evidence. Ready for user review; this is not an automatic merge approval."
      : decision === "FAIL"
        ? "At least one required acceptance criterion failed. Do not mark the delivery complete."
        : requiredCriteria.length === 0
          ? "No required acceptance criteria exist. Define at least one required criterion before completion."
          : "The delivery is not verified. Missing results, duplicate or unknown criterion results, non-run checks, or missing evidence must be resolved before completion.",
  };
}

const SENSITIVE_LESSON_PATTERNS = [
  { id: "openai-api-key", pattern: /\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}\b/i },
  { id: "github-token", pattern: /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/i },
  { id: "aws-access-key", pattern: /\bAKIA[0-9A-Z]{16}\b/ },
  { id: "private-key", pattern: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  { id: "bearer-token", pattern: /\bBearer\s+[A-Za-z0-9._~+/=-]{20,}\b/i },
  { id: "credential-assignment", pattern: /\b(?:api[_-]?key|access[_-]?token|client[_-]?secret|password)\s*[:=]\s*["']?[^\s"' ,;]{12,}/i },
];

export function inspectTechnicalLesson(input) {
  const candidate = [
    input?.lesson,
    input?.triggerContext,
    input?.preventiveAction,
    ...(input?.tags ?? []),
  ].filter((value) => typeof value === "string").join("\\n");

  const detectedPatterns = SENSITIVE_LESSON_PATTERNS
    .filter((item) => item.pattern.test(candidate))
    .map((item) => item.id);

  return {
    safeToStore: detectedPatterns.length === 0,
    detectedPatterns,
    message: detectedPatterns.length === 0
      ? "No known credential pattern was detected. This does not guarantee the text contains no sensitive information."
      : "Potential credentials detected. The lesson was blocked and must be redacted before storage.",
  };
}
