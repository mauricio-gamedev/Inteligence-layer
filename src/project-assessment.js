import {
  auditImplementationPlan,
  createProjectContract,
  reviewImplementationChange,
  verifyDelivery,
} from "./engine.js";
import { analyzeRequirementQuality } from "./requirement-quality.js";

const STATUS = Object.freeze({
  BLOCKED: "BLOCKED",
  FAIL: "FAIL",
  NEEDS_HUMAN_REVIEW: "NEEDS_HUMAN_REVIEW",
  READY_FOR_IMPLEMENTATION: "READY_FOR_IMPLEMENTATION",
  AWAITING_IMPLEMENTATION_REVIEW: "AWAITING_IMPLEMENTATION_REVIEW",
  AWAITING_DELIVERY_EVIDENCE: "AWAITING_DELIVERY_EVIDENCE",
  READY_FOR_USER_REVIEW: "READY_FOR_USER_REVIEW",
});

function getNextActions(status) {
  switch (status) {
    case STATUS.BLOCKED:
      return [
        "Resolve contract integrity or uncovered must-requirement issues, then reassess.",
        "Do not begin implementation while the plan audit is blocked.",
      ];
    case STATUS.FAIL:
      return [
        "Investigate every failed required acceptance criterion.",
        "Correct the implementation and rerun the affected checks before reassessing.",
      ];
    case STATUS.NEEDS_HUMAN_REVIEW:
      return [
        "Review every heuristic finding and any uncovered should/could requirement.",
        "Resolve ambiguity and high-priority implementation risks before proceeding.",
      ];
    case STATUS.READY_FOR_IMPLEMENTATION:
      return [
        "Implement the audited plan on a feature branch.",
        "Run the project's tests and retain concrete evidence for every required acceptance criterion.",
      ];
    case STATUS.AWAITING_IMPLEMENTATION_REVIEW:
      return [
        "Supply the changed-file list and relevant diff for implementation review.",
        "Inspect the surrounding code and resolve review findings before delivery verification.",
      ];
    case STATUS.AWAITING_DELIVERY_EVIDENCE:
      return [
        "Run the required tests and ensure every supplied test result is passed.",
        "Supply one evidence-backed result for every required acceptance criterion.",
      ];
    case STATUS.READY_FOR_USER_REVIEW:
      return [
        "Review the complete change and the attached evidence.",
        "Obtain explicit owner approval before any merge or production deployment.",
      ];
    default:
      return ["Review the assessment output and resolve any unknown state."];
  }
}

/**
 * Compose the existing deterministic checks without network, filesystem,
 * Git, model-provider, or deployment side effects.
 */
export function assessProjectReadiness(input) {
  const contractResult = createProjectContract(input.contract);
  const contract = contractResult.contract;
  const requirementQuality = analyzeRequirementQuality(contract);
  const planAudit = auditImplementationPlan(contract, input.planSteps ?? []);

  const hasImplementationInput = input.changedFiles !== undefined
    || input.implementationSummary !== undefined
    || input.diffText !== undefined
    || input.testsRun !== undefined;

  const implementationReview = hasImplementationInput
    ? reviewImplementationChange({
      contract,
      changedFiles: input.changedFiles ?? [],
      implementationSummary: input.implementationSummary,
      diffText: input.diffText ?? "",
      testsRun: input.testsRun,
    })
    : null;

  const hasVerificationResults = input.verificationResults !== undefined;
  const deliveryGate = hasVerificationResults
    ? verifyDelivery(contract, input.verificationResults)
    : null;
  const testRuns = input.testsRun ?? [];
  const hasTestRunResults = testRuns.length > 0;
  const failedTestRuns = testRuns.filter((item) => item.result === "failed");
  const unrunTestRuns = testRuns.filter((item) => item.result === "not_run");

  let status = STATUS.READY_FOR_IMPLEMENTATION;

  if (
    contractResult.readiness !== "READY_FOR_PLAN"
    || contractResult.integrity.valid !== true
    || planAudit.status === "BLOCKED"
  ) {
    status = STATUS.BLOCKED;
  } else if (deliveryGate?.decision === "FAIL" || failedTestRuns.length > 0) {
    status = STATUS.FAIL;
  } else if (deliveryGate?.decision === "BLOCKED" || unrunTestRuns.length > 0) {
    status = STATUS.BLOCKED;
  } else if (
    planAudit.status !== "READY_FOR_IMPLEMENTATION"
    || requirementQuality.readiness !== "NO_HEURISTIC_ISSUES"
    || implementationReview?.reviewStatus === "REQUIRES_HIGH_PRIORITY_REVIEW"
  ) {
    status = STATUS.NEEDS_HUMAN_REVIEW;
  } else if (hasVerificationResults && !implementationReview) {
    status = STATUS.AWAITING_IMPLEMENTATION_REVIEW;
  } else if (implementationReview && (!hasVerificationResults || !hasTestRunResults)) {
    status = STATUS.AWAITING_DELIVERY_EVIDENCE;
  } else if (implementationReview && deliveryGate?.decision === "PASS") {
    status = STATUS.READY_FOR_USER_REVIEW;
  }

  return {
    status,
    contractAssessment: {
      readiness: contractResult.readiness,
      integrity: contractResult.integrity,
      requirementCount: contract.requirements.length,
      acceptanceCriterionCount: contract.acceptanceCriteria.length,
    },
    requirementQuality,
    planAudit,
    implementationReview,
    deliveryGate,
    stageCoverage: {
      implementationReviewProvided: Boolean(implementationReview),
      testRunResultsProvided: hasTestRunResults,
      allTestRunsPassed: hasTestRunResults && failedTestRuns.length === 0 && unrunTestRuns.length === 0,
      deliveryEvidenceProvided: hasVerificationResults,
      allRequiredStagesPassed: status === STATUS.READY_FOR_USER_REVIEW,
    },
    nextActions: getNextActions(status),
    finalApprovalRequired: true,
    limitations: [
      "Requirement-quality and source/sink findings are deterministic heuristics; they can miss issues or produce false positives and require human confirmation.",
      "The assessment does not execute project code, run tests, inspect a full repository, call external models, or perform Git, merge, or deployment actions.",
      "A delivery-gate PASS means supplied evidence satisfies the deterministic evidence contract; it is not independent proof that the evidence is genuine or that the implementation is correct.",
      "READY_FOR_USER_REVIEW is not merge or production-deployment approval.",
    ],
  };
}
