import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const workflow = await readFile(new URL("../.github/workflows/deploy.yml", import.meta.url), "utf8");

test("production deployment depends on a successful governance preflight", () => {
  assert.match(workflow, /verify-release-governance:/);
  assert.match(workflow, /deploy:[\s\S]*?needs:\s*verify-release-governance/);
});

test("preflight requires protected main branch, required CI checks, and no bypasses", () => {
  assert.match(workflow, /branches\/main\/protection/);
  assert.match(workflow, /GOVERNANCE_READ_TOKEN/);
  assert.match(workflow, /required_pull_request_reviews/);
  assert.match(workflow, /required_status_checks/);
  assert.match(workflow, /enforce_admins\.enabled\s*==\s*true/);
  assert.match(workflow, /allow_force_pushes\.enabled/);
  assert.match(workflow, /allow_deletions\.enabled/);
});

test("workflow uses the supported read-only Actions permission for environment lookup", () => {
  assert.doesNotMatch(workflow, /administration:\s*read/);
  assert.match(workflow, /actions:\s*read/);
  assert.doesNotMatch(workflow, /deployments:\s*read/);
});

test("preflight fails closed unless production has required reviewers", () => {
  assert.match(workflow, /environments\/production/);
  assert.match(workflow, /required_reviewers/);
  assert.match(workflow, /::error::The production environment must have at least one required reviewer configured/);
});

test("Cloudflare deployment job is protected by GitHub production environment", () => {
  assert.match(workflow, /environment:\s*\n\s+name:\s*production/);
  assert.match(workflow, /needs:\s*verify-release-governance/);
});

test("workflow keeps deployment restricted to main", () => {
  assert.match(workflow, /REF_NAME/);
  assert.match(workflow, /refs\/heads\/main/);
});
