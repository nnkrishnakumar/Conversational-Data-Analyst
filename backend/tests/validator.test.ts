import { describe, expect, it } from "vitest";
import { validateQueryPlan, PlanValidationError } from "../src/services/validator.js";

const validPlan = {
  dataset: "applications",
  metrics: [{ fn: "count", alias: "count" }],
  dimensions: ["segment"],
  filters: [],
  visualization: "table"
} as const;

describe("validateQueryPlan", () => {
  it("rejects fields outside the dataset whitelist", () => {
    expect(() => validateQueryPlan({
      ...validPlan,
      filters: [{ field: "customers; DROP TABLE customers", op: "eq", value: "Retail" }]
    })).toThrow(PlanValidationError);
  });

  it("rejects limits above 100", () => {
    expect(() => validateQueryPlan({ ...validPlan, limit: 101 })).toThrow(PlanValidationError);
  });

  it("keeps an injection-shaped filter value out of SQL text", async () => {
    const { buildQuery } = await import("../src/services/queryBuilder.js");
    const value = "'; DROP TABLE customers;--";
    const plan = validateQueryPlan({
      ...validPlan,
      filters: [{ field: "status", op: "eq", value }]
    });
    const query = buildQuery(plan);

    expect(query.sql).not.toContain(value);
    expect(query.sql).not.toContain("DROP TABLE");
    expect(query.parameters).toContain(value);
  });
});
