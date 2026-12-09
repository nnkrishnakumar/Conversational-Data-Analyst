import { describe, expect, it } from "vitest";
import { buildQuery } from "../src/services/queryBuilder.js";
import { validateQueryPlan } from "../src/services/validator.js";

describe("buildQuery", () => {
  it("uses fixed identifiers, bound filters, sorting, and a capped limit", () => {
    const plan = validateQueryPlan({
      dataset: "applications",
      metrics: [{ fn: "count", alias: "count" }],
      dimensions: ["branch"],
      filters: [{ field: "status", op: "eq", value: "approved" }],
      orderBy: { field: "count", direction: "desc" },
      limit: 25,
      visualization: "bar"
    });

    expect(buildQuery(plan)).toEqual({
      sql: 'SELECT b.name AS "branch", COUNT(*) AS "count" FROM onboarding_applications a JOIN branches b ON b.id = a.branch_id WHERE a.status COLLATE NOCASE = ? GROUP BY b.name ORDER BY "count" DESC LIMIT ?',
      parameters: ["approved", 25],
      columns: ["branch", "count"]
    });

  });

  it("matches case-insensitively for text filter values", () => {
    const plan = validateQueryPlan({
      dataset: "applications",
      metrics: [{ fn: "count", alias: "count" }],
      dimensions: ["segment"],
      filters: [{ field: "segment", op: "in", value: ["retail", "sme"] }],
      visualization: "bar"
    });

    expect(buildQuery(plan)).toMatchObject({
      sql: expect.stringContaining("a.segment COLLATE NOCASE IN (?, ?)"),
      parameters: ["retail", "sme", 100]
    });
  });
});
