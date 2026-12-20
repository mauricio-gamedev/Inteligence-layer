import test from "node:test";
import assert from "node:assert/strict";
import { assessAutonomyAction } from "../src/autonomy-policy.js";

function safeBugFix(overrides = {}) {
  return {
    action: "bug_fix",
    projectName: "Autonomy policy test",
    severity: "low",
    uncertainty: "low",
    branchIsolated: true,
    rollbackAvailable: true,
    testsAvailable: true,
    testsPassing: true,
    projectInstructionsRead: true,
    protectedPathsChecked: true,
    changedPaths: ["src/example.js"],
    protectedPaths: [],
    externalSideEffects: false,
    breakingChange: false,
    diffLines: 42,
    ...overrides,
  };
}

test("allows read-only inspection without requiring a feature branch", () => {
  const result = assessAutonomyAction({
    action: "inspect",
    projectName: "Read-only project audit",
  });
  assert.equal(result.decision, "AUTO_ALLOW_READ_ONLY");
  assert.equal(result.executionScope, "read_only");
  assert.equal(result.mayWriteRepository, false);
});

test("allows isolated test execution when it has no external side effects", () => {
  const result = assessAutonomyAction({
    action: "test",
    projectName: "Test execution",
  });
  assert.equal(result.decision, "AUTO_ALLOW_READ_ONLY");
  assert.equal(result.mayWriteRepository, false);
});

test("permits a bounded documentation repair on a reversible feature branch", () => {
  const result = assessAutonomyAction(safeBugFix({
    action: "documentation_fix",
    testsAvailable: false,
    testsPassing: false,
    changedPaths: ["docs/README.md"],
    diffLines: 100,
  }));
  assert.equal(result.decision, "AUTO_REPAIR_BRANCH");
  assert.equal(result.executionScope, "feature_branch");
  assert.equal(result.mayWriteRepository, true);
  assert.equal(result.mayMerge, false);
  assert.equal(result.mayDeploy, false);
});

test("permits a bounded bug fix only when tests pass", () => {
  const result = assessAutonomyAction(safeBugFix());
  assert.equal(result.decision, "AUTO_REPAIR_BRANCH");
  assert.equal(result.mayWriteRepository, true);
  assert.ok(result.requiredChecks.some((item) => item.includes("full required CI")));
});

test("blocks a code fix when relevant tests fail or have not passed", () => {
  const result = assessAutonomyAction(safeBugFix({ testsPassing: false }));
  assert.equal(result.decision, "BLOCKED");
  assert.equal(result.mayWriteRepository, false);
});

test("blocks automatic mutation when no isolated branch is confirmed", () => {
  const result = assessAutonomyAction(safeBugFix({ branchIsolated: false }));
  assert.equal(result.decision, "BLOCKED");
  assert.equal(result.executionScope, "none");
});

test("blocks mutation until project instructions and protected paths are inspected", () => {
  const unread = assessAutonomyAction(safeBugFix({ projectInstructionsRead: false }));
  assert.equal(unread.decision, "BLOCKED");
  const unchecked = assessAutonomyAction(safeBugFix({ protectedPathsChecked: false }));
  assert.equal(unchecked.decision, "BLOCKED");
});

test("requires approval when a changed path is inside a protected directory", () => {
  const result = assessAutonomyAction(safeBugFix({
    changedPaths: ["src/native/engine.js"],
    protectedPaths: ["src/native"],
  }));
  assert.equal(result.decision, "REQUIRE_APPROVAL");
  assert.equal(result.mayWriteRepository, false);
  assert.match(result.reasons.join(" "), /src\/native\/engine\.js/);
});

test("requires approval for protected project areas supplied by project rules", () => {
  const result = assessAutonomyAction(safeBugFix({ touchesProtectedArea: true }));
  assert.equal(result.decision, "REQUIRE_APPROVAL");
  assert.equal(result.mayWriteRepository, false);
});

test("blocks mutation when changed paths are unknown", () => {
  const result = assessAutonomyAction(safeBugFix({ changedPaths: [] }));
  assert.equal(result.decision, "BLOCKED");
});

test("rejects absolute and parent-traversal paths", () => {
  assert.throws(() => assessAutonomyAction(safeBugFix({ changedPaths: ["/etc/passwd"] })), /repository-relative/);
  assert.throws(() => assessAutonomyAction(safeBugFix({ changedPaths: ["src/../secrets"] })), /dot, or parent/);
});

test("requires approval when a repair has external side effects", () => {
  const result = assessAutonomyAction(safeBugFix({ externalSideEffects: true }));
  assert.equal(result.decision, "REQUIRE_APPROVAL");
});

test("requires approval for broad changes", () => {
  const result = assessAutonomyAction(safeBugFix({ diffLines: 201 }));
  assert.equal(result.decision, "REQUIRE_APPROVAL");
});

test("requires approval when severity or uncertainty is elevated", () => {
  assert.equal(assessAutonomyAction(safeBugFix({ severity: "high" })).decision, "REQUIRE_APPROVAL");
  assert.equal(assessAutonomyAction(safeBugFix({ uncertainty: "medium" })).decision, "REQUIRE_APPROVAL");
});

test("always requires approval for security, architecture, dependency, and production actions", () => {
  for (const action of [
    "dependency_update",
    "configuration_change",
    "security_change",
    "architecture_change",
    "database_migration",
    "permission_change",
    "public_api_change",
    "secret_operation",
    "native_runtime_change",
    "performance_tuning",
    "merge",
    "deploy",
    "delete",
  ]) {
    const result = assessAutonomyAction(safeBugFix({ action }));
    assert.equal(result.decision, "REQUIRE_APPROVAL", action);
    assert.equal(result.mayWriteRepository, false, action);
  }
});

test("rejects unknown actions and invalid classifications", () => {
  assert.throws(
    () => assessAutonomyAction({ action: "unknown", projectName: "Test" }),
    /Unsupported autonomy action/,
  );
  assert.throws(
    () => assessAutonomyAction({ action: "bug_fix", projectName: "Test", severity: "unknown" }),
    /severity must be/,
  );
});
