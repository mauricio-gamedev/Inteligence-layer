import test from "node:test";
import assert from "node:assert/strict";
import { assessProjectReadiness } from "../src/project-assessment.js";

function validInput() {
  return {
    contract: {
      projectName: "Readiness assessment test",
      goal: "Return the mapped assessment result for the supplied project contract.",
      requirements: [
        {
          id: "REQ-1",
          statement: "The endpoint returns HTTP 200 for an authenticated readiness request.",
          priority: "must",
        },
      ],
      acceptanceCriteria: [
        {
          id: "AC-1",
          description: "The response contains the expected HTTP status value 200 within 500 ms.",
          required: true,
          coversRequirementIds: ["REQ-1"],
        },
      ],
    },
    planSteps: [
      {
        id: "STEP-1",
        description: "Implement and test the authenticated readiness endpoint.",
        coversRequirementIds: ["REQ-1"],
      },
    ],
  };
}

test("returns READY_FOR_IMPLEMENTATION for a valid and fully mapped plan", () => {
  const result = assessProjectReadiness(validInput());
  assert.equal(result.status, "READY_FOR_IMPLEMENTATION");
  assert.equal(result.contractAssessment.readiness, "READY_FOR_PLAN");
  assert.equal(result.requirementQuality.readiness, "NO_HEURISTIC_ISSUES");
  assert.equal(result.planAudit.status, "READY_FOR_IMPLEMENTATION");
  assert.equal(result.implementationReview, null);
  assert.equal(result.deliveryGate, null);
  assert.equal(result.stageCoverage.allRequiredStagesPassed, false);
  assert.equal(result.finalApprovalRequired, true);
});

test("blocks an implementation plan that omits a must requirement", () => {
  const input = validInput();
  input.planSteps = [];
  const result = assessProjectReadiness(input);
  assert.equal(result.status, "BLOCKED");
  assert.equal(result.planAudit.status, "BLOCKED");
  assert.deepEqual(result.planAudit.uncoveredMustHave.map((item) => item.id), ["REQ-1"]);
});

test("requires human review when requirement wording triggers quality heuristics", () => {
  const input = validInput();
  input.contract.requirements[0].statement = "The endpoint must be fast and reliable.";
  input.contract.acceptanceCriteria[0].description = "The endpoint responds within 100 ms.";
  const result = assessProjectReadiness(input);
  assert.equal(result.status, "NEEDS_HUMAN_REVIEW");
  assert.ok(result.requirementQuality.findings.some((finding) => finding.code === "vague-language"));
});

test("requires human review when the supplied diff contains a high-risk source/sink signal", () => {
  const input = validInput();
  input.changedFiles = ["src/query.js"];
  input.diffText = '+db.query("SELECT * FROM accounts WHERE id = " + request.query.id);';
  const result = assessProjectReadiness(input);
  assert.equal(result.status, "NEEDS_HUMAN_REVIEW");
  assert.equal(result.implementationReview.reviewStatus, "REQUIRES_HIGH_PRIORITY_REVIEW");
  assert.ok(result.implementationReview.advancedRiskReview.findings.some(
    (finding) => finding.id === "possible-sql-injection",
  ));
});

test("blocks delivery evidence when a required result has no concrete evidence", () => {
  const input = validInput();
  input.changedFiles = ["src/health.js"];
  input.diffText = "+return Response.json({ status: 200 });";
  input.verificationResults = [
    { criterionId: "AC-1", status: "passed", evidence: "   " },
  ];
  const result = assessProjectReadiness(input);
  assert.equal(result.status, "BLOCKED");
  assert.equal(result.deliveryGate.decision, "BLOCKED");
  assert.equal(result.deliveryGate.criteria[0].status, "UNSUBSTANTIATED");
});

test("rejects final readiness when a supplied test run failed", () => {
  const input = validInput();
  input.changedFiles = ["src/health.js"];
  input.diffText = "+return Response.json({ status: 200 });";
  input.testsRun = [
    { command: "node --test tests/project-assessment.test.js", result: "failed", evidence: "One test failed." },
  ];
  input.verificationResults = [
    { criterionId: "AC-1", status: "passed", evidence: "An acceptance criterion result was recorded." },
  ];
  const result = assessProjectReadiness(input);
  assert.equal(result.status, "FAIL");
  assert.equal(result.stageCoverage.allTestRunsPassed, false);
});

test("does not call delivery evidence final before implementation review", () => {
  const input = validInput();
  input.verificationResults = [
    { criterionId: "AC-1", status: "passed", evidence: "CI reported the required test as passed." },
  ];
  const result = assessProjectReadiness(input);
  assert.equal(result.status, "AWAITING_IMPLEMENTATION_REVIEW");
  assert.equal(result.deliveryGate.decision, "PASS");
  assert.equal(result.stageCoverage.allRequiredStagesPassed, false);
});

test("returns READY_FOR_USER_REVIEW only after implementation review and evidence gate pass", () => {
  const input = validInput();
  input.changedFiles = ["src/health.js"];
  input.implementationSummary = "Implement the authenticated readiness response.";
  input.diffText = [
    "diff --git a/src/health.js b/src/health.js",
    "--- a/src/health.js",
    "+++ b/src/health.js",
    "@@ -1 +1,2 @@",
    "+return Response.json({ status: 200 });",
  ].join("\n");
  input.testsRun = [
    { command: "node --test tests/project-assessment.test.js", result: "passed", evidence: "All assessment tests passed." },
  ];
  input.verificationResults = [
    { criterionId: "AC-1", status: "passed", evidence: "The required authenticated endpoint test returned HTTP 200 within 500 ms." },
  ];
  const result = assessProjectReadiness(input);
  assert.equal(result.status, "READY_FOR_USER_REVIEW");
  assert.equal(result.implementationReview.reviewStatus, "REVIEW_REQUIRED");
  assert.equal(result.deliveryGate.decision, "PASS");
  assert.equal(result.stageCoverage.testRunResultsProvided, true);
  assert.equal(result.stageCoverage.allTestRunsPassed, true);
  assert.equal(result.stageCoverage.allRequiredStagesPassed, true);
  assert.equal(result.finalApprovalRequired, true);
});
