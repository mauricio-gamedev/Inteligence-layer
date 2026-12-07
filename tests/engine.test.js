import test from "node:test";
import assert from "node:assert/strict";
import {
  auditImplementationPlan,
  createProjectContract,
  reviewImplementationChange,
  scanDiff,
  verifyDelivery,
  inspectTechnicalLesson,
} from "../src/engine.js";
import { analyzeAdvancedChangeRisks } from "../src/advanced-review.js";
import { analyzeRequirementQuality } from "../src/requirement-quality.js";

function sampleContractInput() {
  return {
    projectName: "Demo App",
    goal: "Deliver a stable app update.",
    requirements: [
      { id: "REQ-1", statement: "Keep existing settings after update.", priority: "must" },
      { id: "REQ-2", statement: "Show a clear error when save fails.", priority: "should" },
    ],
    constraints: ["Do not change the package identifier."],
    outOfScope: ["No redesign."],
    assumptions: [],
    acceptanceCriteria: [
      { id: "AC-1", description: "Settings survive an update.", required: true, coversRequirementIds: ["REQ-1"] },
      { id: "AC-2", description: "Save failure is visible.", required: true, coversRequirementIds: ["REQ-2"] },
    ],
  };
}

test("creates a valid contract when each requirement maps to a criterion", () => {
  const result = createProjectContract(sampleContractInput());
  assert.equal(result.readiness, "READY_FOR_PLAN");
  assert.equal(result.integrity.valid, true);
  assert.deepEqual(result.integrity.unmappedRequirements, []);
});

test("flags requirements that are not mapped to acceptance criteria", () => {
  const input = sampleContractInput();
  input.acceptanceCriteria = [input.acceptanceCriteria[0]];
  const result = createProjectContract(input);
  assert.equal(result.readiness, "NEEDS_REQUIREMENT_REFINEMENT");
  assert.deepEqual(result.integrity.unmappedRequirements, [{ id: "REQ-2", priority: "should" }]);
});

test("rejects duplicate requirement IDs", () => {
  const input = sampleContractInput();
  input.requirements.push({ ...input.requirements[0] });
  assert.throws(() => createProjectContract(input), /duplicate IDs/);
});

test("requires scope confirmation when a non-must requirement is uncovered", () => {
  const contract = createProjectContract(sampleContractInput()).contract;
  const result = auditImplementationPlan(contract, [
    { id: "STEP-1", description: "Persist settings.", coversRequirementIds: ["REQ-1"] },
  ]);
  assert.equal(result.status, "NEEDS_SCOPE_CONFIRMATION");
  assert.deepEqual(result.uncoveredMustHave, []);
  assert.deepEqual(result.uncoveredRequirements, [{ id: "REQ-2", priority: "should" }]);
  assert.equal(result.coveredRequirements, 1);
});

test("blocks a plan that leaves a must-have requirement uncovered", () => {
  const contract = createProjectContract(sampleContractInput()).contract;
  const result = auditImplementationPlan(contract, [
    { id: "STEP-1", description: "Handle save errors.", coversRequirementIds: ["REQ-2"] },
  ]);
  assert.equal(result.status, "BLOCKED");
  assert.deepEqual(result.uncoveredMustHave, [{ id: "REQ-1", priority: "must" }]);
});

test("blocks plan references to unknown requirement IDs", () => {
  const contract = createProjectContract(sampleContractInput()).contract;
  const result = auditImplementationPlan(contract, [
    { id: "STEP-1", description: "Implement.", coversRequirementIds: ["REQ-404"] },
  ]);
  assert.equal(result.status, "BLOCKED");
  assert.deepEqual(result.invalidReferences, [{ stepId: "STEP-1", requirementId: "REQ-404" }]);
});

test("delivery passes only when every required criterion has passing evidence", () => {
  const contract = createProjectContract(sampleContractInput()).contract;
  const result = verifyDelivery(contract, [
    { criterionId: "AC-1", status: "passed", evidence: "Update test passed on clean install." },
    { criterionId: "AC-2", status: "passed", evidence: "Save error scenario test passed." },
  ]);
  assert.equal(result.decision, "PASS");
  assert.equal(result.passedWithEvidence, 2);
});

test("delivery is blocked when a criterion has no evidence", () => {
  const contract = createProjectContract(sampleContractInput()).contract;
  const result = verifyDelivery(contract, [
    { criterionId: "AC-1", status: "passed", evidence: "Update test passed." },
    { criterionId: "AC-2", status: "passed" },
  ]);
  assert.equal(result.decision, "BLOCKED");
  assert.equal(result.incomplete, 1);
});

test("delivery fails when a required criterion explicitly failed", () => {
  const contract = createProjectContract(sampleContractInput()).contract;
  const result = verifyDelivery(contract, [
    { criterionId: "AC-1", status: "passed", evidence: "Update test passed." },
    { criterionId: "AC-2", status: "failed", evidence: "Save error scenario reproduced." },
  ]);
  assert.equal(result.decision, "FAIL");
});

test("blocks delivery when the contract contains no required acceptance criteria", () => {
  const input = sampleContractInput();
  input.acceptanceCriteria = input.acceptanceCriteria.map((criterion) => ({ ...criterion, required: false }));
  const contract = createProjectContract(input).contract;
  const result = verifyDelivery(contract, []);
  assert.equal(result.decision, "BLOCKED");
  assert.match(result.statement, /No required acceptance criteria/);
});

test("diff scanner reports selected risk patterns without claiming certainty", () => {
  const result = scanDiff('const api_key = "sk-example-secret-value";\nconst options = { rejectUnauthorized: false };');
  assert.ok(result.findings.some((finding) => finding.id === "possible-secret"));
  assert.ok(result.findings.some((finding) => finding.id === "tls-verification-disabled"));
  assert.match(result.note, /not proof of a defect/);
});

test("implementation review returns traceability and test checklist", () => {
  const contract = createProjectContract(sampleContractInput()).contract;
  const result = reviewImplementationChange({
    contract,
    changedFiles: ["src/settings.js"],
    implementationSummary: "Persist user settings.",
    diffText: "export function save() {}",
    testsRun: [{ command: "npm test", result: "passed", evidence: "12 tests passed" }],
  });
  assert.equal(result.reviewStatus, "REVIEW_REQUIRED");
  assert.ok(result.reviewChecklist.some((item) => item.id === "requirement-traceability"));
  assert.equal(result.acceptanceCriteriaToVerify.length, 2);
});

test("blocks delivery when duplicate results make a criterion ambiguous", () => {
  const contract = createProjectContract(sampleContractInput()).contract;
  const result = verifyDelivery(contract, [
    { criterionId: "AC-1", status: "passed", evidence: "Update test passed." },
    { criterionId: "AC-2", status: "passed", evidence: "Save error test passed." },
    { criterionId: "AC-2", status: "failed", evidence: "Conflicting duplicate result." },
  ]);
  assert.equal(result.decision, "BLOCKED");
  assert.deepEqual(result.duplicateResults, [{ criterionId: "AC-2", count: 2 }]);
  assert.equal(result.criteria.find((item) => item.criterionId === "AC-2").status, "AMBIGUOUS_DUPLICATE_RESULTS");
});

test("blocks delivery when result data contains an unknown criterion ID", () => {
  const contract = createProjectContract(sampleContractInput()).contract;
  const result = verifyDelivery(contract, [
    { criterionId: "AC-1", status: "passed", evidence: "Update test passed." },
    { criterionId: "AC-2", status: "passed", evidence: "Save error test passed." },
    { criterionId: "AC-404", status: "passed", evidence: "Unrelated result." },
  ]);
  assert.equal(result.decision, "BLOCKED");
  assert.deepEqual(result.unknownResults, ["AC-404"]);
});

test("rejects blank project identity and empty requirement sets", () => {
  const blankName = sampleContractInput();
  blankName.projectName = "   ";
  assert.throws(() => createProjectContract(blankName), /projectName must not be empty/);

  const noRequirements = sampleContractInput();
  noRequirements.requirements = [];
  assert.throws(() => createProjectContract(noRequirements), /At least one requirement is required/);
});

test("blocks plans with duplicate step IDs", () => {
  const contract = createProjectContract(sampleContractInput()).contract;
  const result = auditImplementationPlan(contract, [
    { id: "STEP-1", description: "Persist settings.", coversRequirementIds: ["REQ-1"] },
    { id: "STEP-1", description: "Handle save errors.", coversRequirementIds: ["REQ-2"] },
  ]);
  assert.equal(result.status, "BLOCKED");
  assert.deepEqual(result.duplicateStepIds, ["STEP-1"]);
});


test("rejects likely API keys and tokens from technical memory", () => {
  const result = inspectTechnicalLesson({
    lesson: "Never store this value: sk-proj-123456789012345678901234567890",
    triggerContext: "Incident response",
    preventiveAction: "Rotate the exposed credential",
    tags: ["security"],
  });
  assert.equal(result.safeToStore, false);
  assert.ok(result.detectedPatterns.includes("openai-api-key"));
});

test("allows technical lessons without known credential patterns", () => {
  const result = inspectTechnicalLesson({
    lesson: "The worker needs a binding before persistent storage can work.",
    triggerContext: "A deployment was tested without the database binding.",
    preventiveAction: "Validate bindings in the deployment checklist.",
    tags: ["cloudflare", "deployment"],
  });
  assert.equal(result.safeToStore, true);
  assert.deepEqual(result.detectedPatterns, []);
});


test("scans only added lines in unified diffs and returns new-file line numbers", () => {
  const diff = [
    "diff --git a/src/service.js b/src/service.js",
    "index 1111111..2222222 100644",
    "--- a/src/service.js",
    "+++ b/src/service.js",
    "@@ -1,2 +1,4 @@",
    '-const password = "removed-old-secret-value";',
    " const safe = true;",
    '+const password = "new-example-secret-value";',
    "+eval(userInput);",
    "+DROP TABLE users;",
  ].join("\n");

  const result = scanDiff(diff);
  assert.equal(result.scanMode, "unified-diff-added-lines");
  assert.ok(result.findings.some((finding) => finding.id === "possible-secret" && finding.lineNumbers.includes(2)));
  assert.ok(result.findings.some((finding) => finding.id === "dynamic-code-execution" && finding.lineNumbers.includes(3)));
  assert.ok(result.findings.some((finding) => finding.id === "destructive-database-operation" && finding.lineNumbers.includes(4)));
  assert.ok(result.findings.every((finding) => !("matchedText" in finding)));
});

test("does not report a credential that appears only in a removed diff line", () => {
  const diff = [
    "diff --git a/src/service.js b/src/service.js",
    "--- a/src/service.js",
    "+++ b/src/service.js",
    "@@ -1 +1 @@",
    '-const password = "removed-old-secret-value";',
    "+const authenticated = true;",
  ].join("\n");

  const result = scanDiff(diff);
  assert.equal(result.findings.some((finding) => finding.id === "possible-secret"), false);
});

test("implementation review identifies high-impact areas from changed file paths", () => {
  const contract = createProjectContract(sampleContractInput()).contract;
  const result = reviewImplementationChange({
    contract,
    changedFiles: [
      "package.json",
      "db/migrations/003_add_accounts.sql",
      "src/auth/session.ts",
      "src/api/routes/user.ts",
      "tests/auth.test.ts",
      ".github/workflows/ci.yml",
      "src/components/home.tsx",
    ],
    diffText: "+const unchanged = true;",
  });

  const impactIds = result.impactAnalysis.areas.map((area) => area.id);
  assert.ok(impactIds.includes("dependencies"));
  assert.ok(impactIds.includes("database-schema"));
  assert.ok(impactIds.includes("authentication-security"));
  assert.ok(impactIds.includes("api-contracts"));
  assert.ok(impactIds.includes("tests"));
  assert.ok(impactIds.includes("ci-deployment"));
  assert.deepEqual(result.impactAnalysis.unclassifiedFiles, ["src/components/home.tsx"]);
});


function sampleQualityContract() {
  return {
    projectName: "Quality Analyzer Test",
    goal: "Preserve settings and make save failures visible.",
    requirements: [
      { id: "REQ-1", statement: "Keep existing settings after update.", priority: "must" },
      { id: "REQ-2", statement: "Show an error when saving fails.", priority: "should" },
    ],
    acceptanceCriteria: [
      { id: "AC-1", description: "Settings survive an update.", required: true, coversRequirementIds: ["REQ-1"] },
      { id: "AC-2", description: "A save failure is visible.", required: true, coversRequirementIds: ["REQ-2"] },
    ],
  };
}

test("requirement quality analyzer returns no heuristic issues for concrete requirements", () => {
  const result = analyzeRequirementQuality(sampleQualityContract());
  assert.equal(result.readiness, "NO_HEURISTIC_ISSUES");
  assert.equal(result.metrics.findingCount, 0);
  assert.equal(result.metrics.unmappedRequirementCount, 0);
});

test("flags vague requirement language and subjective acceptance criteria", () => {
  const contract = sampleQualityContract();
  contract.requirements[0].statement = "The app should be fast and intuitive.";
  contract.acceptanceCriteria[0].description = "The experience should feel smooth and easy.";
  const result = analyzeRequirementQuality(contract);
  assert.equal(result.readiness, "REVIEW_RECOMMENDED");
  assert.ok(result.findings.some((item) => item.code === "vague-language" && item.itemId === "REQ-1"));
  assert.ok(result.findings.some((item) => item.code === "criterion-not-verifiable" && item.itemId === "AC-1"));
});

test("does not flag a vague speed word when the same statement defines a numeric target", () => {
  const contract = sampleQualityContract();
  contract.requirements[0].statement = "Search must be fast and return results within 200 ms.";
  contract.acceptanceCriteria[0].description = "Search responds within 200 ms.";
  const result = analyzeRequirementQuality(contract);
  assert.equal(result.findings.some((item) => item.itemId === "REQ-1" && item.code === "vague-language"), false);
  assert.equal(result.findings.some((item) => item.itemId === "AC-1" && item.code === "criterion-not-verifiable"), false);
});

test("detects possible contradictory requirements without claiming semantic certainty", () => {
  const contract = sampleQualityContract();
  contract.requirements[0].statement = "The app must keep existing settings after update.";
  contract.requirements.push({
    id: "REQ-3",
    statement: "The app must not keep existing settings after update.",
    priority: "must",
  });
  const result = analyzeRequirementQuality(contract);
  const conflict = result.findings.find((item) => item.code === "possible-contradictory-requirements");
  assert.equal(result.readiness, "NEEDS_REFINEMENT");
  assert.deepEqual(conflict.relatedIds, ["REQ-1", "REQ-3"]);
});

test("identifies duplicate requirements after removing modal wording", () => {
  const contract = sampleQualityContract();
  contract.requirements[0].statement = "The app must keep existing settings after update.";
  contract.requirements.push({
    id: "REQ-3",
    statement: "The app should keep existing settings after update.",
    priority: "should",
  });
  const result = analyzeRequirementQuality(contract);
  assert.ok(result.findings.some((item) => item.code === "possible-duplicate-requirements"));
  assert.equal(result.readiness, "REVIEW_RECOMMENDED");
});

test("detects unmapped must requirements and criteria with no requirement link", () => {
  const contract = sampleQualityContract();
  contract.requirements.push({
    id: "REQ-3",
    statement: "Export must preserve the selected file name.",
    priority: "must",
  });
  contract.acceptanceCriteria.push({
    id: "AC-3",
    description: "The exported file appears in the chosen folder.",
    required: true,
    coversRequirementIds: [],
  });
  const result = analyzeRequirementQuality(contract);
  assert.equal(result.readiness, "NEEDS_REFINEMENT");
  assert.ok(result.findings.some((item) => item.code === "unmapped-requirement" && item.itemId === "REQ-3"));
  assert.ok(result.findings.some((item) => item.code === "criterion-without-requirement-map" && item.itemId === "AC-3"));
});

test("recognizes vague quality terms written in Portuguese", () => {
  const contract = sampleQualityContract();
  contract.requirements[0].statement = "O aplicativo deve ser rápido e fácil de usar.";
  const result = analyzeRequirementQuality(contract);
  const finding = result.findings.find((item) => item.code === "vague-language" && item.itemId === "REQ-1");
  assert.ok(finding);
  assert.ok(finding.matchedTerms.includes("fast"));
  assert.ok(finding.matchedTerms.includes("easy"));
});


test("advanced review flags dynamically concatenated SQL queries with line locations", () => {
  const result = analyzeAdvancedChangeRisks([
    'db.query("SELECT * FROM users WHERE id = " + req.query.id);',
    'db.query("SELECT * FROM users WHERE active = 1");',
  ].join("\n"));
  const finding = result.findings.find((item) => item.id === "possible-sql-injection");
  assert.ok(finding);
  assert.deepEqual(finding.lineNumbers, [1]);
  assert.equal(finding.severity, "high");
  assert.equal(result.verificationChecklist[0].findingId, "possible-sql-injection");
});

test("advanced review detects shell command construction from dynamic values", () => {
  const result = analyzeAdvancedChangeRisks('exec("convert " + req.body.filename);');
  assert.ok(result.findings.some((item) => item.id === "possible-shell-command-injection"));
});

test("advanced review differentiates a generic DOM sink from same-line untrusted input", () => {
  const result = analyzeAdvancedChangeRisks([
    "element.innerHTML = trustedTemplate;",
    "element.innerHTML = req.body.html;",
  ].join("\n"));
  const finding = result.findings.find((item) => item.id === "possible-dom-xss");
  assert.ok(finding);
  assert.deepEqual(finding.lineNumbers, [1, 2]);
  assert.equal(finding.severity, "high");
});

test("advanced review detects user-controlled outbound request destinations", () => {
  const result = analyzeAdvancedChangeRisks('await fetch(req.query.url);');
  assert.ok(result.findings.some((item) => item.id === "possible-ssrf"));
});

test("advanced review detects file access built from request-controlled paths", () => {
  const result = analyzeAdvancedChangeRisks('fs.readFile(path.join(root, req.params.file));');
  assert.ok(result.findings.some((item) => item.id === "possible-path-traversal"));
});

test("advanced review detects request-controlled redirect destinations", () => {
  const result = analyzeAdvancedChangeRisks('res.redirect(req.query.next);');
  assert.ok(result.findings.some((item) => item.id === "possible-open-redirect"));
});

test("advanced review flags weak randomness in secret contexts, not unrelated animation code", () => {
  const result = analyzeAdvancedChangeRisks([
    "const sessionToken = Math.random();",
    "const animationOffset = Math.random();",
  ].join("\n"));
  const finding = result.findings.find((item) => item.id === "weak-randomness-for-secret");
  assert.ok(finding);
  assert.deepEqual(finding.lineNumbers, [1]);
});

test("advanced review scans only added lines and keeps new-file line numbers", () => {
  const diff = [
    "diff --git a/src/routes.js b/src/routes.js",
    "--- a/src/routes.js",
    "+++ b/src/routes.js",
    "@@ -1,1 +1,3 @@",
    '-res.redirect(req.query.next);',
    "+const safe = true;",
    "+await fetch(req.query.url);",
    "+element.innerHTML = req.body.html;",
  ].join("\n");
  const result = analyzeAdvancedChangeRisks(diff);
  assert.equal(result.scanMode, "unified-diff-added-lines");
  const ssrf = result.findings.find((item) => item.id === "possible-ssrf");
  const xss = result.findings.find((item) => item.id === "possible-dom-xss");
  assert.deepEqual(ssrf.lineNumbers, [2]);
  assert.deepEqual(xss.lineNumbers, [3]);
});

test("implementation review embeds advanced risk findings and prioritizes high-risk review", () => {
  const contract = createProjectContract(sampleContractInput()).contract;
  const result = reviewImplementationChange({
    contract,
    changedFiles: ["src/routes.js"],
    diffText: "+await fetch(req.query.url);",
  });
  assert.equal(result.reviewStatus, "REQUIRES_HIGH_PRIORITY_REVIEW");
  assert.ok(result.advancedRiskReview.findings.some((item) => item.id === "possible-ssrf"));
  assert.ok(result.advancedRiskReview.verificationChecklist.length > 0);
  assert.match(result.advancedRiskReview.note, /do not perform AST parsing/);
});
