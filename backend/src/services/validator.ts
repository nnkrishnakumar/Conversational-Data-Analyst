import {
  queryPlanSchema,
  type Dataset,
  type QueryPlan
} from "@cda/shared";
import { DATASETS, isAllowedMetric } from "./whitelist.js";

export class PlanValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PlanValidationError";
  }
}

export function validateQueryPlan(input: unknown): QueryPlan {
  const parsed = queryPlanSchema.safeParse(input);
  if (!parsed.success) {
    throw new PlanValidationError("The query plan has an invalid shape.");
  }

  const plan = parsed.data;
  const definition = DATASETS[plan.dataset];

  for (const metric of plan.metrics) {
    if (!isAllowedMetric(plan.dataset, metric.fn, metric.field)) {
      throw new PlanValidationError(
        `Metric '${metric.fn}' is not supported for ${plan.dataset}.`
      );
    }
  }
  const metricAliases = plan.metrics.map((metric, index) => metricAlias(metric.fn, metric.field, index));
  if (plan.metrics.some((metric, index) => metric.alias !== metricAliases[index])) {
    throw new PlanValidationError("Metric aliases must match their deterministic output names.");
  }
  if (new Set(metricAliases).size !== metricAliases.length) {
    throw new PlanValidationError("Metrics must have distinct output names.");
  }

  if (new Set(plan.dimensions).size !== plan.dimensions.length) {
    throw new PlanValidationError("Dimensions must be unique.");
  }
  for (const dimension of plan.dimensions) {
    if (definition.dimensions[dimension] === undefined && dimension !== "month" && dimension !== "week") {
      throw new PlanValidationError(`Dimension '${dimension}' is not supported for ${plan.dataset}.`);
    }
  }

  if (plan.timeGrain !== undefined && plan.dimensions.length === 0) {
    throw new PlanValidationError("A time grain requires at least one dimension.");
  }
  if (
    plan.dimensions.some((dimension) => dimension === "month" || dimension === "week") &&
    plan.timeGrain === undefined
  ) {
    throw new PlanValidationError("A time dimension requires a time grain.");
  }
  if (
    plan.timeGrain !== undefined &&
    plan.dimensions.some((dimension) => dimension === "month" || dimension === "week") &&
    !plan.dimensions.includes(plan.timeGrain)
  ) {
    throw new PlanValidationError("The time grain must match the selected time dimension.");
  }

  for (const filter of plan.filters) {
    const field = definition.filters[filter.field];
    if (field === undefined) {
      throw new PlanValidationError(`Filter field '${filter.field}' is not supported for ${plan.dataset}.`);
    }
    if (filter.op === "in" && !Array.isArray(filter.value)) {
      throw new PlanValidationError("The 'in' operator requires a list of values.");
    }
    if (filter.op !== "in" && Array.isArray(filter.value)) {
      throw new PlanValidationError("Only the 'in' operator accepts a list of values.");
    }
    if (field.valueType === "number" && typeof filter.value !== "number" && !Array.isArray(filter.value)) {
      throw new PlanValidationError(`Filter '${filter.field}' requires a numeric value.`);
    }
    if (field.valueType !== "number" && typeof filter.value === "number") {
      throw new PlanValidationError(`Filter '${filter.field}' requires a text value.`);
    }
    if (
      filter.op !== "eq" &&
      filter.op !== "in" &&
      field.valueType === "text"
    ) {
      throw new PlanValidationError(`The '${filter.op}' operator is not supported for '${filter.field}'.`);
    }
  }

  if (plan.derived === "rejection_rate" && plan.dataset !== "applications") {
    throw new PlanValidationError("Rejection rate is only available for applications.");
  }

  if (plan.orderBy !== undefined && !isSortableField(plan, definition)) {
    throw new PlanValidationError(`Sort field '${plan.orderBy.field}' is not part of the query.`);
  }

  return plan;
}

export function metricAlias(
  fn: "count" | "sum" | "avg",
  field: string | undefined,
  index: number
): string {
  if (fn === "count" && field === undefined) {
    return "count";
  }
  if (fn === "count") {
    return `count_${field}`;
  }
  if (field !== undefined) {
    return `${fn}_${field}`;
  }
  return `metric_${index + 1}`;
}

function isSortableField(
  plan: QueryPlan,
  definition: (typeof DATASETS)[Dataset]
): boolean {
  return (
    plan.timeGrain === plan.orderBy?.field ||
    plan.metrics.some(
      (metric, index) =>
        metricAlias(metric.fn, metric.field, index) === plan.orderBy?.field
    ) ||
    plan.dimensions.some((dimension) => {
      if (dimension === "month" || dimension === "week") {
        return dimension === plan.orderBy?.field;
      }
      return definition.dimensions[dimension] !== undefined && dimension === plan.orderBy?.field;
    }) ||
    (plan.derived === "rejection_rate" && plan.orderBy?.field === "rejection_rate")
  );
}
