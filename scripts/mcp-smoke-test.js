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

async function run() {
  const port = await findAvailablePort();
  const baseUrl = "http://127.0.0.1:" + port;

  await writeFile(envFilePath, "MCP_ACCESS_TOKEN=" + token + "\n", { flag: "wx", mode: 0o600 });

  const wranglerEntrypoint = resolve(projectRoot, "node_modules", "wrangler", "bin", "wrangler.js");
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
  assert.equal(health.status, "ok");
  assert.equal(health.authenticationConfigured, true);
  assert.equal(health.memoryAvailable, false);

  const unauthorized = await fetch(baseUrl + "/mcp", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }),
  });
  assert.equal(unauthorized.status, 401, "Requests without a bearer token must be rejected.");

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
    requestInit: { headers: { Authorization: "Bearer " + token } },
    redirectPolicy: "same-origin",
  });

  await withTimeout(client.connect(transport), "MCP initialize handshake");
  const { tools } = await withTimeout(client.listTools(), "MCP tools/list");
  const names = tools.map((tool) => tool.name).sort();
  assert.deepEqual(names, [
    "analyze_requirement_quality",
    "audit_implementation_plan",
    "create_project_contract",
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
      lesson: "A Cloudflare D1 binding is required for persistent technical lessons.",
      triggerContext: "A local Worker was tested without a D1 binding.",
      preventiveAction: "Check database bindings before running memory integration tests.",
      tags: ["cloudflare", "d1"],
    },
  }), "safe record_technical_lesson tool/call");
  const safeLessonResult = parseToolJson(safeLessonCall, "record_technical_lesson");
  assert.equal(safeLessonResult.persisted, false);
  assert.equal(safeLessonResult.storageAvailable, false);

  const searchCall = await withTimeout(client.callTool({
    name: "search_technical_lessons",
    arguments: { query: "cloudflare", limit: 5 },
  }), "search_technical_lessons tool/call");
  const searchResult = parseToolJson(searchCall, "search_technical_lessons");
  assert.equal(searchResult.storageAvailable, false);

  console.log("MCP integration passed: auth gate, initialize, 7 tools discovered, 8 tool invocations, requirement quality analysis, advanced code-review risk signals, delivery gate, and memory secret filter.");
}

async function cleanup() {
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
