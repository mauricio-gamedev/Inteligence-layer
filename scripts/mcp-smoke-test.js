import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createServer } from "node:net";
import { writeFile, rm } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const token = randomBytes(32).toString("base64url");
const envFileName = ".dev.vars.mcp-smoke-" + process.pid;
const envFilePath = resolve(projectRoot, envFileName);
let workerProcess;
let client;
let transport;
let previousClient;
let previousTransport;
let workerOutput = "";

async function findAvailablePort() {
  const server = createServer();
  await new Promise((resolveListen, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolveListen);
  });
  const address = server.address();
  const port = address && typeof address === "object" ? address.port : null;
  await new Promise((resolveClose, reject) => {
    server.close((error) => error ? reject(error) : resolveClose());
  });
  if (!port) throw new Error("Could not allocate a local port for the MCP integration test.");
  return port;
}

function delay(ms) {
  return new Promise((resolveDelay) => setTimeout(resolveDelay, ms));
}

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

async function waitForWorker(baseUrl) {
  const deadline = Date.now() + 45_000;
  let lastError = "Worker did not become ready.";

  while (Date.now() < deadline) {
    if (workerProcess.exitCode !== null) {
      throw new Error("Wrangler exited before the Worker became ready.\n" + workerOutput);
    }

    try {
      const response = await fetch(baseUrl + "/health", { signal: AbortSignal.timeout(2_000) });
      if (response.ok) return response.json();
      lastError = "Health endpoint returned HTTP " + response.status;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }

    await delay(300);
  }

  throw new Error(lastError + "\nWrangler output:\n" + workerOutput);
}

function parseToolJson(result, toolName) {
  assert.notEqual(result.isError, true, toolName + " returned an MCP tool error.");
  const block = result.content?.find((item) => item.type === "text" && typeof item.text === "string");
  assert.ok(block, toolName + " did not return a text content block.");
  return JSON.parse(block.text);
}

async function applyLocalMigrations(wranglerEntrypoint) {
  const migrationProcess = spawn(
    process.execPath,
    [wranglerEntrypoint, "d1", "migrations", "apply", "intelligence-layer-db", "--local"],
    {
      cwd: projectRoot,
      env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );

  let output = "";
  migrationProcess.stdout.on("data", (chunk) => { output += chunk.toString(); });
  migrationProcess.stderr.on("data", (chunk) => { output += chunk.toString(); });

  const exitCode = await new Promise((resolveExit, reject) => {
    migrationProcess.once("error", reject);
    migrationProcess.once("exit", resolveExit);
  });
  if (exitCode !== 0) {
    throw new Error("Local D1 migration failed with exit code " + exitCode + ".\n" + output);
  }
  console.log("Local D1 migrations applied successfully.");
}

async function run() {
  const port = await findAvailablePort();
  const baseUrl = "http://127.0.0.1:" + port;

  const previousToken = randomBytes(32).toString("base64url");
  await writeFile(
    envFilePath,
    "MCP_ACCESS_TOKEN=" + token
      + "\nMCP_PREVIOUS_ACCESS_TOKEN=" + previousToken
      + "\nMCP_ALLOWED_HOSTNAMES=127.0.0.1"
      + "\nMCP_ALLOWED_ORIGINS=https://console.example.test"
      + "\n",
    { flag: "wx", mode: 0o600 },
  );

  const wranglerEntrypoint = resolve(projectRoot, "node_modules", "wrangler", "bin", "wrangler.js");
  await applyLocalMigrations(wranglerEntrypoint);
  workerProcess = spawn(
    process.execPath,
    [wranglerEntrypoint, "dev", "--env-file", envFileName, "--ip", "127.0.0.1", "--port", String(port), "--log-level", "error"],
    {
      cwd: projectRoot,
      env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
      stdio: ["ignore", "pipe", "pipe"],
      detached: process.platform !== "win32",
    },
  );

  workerProcess.stdout.on("data", (chunk) => { workerOutput += chunk.toString(); });
  workerProcess.stderr.on("data", (chunk) => { workerOutput += chunk.toString(); });

  const health = await waitForWorker(baseUrl);
  assert.equal(health.service, "intelligence-layer-mcp");
  assert.equal(health.status, "ok");

  const readinessResponse = await fetch(baseUrl + "/ready", {
    cache: "no-store",
    signal: AbortSignal.timeout(5_000),
  });
  assert.equal(readinessResponse.status, 200, "Local readiness must return HTTP 200.");
  const readiness = await readinessResponse.json();
  assert.equal(readiness.status, "ready");
  assert.deepEqual(readiness.checks, {
    authenticationConfigured: true,
    memoryBindingAvailable: true,
    memoryQuerySucceeded: true,
  });

  const unauthorized = await fetch(baseUrl + "/mcp", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }),
  });
  assert.equal(unauthorized.status, 401, "Requests without a bearer token must be rejected.");

  const preflight = await fetch(baseUrl + "/mcp", {
    method: "OPTIONS",
    headers: {
      Origin: "https://console.example.test",
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "authorization,content-type,mcp-protocol-version",
    },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("Access-Control-Allow-Origin"), "https://console.example.test");
  assert.equal(preflight.headers.get("Cache-Control"), "no-store, max-age=0");
  assert.equal(preflight.headers.get("X-Content-Type-Options"), "nosniff");

  const blockedOrigin = await fetch(baseUrl + "/mcp", {
    method: "POST",
    headers: {
      Origin: "https://evil.example.test",
      "Content-Type": "application/json",
      Authorization: "Bearer " + token,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 3, method: "initialize", params: {} }),
  });
  assert.equal(blockedOrigin.status, 403, "Unlisted browser origins must be rejected.");

  const blockedHeaderPreflight = await fetch(baseUrl + "/mcp", {
    method: "OPTIONS",
    headers: {
      Origin: "https://console.example.test",
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "authorization,x-untrusted-header",
    },
  });
  assert.equal(blockedHeaderPreflight.status, 403, "Unknown CORS request headers must be rejected.");

  const blockedMethod = await fetch(baseUrl + "/mcp", { method: "PUT" });
  assert.equal(blockedMethod.status, 405);
  assert.match(blockedMethod.headers.get("Allow") ?? "", /POST/);

  const oversizedRequest = await fetch(baseUrl + "/mcp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + token,
    },
    body: "x".repeat(200_001),
  });
  assert.equal(oversizedRequest.status, 413, "Requests above the declared content-length limit must be rejected.");

  const wrongToken = await fetch(baseUrl + "/mcp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer wrong-token",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "initialize", params: {} }),
  });
  assert.equal(wrongToken.status, 401, "Requests with an invalid bearer token must be rejected.");

  client = new Client({ name: "intelligence-layer-smoke-test", version: "1.0.0" });
  transport = new StreamableHTTPClientTransport(new URL(baseUrl + "/mcp"), {
    requestInit: { headers: { Authorization: "bEaReR " + token, Origin: "https://console.example.test" } },
    redirectPolicy: "same-origin",
  });

  await withTimeout(client.connect(transport), "MCP initialize handshake");
  const { tools } = await withTimeout(client.listTools(), "MCP tools/list");
  const names = tools.map((tool) => tool.name).sort();

  previousClient = new Client({ name: "intelligence-layer-rotation-test", version: "1.0.0" });
  previousTransport = new StreamableHTTPClientTransport(new URL(baseUrl + "/mcp"), {
    requestInit: { headers: { Authorization: "Bearer " + previousToken } },
    redirectPolicy: "same-origin",
  });
  await withTimeout(previousClient.connect(previousTransport), "previous-token MCP handshake");
  const previousTools = await withTimeout(previousClient.listTools(), "previous-token tools/list");
  assert.deepEqual(previousTools.tools.map((tool) => tool.name).sort(), names);
  assert.deepEqual(names, [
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
  ]);

  const contractCall = await withTimeout(client.callTool({
    name: "create_project_contract",
    arguments: {
      projectName: "MCP integration smoke test",
      goal: "Validate discovery, tool execution, and evidence-based checks.",
      requirements: [
        { id: "REQ-1", statement: "The MCP client can discover and invoke tools.", priority: "must" },
      ],
      constraints: ["No paid model API calls."],
      acceptanceCriteria: [
        {
          id: "AC-1",
          description: "The MCP round-trip succeeds.",
          required: true,
          coversRequirementIds: ["REQ-1"],
        },
      ],
    },
  }), "create_project_contract tool/call");
  const contractResult = parseToolJson(contractCall, "create_project_contract");
  assert.equal(contractResult.readiness, "READY_FOR_PLAN");

  const assessmentCall = await withTimeout(client.callTool({
    name: "assess_project_readiness",
    arguments: {
      contract: {
        projectName: "Unified readiness smoke test",
        goal: "Expose one combined assessment tool without changing the existing MCP tools.",
        requirements: [
          { id: "REQ-ASSESS-1", statement: "The authenticated assessment returns a mapped implementation-plan audit.", priority: "must" },
        ],
        acceptanceCriteria: [
          { id: "AC-ASSESS-1", description: "The response contains the plan status READY_FOR_IMPLEMENTATION for the mapped requirement.", required: true, coversRequirementIds: ["REQ-ASSESS-1"] },
        ],
      },
      planSteps: [
        { id: "STEP-ASSESS-1", description: "Register and exercise the combined assessment tool through MCP.", coversRequirementIds: ["REQ-ASSESS-1"] },
      ],
    },
  }), "assess_project_readiness tool/call");
  const assessmentResult = parseToolJson(assessmentCall, "assess_project_readiness");
  assert.equal(assessmentResult.status, "READY_FOR_IMPLEMENTATION");
  assert.equal(assessmentResult.planAudit.status, "READY_FOR_IMPLEMENTATION");
  assert.equal(assessmentResult.requirementQuality.readiness, "NO_HEURISTIC_ISSUES");

  const autoRepairCall = await withTimeout(client.callTool({
    name: "assess_autonomy_action",
    arguments: {
      action: "bug_fix",
      projectName: "Autonomy policy MCP smoke test",
      severity: "low",
      uncertainty: "low",
      branchIsolated: true,
      rollbackAvailable: true,
      testsAvailable: true,
      testsPassing: true,
      touchesProtectedArea: false,
      externalSideEffects: false,
      breakingChange: false,
      projectInstructionsRead: true,
      protectedPathsChecked: true,
      changedPaths: ["src/example.js"],
      protectedPaths: [],
      diffLines: 12,
    },
  }), "assess_autonomy_action safe repair tool/call");
  const autoRepairResult = parseToolJson(autoRepairCall, "assess_autonomy_action");
  assert.equal(autoRepairResult.decision, "AUTO_REPAIR_BRANCH");
  assert.equal(autoRepairResult.executionScope, "feature_branch");
  assert.equal(autoRepairResult.mayWriteRepository, true);
  assert.equal(autoRepairResult.mayMerge, false);
  assert.equal(autoRepairResult.mayDeploy, false);

  const deployGateCall = await withTimeout(client.callTool({
    name: "assess_autonomy_action",
    arguments: {
      action: "deploy",
      projectName: "Autonomy policy production gate",
      branchIsolated: true,
      rollbackAvailable: true,
      testsAvailable: true,
      testsPassing: true,
      projectInstructionsRead: true,
      protectedPathsChecked: true,
      changedPaths: ["src/example.js"],
      protectedPaths: [],
      diffLines: 1,
    },
  }), "assess_autonomy_action production gate tool/call");
  const deployGateResult = parseToolJson(deployGateCall, "assess_autonomy_action");
  assert.equal(deployGateResult.decision, "REQUIRE_APPROVAL");
  assert.equal(deployGateResult.mayDeploy, false);

  const qualityCall = await withTimeout(client.callTool({
    name: "analyze_requirement_quality",
    arguments: {
      contract: {
        projectName: "MCP requirement quality smoke test",
        goal: "Provide a fast and easy to use app.",
        requirements: [
          { id: "REQ-Q1", statement: "The app should be fast and intuitive.", priority: "must" },
        ],
        acceptanceCriteria: [
          {
            id: "AC-Q1",
            description: "The app feels smooth.",
            required: true,
            coversRequirementIds: ["REQ-Q1"],
          },
        ],
      },
    },
  }), "analyze_requirement_quality tool/call");
  const qualityResult = parseToolJson(qualityCall, "analyze_requirement_quality");
  assert.equal(qualityResult.readiness, "REVIEW_RECOMMENDED");
  assert.ok(qualityResult.findings.some((finding) => finding.code === "vague-language"));
  assert.ok(qualityResult.findings.some((finding) => finding.code === "criterion-not-verifiable"));

  const planCall = await withTimeout(client.callTool({
    name: "audit_implementation_plan",
    arguments: {
      contract: contractResult.contract,
      planSteps: [
        {
          id: "STEP-1",
          description: "Connect an MCP client and call the project contract tool.",
          coversRequirementIds: ["REQ-1"],
        },
      ],
    },
  }), "audit_implementation_plan tool/call");
  const planResult = parseToolJson(planCall, "audit_implementation_plan");
  assert.equal(planResult.status, "READY_FOR_IMPLEMENTATION");

  const reviewCall = await withTimeout(client.callTool({
    name: "review_implementation_change",
    arguments: {
      contract: contractResult.contract,
      changedFiles: ["src/auth/session.js", "db/migrations/002_accounts.sql", "package.json", "src/index.js"],
      implementationSummary: "Exercise diff risk analysis and path-based impact classification.",
      diffText: [
        "diff --git a/src/index.js b/src/index.js",
        "--- a/src/index.js",
        "+++ b/src/index.js",
        "@@ -1 +1,2 @@",
        '+const api_key = "example-secret-value-not-real";',
        "+eval(userInput);",
        '+db.query("SELECT * FROM users WHERE id = " + req.query.id);',
        "+await fetch(req.query.url);",
        "+element.innerHTML = req.body.html;",
      ].join("\n"),
      testsRun: [{ command: "npm run test:integration", result: "passed", evidence: "MCP tools were discovered and invoked." }],
    },
  }), "review_implementation_change tool/call");
  const reviewResult = parseToolJson(reviewCall, "review_implementation_change");
  assert.ok(reviewResult.staticScan.findings.some((finding) => finding.id === "possible-secret" && finding.lineNumbers.includes(1)));
  assert.ok(reviewResult.staticScan.findings.some((finding) => finding.id === "dynamic-code-execution" && finding.lineNumbers.includes(2)));
  const impactIds = reviewResult.impactAnalysis.areas.map((area) => area.id);
  assert.ok(impactIds.includes("authentication-security"));
  assert.ok(impactIds.includes("database-schema"));
  assert.ok(impactIds.includes("dependencies"));
  assert.ok(reviewResult.advancedRiskReview.findings.some((finding) => finding.id === "possible-sql-injection"));
  assert.ok(reviewResult.advancedRiskReview.findings.some((finding) => finding.id === "possible-ssrf"));
  assert.ok(reviewResult.advancedRiskReview.findings.some((finding) => finding.id === "possible-dom-xss"));

  const deliveryCall = await withTimeout(client.callTool({
    name: "verify_delivery",
    arguments: {
      contract: contractResult.contract,
      results: [{ criterionId: "AC-1", status: "passed", evidence: "Actual MCP initialize, tools/list, and tools/call round-trips succeeded." }],
    },
  }), "verify_delivery tool/call");
  const deliveryResult = parseToolJson(deliveryCall, "verify_delivery");
  assert.equal(deliveryResult.decision, "PASS");

  const unsafeLessonCall = await withTimeout(client.callTool({
    name: "record_technical_lesson",
    arguments: {
      category: "security",
      lesson: "Do not persist password=ultra-long-example-secret-value",
      triggerContext: "Integration test checks memory safety.",
      preventiveAction: "Redact credentials before attempting to store lessons.",
      tags: ["security"],
    },
  }), "unsafe record_technical_lesson tool/call");
  const unsafeLessonResult = parseToolJson(unsafeLessonCall, "record_technical_lesson");
  assert.equal(unsafeLessonResult.blocked, true);
  assert.equal(unsafeLessonResult.persisted, false);

  const safeLessonCall = await withTimeout(client.callTool({
    name: "record_technical_lesson",
    arguments: {
      category: "workflow",
      lesson: "D1 smoke marker " + process.pid + " persists a technical lesson with 100% literal matching.",
      triggerContext: "A local D1 database received a smoke-test lesson.",
      preventiveAction: "Verify both lesson insertion and search read-back in the D1 integration test.",
      tags: ["cloudflare", "d1"],
    },
  }), "safe record_technical_lesson tool/call");
  const safeLessonResult = parseToolJson(safeLessonCall, "record_technical_lesson");
  assert.equal(safeLessonResult.persisted, true);
  assert.equal(safeLessonResult.storageAvailable, true);

  const searchCall = await withTimeout(client.callTool({
    name: "search_technical_lessons",
    arguments: { query: safeLessonResult.record.lesson, limit: 5 },
  }), "search_technical_lessons tool/call");
  const searchResult = parseToolJson(searchCall, "search_technical_lessons");
  assert.equal(searchResult.storageAvailable, true);
  assert.ok(searchResult.count >= 1);
  assert.ok(searchResult.lessons.some((lesson) => lesson.id === safeLessonResult.record.id));

  const invalidDeleteCall = await withTimeout(client.callTool({
    name: "delete_technical_lesson",
    arguments: { id: "not-a-uuid" },
  }), "invalid delete_technical_lesson tool/call");
  assert.equal(invalidDeleteCall.isError, true, "Invalid lesson IDs must be rejected by input validation.");

  const deleteCall = await withTimeout(client.callTool({
    name: "delete_technical_lesson",
    arguments: { id: safeLessonResult.record.id },
  }), "delete_technical_lesson tool/call");
  const deleteResult = parseToolJson(deleteCall, "delete_technical_lesson");
  assert.equal(deleteResult.deleted, true);
  assert.equal(deleteResult.storageAvailable, true);
  assert.equal(deleteResult.id, safeLessonResult.record.id);
  assert.equal("lesson" in deleteResult, false, "Deletion must not return lesson content.");

  const repeatedDeleteCall = await withTimeout(client.callTool({
    name: "delete_technical_lesson",
    arguments: { id: safeLessonResult.record.id },
  }), "repeated delete_technical_lesson tool/call");
  const repeatedDeleteResult = parseToolJson(repeatedDeleteCall, "delete_technical_lesson");
  assert.equal(repeatedDeleteResult.deleted, false, "Deleting an already-deleted ID must report not found.");

  const afterDeleteCall = await withTimeout(client.callTool({
    name: "search_technical_lessons",
    arguments: { query: safeLessonResult.record.lesson, limit: 5 },
  }), "post-delete search_technical_lessons tool/call");
  const afterDeleteResult = parseToolJson(afterDeleteCall, "post-delete search_technical_lessons");
  assert.equal(afterDeleteResult.storageAvailable, true);
  assert.equal(afterDeleteResult.lessons.some((lesson) => lesson.id === safeLessonResult.record.id), false);

  console.log("MCP integration passed: auth gate, origin/CORS checks, token rotation, local D1 persistence, initialize, 10 tools discovered, 15 tool invocations, requirement quality analysis, advanced review, delivery gate, memory secret filter, and exact-ID deletion.");
}

async function cleanup() {
  if (previousTransport) {
    try { await previousTransport.terminateSession(); } catch {}
  }
  if (previousClient) {
    try { await previousClient.close(); } catch {}
  }
  if (transport) {
    try { await transport.terminateSession(); } catch {}
  }
  if (client) {
    try { await client.close(); } catch {}
  }
  if (workerProcess && workerProcess.exitCode === null) {
    if (process.platform !== "win32" && workerProcess.pid) {
      try { process.kill(-workerProcess.pid, "SIGTERM"); } catch {}
    } else {
      workerProcess.kill("SIGTERM");
    }
    await Promise.race([
      new Promise((resolveExit) => workerProcess.once("exit", resolveExit)),
      delay(5_000),
    ]);
    if (workerProcess.exitCode === null) {
      if (process.platform !== "win32" && workerProcess.pid) {
        try { process.kill(-workerProcess.pid, "SIGKILL"); } catch {}
      } else {
        workerProcess.kill("SIGKILL");
      }
    }
  }
  await rm(envFilePath, { force: true });
}

try {
  await run();
} catch (error) {
  console.error(error instanceof Error ? error.stack : String(error));
  if (workerOutput) console.error("Wrangler output:\n" + workerOutput);
  process.exitCode = 1;
} finally {
  await cleanup();
}
