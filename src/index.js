import { McpServer } from "@modelcontextprotocol/server";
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

function textResult(data) {
  return {
    content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
  };
}

async function matchesBearerToken(candidate, expectedToken) {
  if (!candidate || !expectedToken) return false;

  const encoder = new TextEncoder();
  const [candidateDigest, expectedDigest] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(candidate)),
    crypto.subtle.digest("SHA-256", encoder.encode(expectedToken)),
  ]);

  const left = new Uint8Array(candidateDigest);
  const right = new Uint8Array(expectedDigest);
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left[index] ^ right[index];
  }
  return difference === 0;
}

const handlerCache = new WeakMap();

function getMcpHandler(env) {
  let handler = handlerCache.get(env);
  if (!handler) {
    handler = createMcpHandler(() => createServer(env), { route: "/mcp" });
    handlerCache.set(env, handler);
  }
  return handler;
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
        planSteps: z.array(z.object({
          id: z.string().trim().min(1).max(80),
          description: z.string().trim().min(1).max(2_000),
          coversRequirementIds: z.array(z.string().trim().min(1).max(80)).default([]),
        })).max(200),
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
        testsRun: z.array(z.object({
          command: z.string().trim().max(1_000),
          result: z.enum(["passed", "failed", "not_run"]),
          evidence: z.string().max(2_000).optional(),
        })).max(100).optional(),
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
        results: z.array(z.object({
          criterionId: z.string().trim().min(1).max(80),
          status: z.enum(["passed", "failed", "not_run"]),
          evidence: z.string().max(4_000).optional(),
          notes: z.string().max(2_000).optional(),
        })).max(200),
      }),
    },
    async ({ contract, results }) => textResult(verifyDelivery(contract, results)),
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
        filters.push("(lesson LIKE ? OR trigger_context LIKE ? OR preventive_action LIKE ? OR tags LIKE ?)");
        const term = "%" + query + "%";
        bindings.push(term, term, term, term);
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

    if (url.pathname === "/health" && request.method === "GET") {
      return Response.json({
        service: "intelligence-layer-mcp",
        version: "0.1.0",
        status: "ok",
        memoryAvailable: Boolean(env.DB),
        authenticationConfigured: Boolean(env.MCP_ACCESS_TOKEN),
      });
    }

    if (url.pathname !== "/mcp") {
      return new Response("Not found", { status: 404 });
    }

    const expectedToken = env.MCP_ACCESS_TOKEN?.trim();
    if (!expectedToken || expectedToken.length < 32) {
      return new Response("MCP endpoint is locked: configure MCP_ACCESS_TOKEN with at least 32 characters.", { status: 503 });
    }

    const authorization = request.headers.get("Authorization") ?? "";
    const suppliedToken = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
    if (!(await matchesBearerToken(suppliedToken, expectedToken))) {
      return new Response("Unauthorized", { status: 401 });
    }

    return getMcpHandler(env)(request, env, ctx);
  },
};
