import { McpServer } from "@modelcontextprotocol/server";
import { WorkerEntrypoint } from "cloudflare:workers";
import { createMcpHandler } from "agents/mcp/server";
import { z } from "zod";
import {
  auditImplementationPlan,
  createProjectContract,
  reviewImplementationChange,
  verifyDelivery,
  inspectTechnicalLesson,
} from "./engine.js";
import { analyzeRequirementQuality } from "./requirement-quality.js";
import { assessProjectReadiness } from "./project-assessment.js";
import { deleteTechnicalLesson } from "./technical-memory.js";
import {
  AGENT_REQUEST_LIMIT_BYTES,
  containsCredentialMaterial,
  getAgentRuntimeStatus,
  runIntelligenceAgents,
  scheduleAgentTraceFlush,
  validateAgentRequest,
} from "./agents-runtime.js";

const requirementSchema = z.object({
  id: z.string().trim().min(1).max(80),
  statement: z.string().trim().min(1).max(2_000),
  priority: z.enum(["must", "should", "could"]).optional(),
});

const criterionSchema = z.object({
  id: z.string().trim().min(1).max(80),
  description: z.string().trim().min(1).max(2_000),
  required: z.boolean().optional(),
  coversRequirementIds: z.array(z.string().trim().min(1).max(80)).default([]),
});

const contractSchema = z.object({
  projectName: z.string().trim().min(1).max(120),
  goal: z.string().trim().min(1).max(4_000),
  requirements: z.array(requirementSchema).min(1).max(100),
  constraints: z.array(z.string().trim().max(1_000)).max(100).optional(),
  outOfScope: z.array(z.string().trim().max(1_000)).max(100).optional(),
  assumptions: z.array(z.string().trim().max(1_000)).max(100).optional(),
  acceptanceCriteria: z.array(criterionSchema).min(1).max(150),
});

const planStepSchema = z.object({
  id: z.string().trim().min(1).max(80),
  description: z.string().trim().min(1).max(2_000),
  coversRequirementIds: z.array(z.string().trim().min(1).max(80)).default([]),
});

const implementationTestSchema = z.object({
  command: z.string().trim().max(1_000),
  result: z.enum(["passed", "failed", "not_run"]),
  evidence: z.string().max(2_000).optional(),
});

const verificationResultSchema = z.object({
  criterionId: z.string().trim().min(1).max(80),
  status: z.enum(["passed", "failed", "not_run"]),
  evidence: z.string().max(4_000).optional(),
  notes: z.string().max(2_000).optional(),
});

function textResult(data) {
  return {
    content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
  };
}

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,256}$/;
const CORS_METHODS = ["GET", "POST", "DELETE"];
const CORS_HEADERS = new Set([
  "accept",
  "authorization",
  "content-type",
  "last-event-id",
  "mcp-protocol-version",
  "mcp-session-id",
]);

function getConfiguredTokens(env) {
  const primary = env.MCP_ACCESS_TOKEN;
  const previous = env.MCP_PREVIOUS_ACCESS_TOKEN;

  if (typeof primary !== "string" || !TOKEN_PATTERN.test(primary)) return null;
  if (previous !== undefined && previous !== "" && (typeof previous !== "string" || !TOKEN_PATTERN.test(previous))) {
    return null;
  }

  return previous && previous !== primary ? [primary, previous] : [primary];
}

async function matchesAnyBearerToken(candidate, expectedTokens) {
  if (typeof candidate !== "string" || !TOKEN_PATTERN.test(candidate) || !expectedTokens?.length) {
    return false;
  }

  const encoder = new TextEncoder();
  const candidateDigest = new Uint8Array(
    await crypto.subtle.digest("SHA-256", encoder.encode(candidate)),
  );
  const expectedDigests = await Promise.all(expectedTokens.map(async (token) => (
    new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(token)))
  )));

  let matched = 0;
  for (const expectedDigest of expectedDigests) {
    let difference = 0;
    for (let index = 0; index < candidateDigest.length; index += 1) {
      difference |= candidateDigest[index] ^ expectedDigest[index];
    }
    matched |= Number(difference === 0);
  }

  return matched === 1;
}

function parseBearerToken(authorization) {
  if (typeof authorization !== "string" || authorization.length > 300) return null;
  const match = authorization.match(/^Bearer ([A-Za-z0-9_-]{32,256})$/i);
  return match?.[1] ?? null;
}

function getAllowedOrigins(env) {
  return String(env.MCP_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean)
    .filter((origin) => {
      try {
        const parsed = new URL(origin);
        return (parsed.protocol === "https:" || parsed.protocol === "http:")
          && parsed.origin === origin
          && parsed.username === ""
          && parsed.password === "";
      } catch {
        return false;
      }
    });
}

function applySecurityHeaders(response, origin = null) {
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", "no-store, max-age=0");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Referrer-Policy", "no-referrer");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");

  if (origin) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Expose-Headers", "Mcp-Session-Id, Mcp-Protocol-Version");
    const vary = new Set((headers.get("Vary") ?? "").split(",").map((value) => value.trim()).filter(Boolean));
    vary.add("Origin");
    headers.set("Vary", [...vary].join(", "));
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function jsonError(message, status, origin = null, extraHeaders = {}) {
  return applySecurityHeaders(Response.json({ error: message }, {
    status,
    headers: extraHeaders,
  }), origin);
}

function handlePreflight(request, origin, allowedOrigins, allowedMethods = CORS_METHODS) {
  if (!origin || !allowedOrigins.includes(origin)) {
    return jsonError("Origin is not allowed.", 403);
  }

  const requestedMethod = request.headers.get("Access-Control-Request-Method")?.toUpperCase();
  if (!allowedMethods.includes(requestedMethod)) {
    return jsonError("Requested CORS method is not allowed.", 403);
  }

  const requestedHeaders = (request.headers.get("Access-Control-Request-Headers") ?? "")
    .split(",")
    .map((header) => header.trim().toLowerCase())
    .filter(Boolean);
  if (requestedHeaders.some((header) => !CORS_HEADERS.has(header))) {
    return jsonError("Requested CORS headers are not allowed.", 403);
  }

  return applySecurityHeaders(new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Methods": [...allowedMethods, "OPTIONS"].join(", "),
      "Access-Control-Allow-Headers": "Accept, Authorization, Content-Type, Last-Event-ID, Mcp-Protocol-Version, Mcp-Session-Id",
      "Access-Control-Max-Age": "600",
      Vary: "Origin",
    },
  }), origin);
}

function getAllowedHostnames(env) {
  return String(env.MCP_ALLOWED_HOSTNAMES ?? "")
    .split(",")
    .map((hostname) => hostname.trim())
    .filter(Boolean)
    .filter((hostname) => {
      try {
        const parsed = new URL("https://" + hostname);
        return parsed.hostname === hostname
          && parsed.port === ""
          && parsed.username === ""
          && parsed.password === "";
      } catch {
        return false;
      }
    });
}

const handlerCache = new WeakMap();

function getMcpHandler(env) {
  let handler = handlerCache.get(env);
  if (!handler) {
    const allowedOriginHostnames = [...new Set(
      getAllowedOrigins(env).map((origin) => new URL(origin).hostname),
    )];
    const allowedHostnames = getAllowedHostnames(env);
    handler = createMcpHandler(() => createServer(env), {
      route: "/mcp",
      corsOptions: false,
      allowedOriginHostnames,
      ...(allowedHostnames.length > 0 ? { allowedHostnames } : {}),
    });
    handlerCache.set(env, handler);
  }
  return handler;
}

export class InternalMcp extends WorkerEntrypoint {
  async fetch(request) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");
    const allowedOrigins = getAllowedOrigins(this.env);

    if (origin && !allowedOrigins.includes(origin)) {
      return jsonError("Origin is not allowed.", 403);
    }
    if (url.pathname !== "/mcp") {
      return jsonError("Not found.", 404, origin);
    }
    if (request.method === "OPTIONS") {
      return handlePreflight(request, origin, allowedOrigins);
    }
    if (!CORS_METHODS.includes(request.method)) {
      return jsonError("Method not allowed.", 405, origin, {
        Allow: [...CORS_METHODS, "OPTIONS"].join(", "),
      });
    }

    const expectedTokens = getConfiguredTokens(this.env);
    if (!expectedTokens) {
      return jsonError("MCP endpoint is locked: configure a valid MCP_ACCESS_TOKEN secret.", 503, origin);
    }
    const suppliedToken = parseBearerToken(request.headers.get("Authorization") ?? "");
    if (!(await matchesAnyBearerToken(suppliedToken, expectedTokens))) {
      return jsonError("Unauthorized.", 401, origin);
    }

    const contentLengthHeader = request.headers.get("Content-Length");
    const contentLength = contentLengthHeader === null ? null : Number(contentLengthHeader);
    const configuredMaxBytes = Number(this.env.MCP_MAX_REQUEST_BYTES ?? 200_000);
    const maxRequestBytes = Number.isSafeInteger(configuredMaxBytes) && configuredMaxBytes >= 1_024
      ? configuredMaxBytes
      : 200_000;
    if (contentLength !== null && (!Number.isSafeInteger(contentLength) || contentLength < 0)) {
      return jsonError("Invalid Content-Length header.", 400, origin);
    }
    if (contentLength !== null && contentLength > maxRequestBytes) {
      return jsonError("Request body is too large.", 413, origin);
    }

    const response = await getMcpHandler(this.env)(request, this.env, this.ctx);
    return applySecurityHeaders(response, origin);
  }
}

function createServer(env) {
  const server = new McpServer({
    name: "intelligence-layer",
    version: "0.1.0",
  });

  server.registerTool(
    "create_project_contract",
    {
      description: "Create a structured project contract from explicit user requirements. Keep assumptions and unknowns separate from requirements.",
      inputSchema: z.object({
        projectName: z.string().trim().min(1).max(120),
        goal: z.string().trim().min(1).max(4_000),
        requirements: z.array(requirementSchema).min(1).max(100),
        constraints: z.array(z.string().trim().max(1_000)).max(100).optional(),
        outOfScope: z.array(z.string().trim().max(1_000)).max(100).optional(),
        assumptions: z.array(z.string().trim().max(1_000)).max(100).optional(),
        acceptanceCriteria: z.array(criterionSchema).min(1).max(150),
      }),
    },
    async (input) => {
      try {
        return textResult(createProjectContract(input));
      } catch (error) {
        return textResult({ error: error.message, type: "INVALID_PROJECT_CONTRACT" });
      }
    },
  );

  server.registerTool(
    "analyze_requirement_quality",
    {
      description: "Analyze a project contract for bilingual vague language, non-verifiable acceptance criteria, unmapped requirements, invalid criterion references, and likely duplicate or contradictory requirements. Uses deterministic heuristics only; findings require human confirmation.",
      inputSchema: z.object({ contract: contractSchema }),
    },
    async ({ contract }) => textResult(analyzeRequirementQuality(contract)),
  );

  server.registerTool(
    "audit_implementation_plan",
    {
      description: "Audit an implementation plan against a project contract. An uncovered must requirement, duplicate step ID, or invalid requirement reference blocks readiness.",
      inputSchema: z.object({
        contract: contractSchema,
        planSteps: z.array(planStepSchema).max(200),
      }),
    },
    async ({ contract, planSteps }) => textResult(auditImplementationPlan(contract, planSteps)),
  );

  server.registerTool(
    "review_implementation_change",
    {
      description: "Review a supplied diff with rule-based and advanced source/sink risk signals, new-file line locations, and changed-path impact areas. Advanced checks flag possible dynamic SQL and shell injection, DOM HTML sinks, request-controlled outbound destinations, file paths, redirects, and weak randomness in secret contexts, with targeted verification guidance. Unified diffs scan added lines only. Signals are same-line heuristics, not proof or full data-flow analysis; this tool does not compile or execute the project.",
      inputSchema: z.object({
        contract: contractSchema,
        changedFiles: z.array(z.string().trim().min(1).max(500)).max(300),
        implementationSummary: z.string().max(4_000).optional(),
        diffText: z.string().max(150_000).optional(),
        testsRun: z.array(implementationTestSchema).max(100).optional(),
      }),
    },
    async (input) => textResult(reviewImplementationChange(input)),
  );

  server.registerTool(
    "verify_delivery",
    {
      description: "Apply an evidence-based release gate. A required criterion passes only with status passed and non-empty evidence. Duplicate or unknown result IDs block completion.",
      inputSchema: z.object({
        contract: contractSchema,
        results: z.array(verificationResultSchema).max(200),
      }),
    },
    async ({ contract, results }) => textResult(verifyDelivery(contract, results)),
  );

  server.registerTool(
    "assess_project_readiness",
    {
      description: "Run deterministic project-contract integrity, requirement-quality, implementation-plan, optional diff-review, and optional delivery-evidence checks in one call. Returns staged readiness and next actions. It never executes code, calls external models, merges, or deploys; heuristic findings and final approval remain human responsibilities.",
      inputSchema: z.object({
        contract: contractSchema,
        planSteps: z.array(planStepSchema).max(200),
        changedFiles: z.array(z.string().trim().min(1).max(500)).max(300).optional(),
        implementationSummary: z.string().max(4_000).optional(),
        diffText: z.string().max(150_000).optional(),
        testsRun: z.array(implementationTestSchema).max(100).optional(),
        verificationResults: z.array(verificationResultSchema).max(200).optional(),
      }),
    },
    async (input) => textResult(assessProjectReadiness(input)),
  );

  server.registerTool(
    "record_technical_lesson",
    {
      description: "Store a reusable project lesson in Cloudflare D1. Never include passwords, API keys, access tokens, or sensitive personal data. Without D1 the tool returns an exportable record and explicitly reports that it was not persisted.",
      inputSchema: z.object({
        category: z.enum(["requirements", "architecture", "implementation", "testing", "deployment", "security", "workflow", "other"]),
        lesson: z.string().trim().min(5).max(4_000),
        triggerContext: z.string().trim().min(3).max(2_000),
        preventiveAction: z.string().trim().min(5).max(2_000),
        tags: z.array(z.string().trim().max(60)).max(20).optional(),
      }),
    },
    async ({ category, lesson, triggerContext, preventiveAction, tags = [] }) => {
      const safetyCheck = inspectTechnicalLesson({ lesson, triggerContext, preventiveAction, tags });
      if (!safetyCheck.safeToStore) {
        return textResult({
          persisted: false,
          storageAvailable: Boolean(env.DB),
          blocked: true,
          safetyCheck,
          message: "Potential credentials or sensitive values were detected. Redact the lesson before attempting to store it.",
        });
      }

      const record = {
        id: crypto.randomUUID(),
        category,
        lesson,
        trigger_context: triggerContext,
        preventive_action: preventiveAction,
        tags,
        created_at: new Date().toISOString(),
      };

      if (!env.DB) {
        return textResult({
          persisted: false,
          storageAvailable: false,
          record,
          message: "D1 is not configured. This record has not been saved persistently.",
        });
      }

      await env.DB.prepare(
        "INSERT INTO technical_lessons (id, category, lesson, trigger_context, preventive_action, tags, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      ).bind(
        record.id,
        record.category,
        record.lesson,
        record.trigger_context,
        record.preventive_action,
        JSON.stringify(record.tags),
        record.created_at,
      ).run();

      return textResult({ persisted: true, storageAvailable: true, record });
    },
  );

  server.registerTool(
    "delete_technical_lesson",
    {
      description: "Delete one technical lesson by its exact record UUID. Returns only whether the record was deleted; it never returns the lesson content and does not support bulk deletion.",
      inputSchema: z.object({
        id: z.string().uuid(),
      }),
    },
    async ({ id }) => textResult(await deleteTechnicalLesson(env.DB, id)),
  );

  server.registerTool(
    "search_technical_lessons",
    {
      description: "Search previously stored technical lessons by keyword or category. Reports when persistent storage is not configured.",
      inputSchema: z.object({
        query: z.string().trim().max(200).optional(),
        category: z.enum(["requirements", "architecture", "implementation", "testing", "deployment", "security", "workflow", "other"]).optional(),
        limit: z.number().int().min(1).max(50).optional(),
      }),
    },
    async ({ query, category, limit = 10 }) => {
      if (!env.DB) {
        return textResult({
          storageAvailable: false,
          lessons: [],
          message: "D1 is not configured; there are no persistent lessons to retrieve.",
        });
      }

      const filters = [];
      const bindings = [];
      if (category) {
        filters.push("category = ?");
        bindings.push(category);
      }
      if (query) {
        filters.push("(instr(lower(lesson), lower(?)) > 0 OR instr(lower(trigger_context), lower(?)) > 0 OR instr(lower(preventive_action), lower(?)) > 0 OR instr(lower(tags), lower(?)) > 0)");
        bindings.push(query, query, query, query);
      }

      const where = filters.length ? "WHERE " + filters.join(" AND ") : "";
      const sql = "SELECT id, category, lesson, trigger_context, preventive_action, tags, created_at "
        + "FROM technical_lessons " + where + " ORDER BY created_at DESC LIMIT ?";
      const rows = await env.DB.prepare(sql).bind(...bindings, limit).all();
      const lessons = (rows.results ?? []).map((row) => ({
        ...row,
        tags: JSON.parse(row.tags || "[]"),
      }));

      return textResult({ storageAvailable: true, count: lessons.length, lessons });
    },
  );

  return server;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");
    const allowedOrigins = getAllowedOrigins(env);

    if (origin && !allowedOrigins.includes(origin)) {
      return jsonError("Origin is not allowed.", 403);
    }

    if (url.pathname === "/health" && request.method === "GET") {
      return applySecurityHeaders(Response.json({
        service: "intelligence-layer-mcp",
        version: "0.1.0",
        status: "ok",
      }), origin);
    }

    if (url.pathname === "/ready" && request.method === "GET") {
      const authenticationConfigured = getConfiguredTokens(env) !== null;
      const memoryBindingAvailable = Boolean(env.DB);
      let memoryQuerySucceeded = false;

      if (memoryBindingAvailable) {
        try {
          const result = await env.DB.prepare("SELECT 1 AS ok").first();
          memoryQuerySucceeded = result?.ok === 1;
        } catch {
          memoryQuerySucceeded = false;
        }
      }

      const ready = authenticationConfigured && memoryBindingAvailable && memoryQuerySucceeded;
      return applySecurityHeaders(Response.json({
        service: "intelligence-layer-mcp",
        version: "0.1.0",
        status: ready ? "ready" : "not_ready",
        checks: {
          authenticationConfigured,
          memoryBindingAvailable,
          memoryQuerySucceeded,
        },
      }, { status: ready ? 200 : 503 }), origin);
    }

    const isMcpRoute = url.pathname === "/mcp";
    const isAgentRoute = url.pathname === "/agents/run";
    if (!isMcpRoute && !isAgentRoute) {
      return jsonError("Not found.", 404, origin);
    }

    if (request.method === "OPTIONS") {
      return handlePreflight(
        request,
        origin,
        allowedOrigins,
        isAgentRoute ? ["POST"] : CORS_METHODS,
      );
    }

    const routeMethods = isAgentRoute ? ["POST"] : CORS_METHODS;
    if (!routeMethods.includes(request.method)) {
      return jsonError("Method not allowed.", 405, origin, {
        Allow: [...routeMethods, "OPTIONS"].join(", "),
      });
    }

    const contentLengthHeader = request.headers.get("Content-Length");
    const contentLength = contentLengthHeader === null ? null : Number(contentLengthHeader);
    const configuredMaxBytes = Number(env.MCP_MAX_REQUEST_BYTES ?? 200_000);
    const maxRequestBytes = Number.isSafeInteger(configuredMaxBytes) && configuredMaxBytes >= 1_024
      ? configuredMaxBytes
      : 200_000;
    if (contentLength !== null && (!Number.isSafeInteger(contentLength) || contentLength < 0)) {
      return jsonError("Invalid Content-Length header.", 400, origin);
    }
    const routeMaxBytes = isAgentRoute ? Math.min(maxRequestBytes, AGENT_REQUEST_LIMIT_BYTES) : maxRequestBytes;
    if (contentLength !== null && contentLength > routeMaxBytes) {
      return jsonError("Request body is too large.", 413, origin);
    }

    const expectedTokens = getConfiguredTokens(env);
    if (!expectedTokens) {
      return jsonError("MCP endpoint is locked: configure a valid MCP_ACCESS_TOKEN secret.", 503, origin);
    }

    const suppliedToken = parseBearerToken(request.headers.get("Authorization") ?? "");
    if (!(await matchesAnyBearerToken(suppliedToken, expectedTokens))) {
      return jsonError("Unauthorized.", 401, origin);
    }

    if (isAgentRoute) {
      const agentStatus = getAgentRuntimeStatus(env);
      if (!agentStatus.enabled) {
        return jsonError("Agent runtime is disabled. Enable it explicitly before use.", 503, origin);
      }
      if (!agentStatus.apiKeyConfigured || !agentStatus.modelConfigured) {
        return jsonError("Agent runtime is not configured. Set the OpenAI API key as a secret and configure an enabled model.", 503, origin);
      }

      const contentType = request.headers.get("Content-Type") ?? "";
      if (!contentType.toLowerCase().startsWith("application/json")) {
        return jsonError("Content-Type must be application/json.", 415, origin);
      }

      let rawBody;
      try {
        rawBody = await request.text();
      } catch {
        return jsonError("Unable to read agent request body.", 400, origin);
      }
      if (new TextEncoder().encode(rawBody).byteLength > routeMaxBytes) {
        return jsonError("Agent request body is too large.", 413, origin);
      }

      let body;
      try {
        body = JSON.parse(rawBody);
      } catch {
        return jsonError("Agent request body must be valid JSON.", 400, origin);
      }

      const parsed = validateAgentRequest(body);
      if (!parsed.success) {
        return jsonError("Agent request does not match the expected schema.", 400, origin);
      }
      const inputText = [parsed.data.task, parsed.data.projectContext ?? ""].join("\n");
      if (containsCredentialMaterial(inputText)) {
        return jsonError("Credential-like content was blocked. Remove secrets before submitting project context.", 400, origin);
      }

      try {
        const result = await runIntelligenceAgents({
          env,
          requestUrl: request.url,
          input: parsed.data,
          mcpFetcher: ctx.exports.InternalMcp,
        });
        return applySecurityHeaders(Response.json(result), origin);
      } catch (error) {
        const code = error instanceof Error ? error.message : "UNKNOWN_AGENT_ERROR";
        if (code === "CREDENTIAL_LIKE_CONTENT_BLOCKED") {
          return jsonError("Credential-like content was blocked. Remove secrets before submitting project context.", 400, origin);
        }
        if (code === "AGENT_RUNTIME_NOT_READY") {
          return jsonError("Agent runtime is not ready.", 503, origin);
        }
        if (code === "INVALID_AGENT_REQUEST") {
          return jsonError("Agent request does not match the expected schema.", 400, origin);
        }
        return jsonError("Agent execution failed. No repository changes were performed.", 502, origin);
      } finally {
        scheduleAgentTraceFlush(ctx, agentStatus.tracingEnabled);
      }
    }

    const response = await getMcpHandler(env)(request, env, ctx);
    return applySecurityHeaders(response, origin);
  },
};
