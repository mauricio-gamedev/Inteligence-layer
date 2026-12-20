import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const validToken = "t".repeat(48);

function request(path) {
  return new Request("https://intelligence-layer.example" + path);
}

function database(first) {
  return {
    prepare(sql) {
      assert.equal(sql, "SELECT 1 AS ok");
      return { first };
    },
  };
}

test("liveness stays healthy without runtime dependencies and does not disclose configuration", async () => {
  const response = await worker.fetch(request("/health"), {}, {});
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    service: "intelligence-layer-mcp",
    version: "0.1.0",
    status: "ok",
  });
  assert.equal(response.headers.get("Cache-Control"), "no-store, max-age=0");
});

test("readiness succeeds only when auth is configured and D1 answers a real query", async () => {
  let queryCount = 0;
  const env = {
    MCP_ACCESS_TOKEN: validToken,
    DB: database(async () => {
      queryCount += 1;
      return { ok: 1 };
    }),
  };

  const response = await worker.fetch(request("/ready"), env, {});
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    service: "intelligence-layer-mcp",
    version: "0.1.0",
    status: "ready",
    checks: {
      authenticationConfigured: true,
      memoryBindingAvailable: true,
      memoryQuerySucceeded: true,
    },
  });
  assert.equal(queryCount, 1);
});

test("readiness fails closed when authentication is missing", async () => {
  const env = {
    DB: database(async () => ({ ok: 1 })),
  };

  const response = await worker.fetch(request("/ready"), env, {});
  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.status, "not_ready");
  assert.equal(body.checks.authenticationConfigured, false);
  assert.equal(body.checks.memoryBindingAvailable, true);
  assert.equal(body.checks.memoryQuerySucceeded, true);
});

test("readiness identifies a missing D1 binding without attempting a query", async () => {
  const response = await worker.fetch(request("/ready"), {
    MCP_ACCESS_TOKEN: validToken,
  }, {});
  assert.equal(response.status, 503);
  assert.deepEqual((await response.json()).checks, {
    authenticationConfigured: true,
    memoryBindingAvailable: false,
    memoryQuerySucceeded: false,
  });
});

test("readiness distinguishes an existing D1 binding whose query fails", async () => {
  const env = {
    MCP_ACCESS_TOKEN: validToken,
    DB: database(async () => {
      throw new Error("private database diagnostic");
    }),
  };

  const response = await worker.fetch(request("/ready"), env, {});
  assert.equal(response.status, 503);
  const bodyText = await response.text();
  const body = JSON.parse(bodyText);
  assert.equal(body.status, "not_ready");
  assert.deepEqual(body.checks, {
    authenticationConfigured: true,
    memoryBindingAvailable: true,
    memoryQuerySucceeded: false,
  });
  assert.equal(bodyText.includes("private database diagnostic"), false);
  assert.equal(bodyText.includes(validToken), false);
});

test("readiness rejects a malformed access-token configuration", async () => {
  const env = {
    MCP_ACCESS_TOKEN: "too-short",
    DB: database(async () => ({ ok: 1 })),
  };

  const response = await worker.fetch(request("/ready"), env, {});
  assert.equal(response.status, 503);
  assert.equal((await response.json()).checks.authenticationConfigured, false);
});


function agentRequest({ method = "POST", authorization = "Bearer " + validToken } = {}) {
  return new Request("https://intelligence-layer.example/agents/run", {
    method,
    headers: {
      Authorization: authorization,
      "Content-Type": "application/json",
    },
    body: method === "POST" ? JSON.stringify({ task: "Review project readiness." }) : undefined,
  });
}

test("agent route requires bearer authentication before checking its feature gate", async () => {
  const response = await worker.fetch(
    agentRequest({ authorization: "" }),
    { MCP_ACCESS_TOKEN: validToken },
    {},
  );

  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "Unauthorized." });
});

test("agent route remains disabled and makes no API call by default", async () => {
  const response = await worker.fetch(
    agentRequest(),
    {
      MCP_ACCESS_TOKEN: validToken,
      OPENAI_API_KEY: "configured-but-unused",
      OPENAI_AGENT_MODEL: "gpt-test-model",
      OPENAI_AGENTS_ENABLED: "false",
    },
    {},
  );

  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /disabled/i);
});

test("agent route requires explicit POST method", async () => {
  const response = await worker.fetch(
    agentRequest({ method: "GET" }),
    { MCP_ACCESS_TOKEN: validToken, OPENAI_AGENTS_ENABLED: "true" },
    {},
  );

  assert.equal(response.status, 405);
  assert.equal(response.headers.get("Allow"), "POST, OPTIONS");
});
