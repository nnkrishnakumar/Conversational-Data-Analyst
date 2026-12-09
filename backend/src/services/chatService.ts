import type { ChatSuccessResponse, QueryPlan } from "@cda/shared";
import { executeQuery } from "./executor.js";
import { buildQuery } from "./queryBuilder.js";
import type { LlmProvider } from "./llmProvider.js";
import { validateQueryPlan } from "./validator.js";

export class ChatService {
  constructor(private readonly provider: LlmProvider) {}

  async ask(question: string): Promise<ChatSuccessResponse["data"]> {
    const rawPlan = await this.provider.plan(question);
    const plan = validateQueryPlan(rawPlan);
    const query = buildQuery(plan);
    const result = executeQuery(query);

    return {
      answer: createAnswer(plan, result.rows.length),
      visualization: plan.visualization,
      columns: result.columns,
      rows: result.rows,
      plan,
      sql: query.sql
    };
  }
}

function createAnswer(plan: QueryPlan, rowCount: number): string {
  if (rowCount === 0) {
    return "No results matched your question. Try broadening the filters.";
  }
  if (plan.derived === "rejection_rate") {
    return `Calculated rejection rates for ${rowCount} branches from onboarding applications.`;
  }
  const noun =
    plan.dataset === "applications"
      ? "application groups"
      : plan.dataset === "transactions"
        ? "transaction groups"
        : "customer groups";
  return `Found ${rowCount} ${noun} matching your question.`;
}
