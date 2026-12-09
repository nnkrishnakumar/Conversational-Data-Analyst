import type { QueryPlan } from "@cda/shared";
import { DATASETS } from "./whitelist.js";
import { metricAlias } from "./validator.js";

export type SqlParameter = string | number;

export interface BuiltQuery {
  sql: string;
  parameters: SqlParameter[];
  columns: string[];
}

export function buildQuery(plan: QueryPlan): BuiltQuery {
  const definition = DATASETS[plan.dataset];
  const parameters: SqlParameter[] = [];
  const selections: string[] = [];
  const columns: string[] = [];
  const groupExpressions: string[] = [];
  const selectedFields = new Map<string, string>();

  if (plan.timeGrain !== undefined) {
    const timeAlias = plan.timeGrain;
    const timeExpression = `strftime('${plan.timeGrain === "month" ? "%Y-%m" : "%Y-W%W"}', ${definition.timeField})`;
    selections.push(`${timeExpression} AS "${timeAlias}"`);
    columns.push(timeAlias);
    groupExpressions.push(timeExpression);
    selectedFields.set(timeAlias, `"${timeAlias}"`);
  }

  for (const dimension of plan.dimensions) {
    if (dimension === "month" || dimension === "week") {
      continue;
    }
    const expression = definition.dimensions[dimension];
    if (expression === undefined) {
      throw new Error(`Unvalidated dimension '${dimension}' reached the query builder.`);
    }
    selections.push(`${expression} AS "${dimension}"`);
    columns.push(dimension);
    groupExpressions.push(expression);
    selectedFields.set(dimension, `"${dimension}"`);
  }

  for (const [index, metric] of plan.metrics.entries()) {
    let expression: string;
    if (metric.fn === "count") {
      if (metric.field === undefined) {
        expression = "COUNT(*)";
      } else {
        const metricDefinition = definition.metrics[metric.field];
        if (metricDefinition === undefined) {
          throw new Error(`Unvalidated metric '${metric.field}' reached the query builder.`);
        }
        expression = `COUNT(${metricDefinition.expression})`;
      }
    } else {
      if (metric.field === undefined) {
        throw new Error("An aggregate metric requires a whitelisted field.");
      }
      const metricDefinition = definition.metrics[metric.field];
      if (metricDefinition === undefined) {
        throw new Error(`Unvalidated metric '${metric.field}' reached the query builder.`);
      }
      expression = `${metric.fn.toUpperCase()}(${metricDefinition.expression})`;
    }

    const alias = metricAlias(metric.fn, metric.field, index);
    selections.push(`${expression} AS "${alias}"`);
    columns.push(alias);
    selectedFields.set(alias, `"${alias}"`);
  }

  if (plan.derived === "rejection_rate") {
    const rejectionRate =
      "SUM(CASE WHEN a.status = 'rejected' THEN 1 ELSE 0 END) * 1.0 / NULLIF(COUNT(*), 0)";
    selections.push(`${rejectionRate} AS "rejection_rate"`);
    columns.push("rejection_rate");
    selectedFields.set("rejection_rate", '"rejection_rate"');
  }

  const conditions = plan.filters.map((filter) => {
    const field = definition.filters[filter.field];
    if (field === undefined) {
      throw new Error(`Unvalidated filter '${filter.field}' reached the query builder.`);
    }

    if (filter.op === "in") {
      if (!Array.isArray(filter.value)) {
        throw new Error("An 'in' filter must contain a list.");
      }
      parameters.push(...filter.value);
      const expression =
        field.valueType === "text"
          ? `${field.expression} COLLATE NOCASE`
          : field.expression;
      return `${expression} IN (${filter.value.map(() => "?").join(", ")})`;
    }

    if (Array.isArray(filter.value)) {
      throw new Error("Only 'in' filters may contain a list.");
    }
    const operator = filter.op === "eq" ? "=" : filter.op === "gte" ? ">=" : "<=";
    parameters.push(filter.value);
    const expression =
      field.valueType === "text"
        ? `${field.expression} COLLATE NOCASE`
        : field.expression;
    return `${expression} ${operator} ?`;
  });

  let orderBy = "";
  if (plan.orderBy !== undefined) {
    const selectedField = selectedFields.get(plan.orderBy.field);
    if (selectedField === undefined) {
      throw new Error(`Unvalidated sort field '${plan.orderBy.field}' reached the query builder.`);
    }
    orderBy = ` ORDER BY ${selectedField} ${plan.orderBy.direction.toUpperCase()}`;
  }
  const groupBy = groupExpressions.length === 0 ? "" : ` GROUP BY ${groupExpressions.join(", ")}`;
  const where = conditions.length === 0 ? "" : ` WHERE ${conditions.join(" AND ")}`;
  const limit = Math.min(plan.limit ?? 100, 100);
  parameters.push(limit);

  return {
    sql: `SELECT ${selections.join(", ")} FROM ${definition.table} ${definition.alias} ${definition.joins.join(" ")}${where}${groupBy}${orderBy} LIMIT ?`,
    parameters,
    columns
  };
}
