import type { Dataset } from "@cda/shared";

export type FieldDefinition = {
  expression: string;
  valueType: "text" | "number" | "date";
};

export type DatasetDefinition = {
  table: string;
  alias: string;
  joins: string[];
  metrics: Record<string, { expression: string; functions: readonly ("count" | "sum" | "avg")[] }>;
  dimensions: Record<string, string>;
  filters: Record<string, FieldDefinition>;
  timeField: string;
};

export const DATASETS: Record<Dataset, DatasetDefinition> = {
  applications: {
    table: "onboarding_applications",
    alias: "a",
    joins: ["JOIN branches b ON b.id = a.branch_id"],
    metrics: {
      customer_id: { expression: "a.customer_id", functions: ["count"] }
    },
    dimensions: {
      segment: "a.segment",
      status: "a.status",
      branch: "b.name",
      city: "b.city",
      region: "b.region"
    },
    filters: {
      segment: { expression: "a.segment", valueType: "text" },
      status: { expression: "a.status", valueType: "text" },
      branch: { expression: "b.name", valueType: "text" },
      city: { expression: "b.city", valueType: "text" },
      region: { expression: "b.region", valueType: "text" },
      submitted_at: { expression: "a.submitted_at", valueType: "date" },
      customer_id: { expression: "a.customer_id", valueType: "text" }
    },
    timeField: "a.submitted_at"
  },
  transactions: {
    table: "transactions",
    alias: "t",
    joins: [
      "JOIN customers c ON c.id = t.customer_id",
      "JOIN branches b ON b.id = c.branch_id"
    ],
    metrics: {
      customer_id: { expression: "t.customer_id", functions: ["count"] },
      amount: { expression: "t.amount", functions: ["sum", "avg"] }
    },
    dimensions: {
      segment: "c.segment",
      branch: "b.name",
      region: "b.region",
      customer: "c.name",
      type: "t.type"
    },
    filters: {
      segment: { expression: "c.segment", valueType: "text" },
      branch: { expression: "b.name", valueType: "text" },
      region: { expression: "b.region", valueType: "text" },
      type: { expression: "t.type", valueType: "text" },
      amount: { expression: "t.amount", valueType: "number" },
      created_at: { expression: "t.created_at", valueType: "date" },
      customer_id: { expression: "t.customer_id", valueType: "text" }
    },
    timeField: "t.created_at"
  },
  customers: {
    table: "customers",
    alias: "c",
    joins: ["JOIN branches b ON b.id = c.branch_id"],
    metrics: {
      customer_id: { expression: "c.id", functions: ["count"] }
    },
    dimensions: {
      segment: "c.segment",
      branch: "b.name",
      region: "b.region"
    },
    filters: {
      segment: { expression: "c.segment", valueType: "text" },
      branch: { expression: "b.name", valueType: "text" },
      region: { expression: "b.region", valueType: "text" },
      name: { expression: "c.name", valueType: "text" },
      created_at: { expression: "c.created_at", valueType: "date" }
    },
    timeField: "c.created_at"
  }
};

export function isAllowedMetric(
  dataset: Dataset,
  fn: "count" | "sum" | "avg",
  field: string | undefined
): boolean {
  const definition = DATASETS[dataset];
  if (fn === "count") {
    return field === undefined || definition.metrics[field]?.functions.includes(fn) === true;
  }
  return field !== undefined && definition.metrics[field]?.functions.includes(fn) === true;
}
