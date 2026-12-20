import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

const endpoint = process.env.MCP_REMOTE_URL;
const token = process.env.MCP_ACCESS_TOKEN;
const tokenPattern = /^[A-Za-z0-9_-]{32,256}$/;
const expectedTools = [
  "analyze_requirement_quality",
  "assess_autonomy_action",
  "assess_project_readiness",
  "audit_implementation_plan",
  "create_project_contract",
  "delete_technical_lesson",
  "record_technical_lesson",
  "review_implementation_change",
  "search_technical_lessons",
  "verify_delivery",
].sort();
const persistentMarker = "Intelligence Layer remote deployment smoke-test marker";

if (!endpoint) throw new Error("MCP_REMOTE_URL is required.");
if (!tokenPattern.test(token ?? "")) {
  throw new Error("MCP_ACCESS_TOKEN must be a 32–256 character URL-safe token.");
}

const endpointUrl = new URL(endpoint);
assert.equal(endpointUrl.protocol, "https:", "Remote MCP endpoint must use HTTPS.");
assert.equal(endpointUrl.pathname, "/mcp", "MCP_REMOTE_URL must point to the /mcp route.");

async function withTimeout(promise, label, timeoutMs = 20_000) {
  let timeout;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new Error(label + " timed out after " + timeoutMs + "ms.")), timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timeout);
  }
}

function parseToolJson(result, toolName) {
  if (result.isError === true) {
    const details = (result.content ?? [])
      .filter((item) => item.type === "text" && typeof item.text === "string")
      .map((item) => item.text)
      .join("\\n")
      .slice(0, 4_000);
    throw new Error(toolName + " returned an MCP tool error: " + (details || "No error details were returned."));
  }
  const block = result.content?.find((item) => item.type === "text" && typeof item.text === "string");
  assert.ok(block, toolName + " did not return a text content block.");
  return JSON.parse(block.text);
}

async function run() {
  const healthUrl = new URL("/health", endpointUrl);
  const healthResponse = await fetch(healthUrl, {
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  assert.equal(healthResponse.status, 200, "Remote health endpoint must return HTTP 200.");
  const health = await healthResponse.json();
  assert.equal(health.service, "intelligence-layer-mcp");
  assert.equal(health.status, "ok");

  const readinessUrl = new URL("/ready", endpointUrl);
  const readinessResponse = await fetch(readinessUrl, {
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  assert.equal(readinessResponse.status, 200, "Remote readiness must return HTTP 200.");
  const readiness = await readinessResponse.json();
  assert.equal(readiness.status, "ready");
  assert.deepEqual(readiness.checks, {
    authenticationConfigured: true,
    memoryBindingAvailable: true,
    memoryQuerySucceeded: true,
  });

  const unauthenticated = await fetch(endpointUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }),
    signal: AbortSignal.timeout(10_000),
  });
  assert.equal(unauthenticated.status, 401, "Remote MCP must reject requests without a bearer token.");

  const client = new Client({ name: "intelligence-layer-remote-smoke-test", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(endpointUrl, {
    requestInit: { headers: { Authorization: "Bearer " + token } },
    redirectPolicy: "same-origin",
  });
  let toolCalls = 0;

  try {
    await withTimeout(client.connect(transport), "Remote MCP initialize handshake");
    const discovered = await withTimeout(client.listTools(), "Remote MCP tools/list");
    const names = discovered.tools.map((tool) => tool.name).sort();
    assert.deepEqual(names, expectedTools, "Remote MCP must expose exactly the ten expected tools.");

    async function callTool(name, args) {
      const raw = await withTimeout(client.callTool({ name, arguments: args }), name + " tool/call");
      toolCalls += 1;
      return parseToolJson(raw, name);
    }

    const contractResult = await callTool("create_project_contract", {
      projectName: "Remote MCP deployment verification",
      goal: "Verify authenticated remote MCP tool execution after deployment.",
      requirements: [
        { id: "REQ-REMOTE-1", statement: "The deployed MCP endpoint accepts authenticated tool calls.", priority: "must" },
      ],
      constraints: ["Use only the existing Cloudflare Worker and D1 resources."],
      acceptanceCriteria: [
        {
          id: "AC-REMOTE-1",
          description: "The remote MCP client discovers tools and completes authenticated calls.",
          required: true,
          coversRequirementIds: ["REQ-REMOTE-1"],
        },
      ],
    });
    assert.equal(contractResult.readiness, "READY_FOR_PLAN");
    assert.ok(contractResult.contract);

    const assessmentResult = await callTool("assess_project_readiness", {
      contract: {
        projectName: "Remote unified assessment verification",
        goal: "Expose the combined assessment through the authenticated MCP endpoint.",
        requirements: [
          { id: "REQ-ASSESS-REMOTE-1", statement: "The authenticated assessment returns a mapped plan audit.", priority: "must" },
        ],
        acceptanceCriteria: [
          { id: "AC-ASSESS-REMOTE-1", description: "The result contains planAudit.status equal to READY_FOR_IMPLEMENTATION.", required: true, coversRequirementIds: ["REQ-ASSESS-REMOTE-1"] },
        ],
      },
      planSteps: [
        { id: "STEP-ASSESS-REMOTE-1", description: "Invoke the unified assessment with the mapped requirement.", coversRequirementIds: ["REQ-ASSESS-REMOTE-1"] },
      ],
    });
    assert.equal(assessmentResult.status, "READY_FOR_IMPLEMENTATION");
    assert.equal(assessmentResult.planAudit.status, "READY_FOR_IMPLEMENTATION");

    const repairPolicy = await callTool("assess_autonomy_action", {
      action: "bug_fix",
      projectName: "Remote autonomy policy verification",
      severity: "low",
      uncertainty: "low",
      branchIsolated: true,
      rollbackAvailable: true,
      testsAvailable: true,
      testsPassing: true,
      touchesProtectedArea: false,
      externalSideEffects: false,
      breakingChange: false,
      diffLines: 20,
    });
    assert.equal(repairPolicy.decision, "AUTO_REPAIR_BRANCH");
    assert.equal(repairPolicy.mayMerge, false);
    assert.equal(repairPolicy.mayDeploy, false);

    const productionPolicy = await callTool("assess_autonomy_action", {
      action: "deploy",
      projectName: "Remote production approval gate",
      branchIsolated: true,
      rollbackAvailable: true,
      testsAvailable: true,
      testsPassing: true,
      projectInstructionsRead: true,
      protectedPathsChecked: true,
      changedPaths: ["src/example.js"],
      protectedPaths: [],
      diffLines: 1,
    });
    assert.equal(productionPolicy.decision, "REQUIRE_APPROVAL");
    assert.equal(productionPolicy.mayDeploy, false);

    const qualityResult = await callTool("analyze_requirement_quality", {
      contract: {
        projectName: "Remote requirement-quality verification",
        goal: "Provide a fast and easy to use app.",
        requirements: [
          { id: "REQ-Q1", statement: "The app should be fast and intuitive.", priority: "must" },
        ],
        acceptanceCriteria: [
          { id: "AC-Q1", description: "The app feels smooth.", required: true, coversRequirementIds: ["REQ-Q1"] },
        ],
      },
    });
    assert.ok(Array.isArray(qualityResult.findings));

    const planResult = await callTool("audit_implementation_plan", {
      contract: contractResult.contract,
      planSteps: [
        {
          id: "STEP-REMOTE-1",
          description: "Connect to the deployed MCP endpoint and invoke its authenticated tool.",
          coversRequirementIds: ["REQ-REMOTE-1"],
        },
      ],
    });
    assert.equal(planResult.status, "READY_FOR_IMPLEMENTATION");

    const reviewResult = await callTool("review_implementation_change", {
      contract: contractResult.contract,
      changedFiles: ["src/index.js", "migrations/0001_technical_lessons.sql"],
      implementationSummary: "Exercise the deployed implementation-review tool through the remote MCP transport.",
      diffText: [
        "diff --git a/src/example.js b/src/example.js",
        "--- a/src/example.js",
        "+++ b/src/example.js",
        "@@ -1 +1,2 @@",
        "+const value = input;",
      ].join("\n"),
    });
    assert.ok(reviewResult.staticScan);
    assert.ok(reviewResult.impactAnalysis);

    const deliveryResult = await callTool("verify_delivery", {
      contract: contractResult.contract,
      results: [
        {
          criterionId: "AC-REMOTE-1",
          status: "passed",
          evidence: "Remote authenticated MCP initialize, tools/list, and tools/call completed.",
        },
      ],
    });
    assert.equal(deliveryResult.decision, "PASS");

    let memoryResult = await callTool("search_technical_lessons", {
      query: persistentMarker,
      category: "deployment",
      limit: 5,
    });
    assert.equal(memoryResult.storageAvailable, true);

    if (!memoryResult.lessons.some((lesson) => lesson.lesson === persistentMarker)) {
      const recorded = await callTool("record_technical_lesson", {
        category: "deployment",
        lesson: persistentMarker,
        triggerContext: "The first authenticated remote deployment smoke test verified the live MCP endpoint.",
        preventiveAction: "Keep the authenticated remote MCP smoke test in the deployment workflow.",
        tags: ["deployment", "smoke-test"],
      });
      assert.equal(recorded.persisted, true);
      assert.equal(recorded.storageAvailable, true);

      memoryResult = await callTool("search_technical_lessons", {
        query: persistentMarker,
        category: "deployment",
        limit: 5,
      });
      assert.ok(memoryResult.lessons.some((lesson) => lesson.lesson === persistentMarker));
    }

    const deletionMarker = "Intelligence Layer deletion smoke-test marker " + randomUUID();
    const deletionRecord = await callTool("record_technical_lesson", {
      category: "testing",
      lesson: deletionMarker,
      triggerContext: "The remote smoke test is verifying exact-ID technical-memory deletion.",
      preventiveAction: "Delete the temporary test lesson after verifying that it is no longer searchable.",
      tags: ["deployment", "deletion-smoke-test"],
    });
    assert.equal(deletionRecord.persisted, true);
    assert.equal(deletionRecord.storageAvailable, true);

    try {
      const beforeDelete = await callTool("search_technical_lessons", {
        query: deletionMarker,
        category: "testing",
        limit: 5,
      });
      assert.ok(beforeDelete.lessons.some((lesson) => lesson.id === deletionRecord.record.id));

      const deleted = await callTool("delete_technical_lesson", { id: deletionRecord.record.id });
      assert.equal(deleted.deleted, true);
      assert.equal(deleted.storageAvailable, true);
      assert.equal(deleted.id, deletionRecord.record.id);
      assert.equal("lesson" in deleted, false);

      const afterDelete = await callTool("search_technical_lessons", {
        query: deletionMarker,
        category: "testing",
        limit: 5,
      });
      assert.equal(afterDelete.lessons.some((lesson) => lesson.id === deletionRecord.record.id), false);
    } finally {
      try {
        await callTool("delete_technical_lesson", { id: deletionRecord.record.id });
      } catch {
        // Best-effort cleanup if an earlier assertion interrupts the deletion check.
      }
    }

    console.log(
      "Remote MCP verification passed: HTTPS health, D1 availability, unauthenticated 401, "
      + "authenticated initialize, all 10 tools discovered, "
      + toolCalls + " tool calls, contract creation, requirement analysis, plan audit, "
      + "implementation review, delivery verification, persistent D1 search, and exact-ID deletion.",
    );
  } finally {
    try { await transport.terminateSession(); } catch {}
    try { await client.close(); } catch {}
  }
}

try {
  await run();
} catch (error) {
  console.error(error instanceof Error ? error.stack : String(error));
  process.exitCode = 1;
}
