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
  assert.match(result.note, /is proof of a defect/);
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
