import { z } from "zod";

export const datasetSchema = z.enum(["applications", "transactions", "customers"]);
export const visualizationSchema = z.enum(["text", "table", "kpi", "bar", "line"]);

export const queryPlanSchema = z.object({
  dataset: datasetSchema,
  metrics: z.array(
    z.object({
      fn: z.enum(["count", "sum", "avg"]),
      field: z.string().optional(),
      alias: z.string().min(1).max(40)
    }).strict()
  ).min(1).max(5),
  dimensions: z.array(z.string()).max(4),
  filters: z.array(
    z.object({
      field: z.string(),
      op: z.enum(["eq", "in", "gte", "lte"]),
      value: z.union([z.string(), z.number().finite(), z.array(z.string()).min(1).max(20)])
    }).strict()
  ).max(10),
  timeGrain: z.enum(["month", "week"]).optional(),
  orderBy: z.object({
    field: z.string(),
    direction: z.enum(["asc", "desc"])
  }).strict().optional(),
  limit: z.number().int().min(1).max(100).optional(),
  derived: z.literal("rejection_rate").optional(),
  visualization: visualizationSchema
}).strict();

export type Dataset = z.infer<typeof datasetSchema>;
export type Visualization = z.infer<typeof visualizationSchema>;
export type QueryPlan = z.infer<typeof queryPlanSchema>;
export type QueryMetric = QueryPlan["metrics"][number];
export type QueryFilter = QueryPlan["filters"][number];
export type QueryRowValue = string | number | null;
export type QueryRow = Record<string, QueryRowValue>;

export interface ChatRequest {
  question: string;
}

export interface ChatSuccessResponse {
  success: true;
  data: {
    answer: string;
    visualization: Visualization;
    columns: string[];
    rows: QueryRow[];
    plan: QueryPlan;
    sql: string;
  };
}

export type ApiErrorCode =
  | "INVALID_QUESTION"
  | "UNSUPPORTED_QUERY"
  | "VALIDATION_ERROR"
  | "INTERNAL_ERROR";

export interface ChatErrorResponse {
  success: false;
  error: {
    code: ApiErrorCode;
    message: string;
  };
}

export type ChatResponse = ChatSuccessResponse | ChatErrorResponse;

export const chatResponseSchema = z.union([
  z.object({
    success: z.literal(true),
    data: z.object({
      answer: z.string(),
      visualization: visualizationSchema,
      columns: z.array(z.string()),
      rows: z.array(z.record(z.string(), z.union([z.string(), z.number(), z.null()]))),
      plan: queryPlanSchema,
      sql: z.string()
    }).strict()
  }).strict(),
  z.object({
    success: z.literal(false),
    error: z.object({
      code: z.enum(["INVALID_QUESTION", "UNSUPPORTED_QUERY", "VALIDATION_ERROR", "INTERNAL_ERROR"]),
      message: z.string()
    }).strict()
  }).strict()
]);
