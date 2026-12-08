import test from "node:test";
import assert from "node:assert/strict";
import { deleteTechnicalLesson } from "../src/technical-memory.js";

const lessonId = "9e8c4c5e-9d36-4f3f-9e74-2b1a1f8d3c41";

test("deletes exactly one technical lesson using a bound ID and returns no lesson content", async () => {
  let preparedSql;
  let boundId;
  let runCalled = false;
  const db = {
    prepare(sql) {
      preparedSql = sql;
      return {
        bind(value) {
          boundId = value;
          return {
            async run() {
              runCalled = true;
              return { meta: { changes: 1 } };
            },
          };
        },
      };
    },
  };

  const result = await deleteTechnicalLesson(db, lessonId);

  assert.equal(preparedSql, "DELETE FROM technical_lessons WHERE id = ?");
  assert.equal(boundId, lessonId);
  assert.equal(runCalled, true);
  assert.deepEqual(result, {
    deleted: true,
    storageAvailable: true,
    id: lessonId,
  });
  assert.equal("lesson" in result, false);
});

test("reports not found when the exact ID matches no technical lesson", async () => {
  const db = {
    prepare(sql) {
      assert.equal(sql, "DELETE FROM technical_lessons WHERE id = ?");
      return {
        bind(value) {
          assert.equal(value, lessonId);
          return { async run() { return { meta: { changes: 0 } }; } };
        },
      };
    },
  };

  assert.deepEqual(await deleteTechnicalLesson(db, lessonId), {
    deleted: false,
    storageAvailable: true,
    id: lessonId,
  });
});

test("reports D1 unavailable without attempting a query", async () => {
  assert.deepEqual(await deleteTechnicalLesson(null, lessonId), {
    deleted: false,
    storageAvailable: false,
    message: "D1 is not configured. No technical lesson was deleted.",
  });
});
