import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";

const source = readFileSync("src/lib/api/commerce.functions.ts", "utf8");

describe("AI task result API read boundaries", () => {
  test("task history maps the selected creation timestamp", () => {
    expect(source).toContain("r.created_at AS task_created_at");
    expect(source).toContain("createdAt: row.task_created_at");
    expect(source).toContain("CASE WHEN r.state='succeeded' THEN x.status ELSE NULL END AS result_status");
  });

  test("stored result retrieval requires the task to be succeeded", () => {
    const start = source.indexOf("export const getMyAiTaskResult");
    const end = source.indexOf("/** Admin-only queue", start);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    const handler = source.slice(start, end);
    expect(handler).toContain("r.state,x.result_json");
    expect(handler).toContain('if (row.state !== "succeeded" || !row.result_json)');
  });
});
