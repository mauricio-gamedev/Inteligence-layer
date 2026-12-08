import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parse } from "yaml";

const workflowText = await readFile(new URL("../.github/workflows/deploy.yml", import.meta.url), "utf8");
const workflow = parse(workflowText);
const governanceJob = workflow.jobs["verify-release-governance"];
const branchProtectionStep = governanceJob.steps.find(
  (step) => step.name === "Verify main branch protection"
);

test("production deployment is structurally gated by governance and production approval", () => {
  assert.equal(workflow.jobs.deploy.needs, "verify-release-governance");
  assert.deepEqual(workflow.jobs.deploy.environment, { name: "production" });
});

test("branch protection preflight requires a pull request rule and the repository quality CI check", () => {
  const script = branchProtectionStep.run;
  assert.match(script, /required_pull_request_reviews != null/);
  assert.match(script, /required_status_checks != null/);
  assert.match(script, /\. == "quality" or startswith\("CI \/ quality"\)/);
});

test("branch protection preflight rejects all pull-request bypass allowances", () => {
  const script = branchProtectionStep.run;
  assert.match(script, /bypass_pull_request_allowances\.users/);
  assert.match(script, /bypass_pull_request_allowances\.teams/);
  assert.match(script, /bypass_pull_request_allowances\.apps/);
  assert.match(script, /length == 0/);
});

test("branch protection preflight enforces administrators and blocks force pushes and deletion", () => {
  const script = branchProtectionStep.run;
  assert.match(script, /enforce_admins\.enabled == true/);
  assert.match(script, /allow_force_pushes\.enabled/);
  assert.match(script, /allow_deletions\.enabled/);
});

test("workflow uses the supported read-only Actions permission for environment lookup", () => {
  assert.equal(governanceJob.permissions.actions, "read");
  assert.equal(governanceJob.permissions.contents, "read");
  assert.equal(Object.hasOwn(governanceJob.permissions, "administration"), false);
});

test("preflight requires at least one reviewer for the production environment", () => {
  const step = governanceJob.steps.find(
    (item) => item.name === "Verify production environment approval"
  );
  assert.ok(step);
  assert.match(step.run, /environments\/production/);
  assert.match(step.run, /required_reviewers/);
  assert.match(step.run, /length > 0/);
});

test("deployment is restricted to main", () => {
  const step = governanceJob.steps.find((item) => item.name === "Require main branch");
  assert.ok(step);
  assert.match(step.run, /refs\/heads\/main/);
});
