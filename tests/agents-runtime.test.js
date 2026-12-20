import test from "node:test";
import assert from "node:assert/strict";
import {
  containsCredentialMaterial,
  getAgentRuntimeStatus,
  validateAgentRequest,
  AGENT_REQUEST_LIMIT_BYTES,
} from "../src/agents-runtime.js";

test("Agents SDK runtime is disabled by default", () => {
  const status = getAgentRuntimeStatus({
    OPENAI_API_KEY: "configured-key",
    OPENAI_AGENT_MODEL: "gpt-model",
  });

  assert.equal(status.enabled, false);
  assert.equal(status.ready, false);
});

test("Agents SDK runtime requires explicit enablement, API key, and model", () => {
  const enabled = getAgentRuntimeStatus({
    OPENAI_AGENTS_ENABLED: "true",
    OPENAI_API_KEY: "configured-key",
    OPENAI_AGENT_MODEL: "gpt-model",
  });
  const missingKey = getAgentRuntimeStatus({
    OPENAI_AGENTS_ENABLED: "true",
    OPENAI_AGENT_MODEL: "gpt-model",
  });
  const missingModel = getAgentRuntimeStatus({
    OPENAI_AGENTS_ENABLED: "true",
    OPENAI_API_KEY: "configured-key",
  });

  assert.equal(enabled.ready, true);
  assert.equal(missingKey.ready, false);
  assert.equal(missingModel.ready, false);
});

test("Agents SDK tracing stays disabled unless explicitly enabled", () => {
  assert.equal(getAgentRuntimeStatus({}).tracingEnabled, false);
  assert.equal(
    getAgentRuntimeStatus({ OPENAI_AGENTS_TRACING_ENABLED: "true" }).tracingEnabled,
    true,
  );
});

test("Agent request schema accepts bounded task and optional project context", () => {
  const parsed = validateAgentRequest({
    task: "  Review this project  ",
    projectContext: "  Node.js Worker  ",
  });

  assert.equal(parsed.success, true);
  assert.equal(parsed.data.task, "Review this project");
  assert.equal(parsed.data.projectContext, "Node.js Worker");
});

test("Agent request schema rejects empty, oversized, and unknown fields", () => {
  assert.equal(validateAgentRequest({ task: " " }).success, false);
  assert.equal(validateAgentRequest({ task: "x".repeat(8_001) }).success, false);
  assert.equal(validateAgentRequest({ task: "review", unexpected: true }).success, false);
  assert.equal(validateAgentRequest(null).success, false);
});

test("Agent request screening blocks credential-like content", () => {
  assert.equal(containsCredentialMaterial("sk-proj-123456789012345678901234567890"), true);
  assert.equal(containsCredentialMaterial("ghp_123456789012345678901234567890"), true);
  assert.equal(containsCredentialMaterial("Authorization: Bearer abcdefghijklmnopqrstuvwxyz012345"), true);
  assert.equal(containsCredentialMaterial("Please review the login flow and password reset UX."), false);
});

test("Agent request body limit is bounded", () => {
  assert.equal(AGENT_REQUEST_LIMIT_BYTES, 32_000);
});
