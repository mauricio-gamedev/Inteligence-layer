import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const wranglerEntrypoint = resolve(projectRoot, "node_modules", "wrangler", "bin", "wrangler.js");
const runId = randomUUID();
const configPath = resolve(projectRoot, ".wrangler.d1-recovery-" + process.pid + ".jsonc");
const tempDirectory = await mkdtemp(join(tmpdir(), "intelligence-layer-d1-recovery-"));
const exportPath = resolve(tempDirectory, "technical-lessons-backup.sql");
const sourceName = "intelligence-layer-recovery-source";
const targetName = "intelligence-layer-recovery-target";
const sourceId = randomUUID();
const targetId = randomUUID();
const lessonId = randomUUID();
const lessonMarker = "D1 export restore recovery smoke test " + runId;
const triggerMarker = "An isolated local D1 database was exported for a restore drill.";
const preventiveMarker = "Import the export into a separate database and verify the record.";
let configCreated = false;

function sqlLiteral(value) {
  return "'" + String(value).replaceAll("'", "''") + "'";
}

async function runWrangler(args, label) {
  const child = spawn(process.execPath, [wranglerEntrypoint, ...args, "--config", configPath], {
    cwd: projectRoot,
    env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
    stdio: ["ignore", "pipe", "pipe"],
  });

  let output = "";
  child.stdout.on("data", (chunk) => { output += chunk.toString(); });
  child.stderr.on("data", (chunk) => { output += chunk.toString(); });

  const timeout = setTimeout(() => child.kill("SIGTERM"), 90_000);
  const exitCode = await new Promise((resolveExit, reject) => {
    child.once("error", reject);
    child.once("exit", resolveExit);
  }).finally(() => clearTimeout(timeout));

  if (exitCode !== 0) {
    throw new Error(label + " failed with exit code " + exitCode + ".\n" + output);
  }
  return output;
}

async function run() {
  const config = {
    "$schema": "node_modules/wrangler/config-schema.json",
    name: "intelligence-layer-d1-recovery-test",
    compatibility_date: "2026-06-24",
    d1_databases: [
      {
        binding: "SOURCE_DB",
        database_name: sourceName,
        database_id: sourceId,
        preview_database_id: "local-" + sourceId,
      },
      {
        binding: "RESTORE_DB",
        database_name: targetName,
        database_id: targetId,
        preview_database_id: "local-" + targetId,
      },
    ],
  };

  await writeFile(configPath, JSON.stringify(config, null, 2) + "\n", { flag: "wx", mode: 0o600 });
  configCreated = true;

  const migrationPath = resolve(projectRoot, "migrations", "0001_technical_lessons.sql");
  await runWrangler([
    "d1", "execute", sourceName, "--local", "--file", migrationPath,
  ], "Create the source D1 schema");

  await runWrangler([
    "d1", "execute", sourceName, "--local", "--command", "DELETE FROM technical_lessons;",
  ], "Reset the isolated source fixture");

  const insertSql = [
    "INSERT INTO technical_lessons (id, category, lesson, trigger_context, preventive_action, tags, created_at) VALUES (",
    [
      lessonId,
      "testing",
      lessonMarker,
      triggerMarker,
      preventiveMarker,
      JSON.stringify(["recovery", "smoke-test"]),
      "2026-12-08T00:00:00.000Z",
    ].map(sqlLiteral).join(", "),
    ");",
  ].join("");

  await runWrangler([
    "d1", "execute", sourceName, "--local", "--command", insertSql,
  ], "Insert the recovery fixture");

  const exportOutput = await runWrangler([
    "d1", "export", sourceName, "--local", "--output", exportPath, "--skip-confirmation",
  ], "Export the local D1 database");
  const exportInfo = await stat(exportPath);
  assert.ok(exportInfo.size > 0, "D1 export must produce a non-empty SQL file.");

  const exportedSql = await readFile(exportPath, "utf8");
  assert.ok(exportedSql.includes("technical_lessons"), "Export must include the technical_lessons schema.");
  assert.ok(exportedSql.includes(lessonId), "Export must include the fixture record ID.");

  await runWrangler([
    "d1", "execute", targetName, "--local", "--file", exportPath,
  ], "Restore the SQL export into a separate local D1 database");

  const verifySql = "SELECT id, lesson, trigger_context, preventive_action, tags "
    + "FROM technical_lessons WHERE id = " + sqlLiteral(lessonId) + ";";
  const verification = await runWrangler([
    "d1", "execute", targetName, "--local", "--command", verifySql,
  ], "Verify the restored D1 record");

  assert.ok(verification.includes(lessonId), "Restored database must contain the exact fixture ID.");
  assert.ok(verification.includes(lessonMarker), "Restored database must contain the fixture lesson.");
  assert.ok(verification.includes(triggerMarker), "Restored database must contain the trigger context.");
  assert.ok(verification.includes(preventiveMarker), "Restored database must contain the preventive action.");

  await runWrangler([
    "d1", "execute", targetName, "--local", "--command", "DROP TABLE IF EXISTS technical_lessons;",
  ], "Clean the isolated restore fixture");
  await runWrangler([
    "d1", "execute", sourceName, "--local", "--command", "DROP TABLE IF EXISTS technical_lessons;",
  ], "Clean the isolated source fixture");

  console.log("D1 recovery drill passed: real migration schema exported, imported into a separate local D1 database, and fixture content verified.");
  console.log("No remote D1 database was accessed.");
  if (exportOutput.includes("error")) {
    throw new Error("Wrangler export reported an error.");
  }
}

try {
  await run();
} catch (error) {
  console.error(error instanceof Error ? error.stack : String(error));
  process.exitCode = 1;
} finally {
  if (configCreated) {
    try { await rm(configPath, { force: true }); } catch {}
  }
  try { await rm(tempDirectory, { recursive: true, force: true }); } catch {}
}
